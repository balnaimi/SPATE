import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { log } from './logger'
import { compareVersions, isTrustedAssetUrl, trustedUpdateAssets } from './version'
import type { UpdateDownloadResult, UpdateDownloadState, UpdateInfo } from '../shared/types'

export type UpdateErrorCode =
  'busy' | 'unavailable' | 'not-newer' | 'untrusted' | 'network' | 'checksum' | 'write' | 'unknown'

class UpdateDownloadError extends Error {
  constructor(
    public readonly code: UpdateErrorCode,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'UpdateDownloadError'
  }
}

const UPDATE_DIR = 'SPATE Updates'
const MAX_CHECKSUM_BYTES = 4096
const MAX_REDIRECTS = 4
const REDIRECT_HOSTS = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com'
])

function allowedRedirect(url: URL): boolean {
  return (
    url.protocol === 'https:' && !url.username && !url.password && REDIRECT_HOSTS.has(url.hostname)
  )
}

function checksumFromText(text: string, assetName: string): string | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    const match = /^([a-fA-F0-9]{64})(?:\s+\*?(.+))?$/.exec(line)
    if (!match) continue
    const file = match[2]?.trim()
    if (!file || file === assetName) return match[1].toLowerCase()
  }
  return null
}

async function fileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.promises.access(filePath, fs.constants.F_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Downloads an update AppImage from this repository's trusted release assets.
 * The file is checksum-verified before it gets its final name, and the finished
 * AppImage is made executable. Nothing is launched or installed automatically.
 */
export class UpdateDownloader {
  private controller: AbortController | null = null
  private lastFile = ''

  lastPath(): string {
    return this.lastFile
  }

  cancel(): boolean {
    if (!this.controller) return false
    this.controller.abort()
    return true
  }

  async download(
    info: UpdateInfo,
    onProgress: (state: UpdateDownloadState) => void
  ): Promise<UpdateDownloadResult> {
    if (this.controller) return { ok: false, error: 'busy' }

    const controller = new AbortController()
    this.controller = controller
    const version = typeof info?.latestVersion === 'string' ? info.latestVersion : ''
    let tempPath = ''
    let lastProgressAt = 0

    const emit = (state: Omit<UpdateDownloadState, 'version'>, force = true): void => {
      const now = Date.now()
      if (!force && state.phase === 'downloading' && now - lastProgressAt < 150) return
      if (!force) lastProgressAt = now
      try {
        onProgress({ version, ...state })
      } catch {
        /* the renderer may be gone; the download itself can continue */
      }
    }

    try {
      if (compareVersions(version, app.getVersion()) <= 0) {
        throw new UpdateDownloadError('not-newer')
      }
      if (!info?.url || !info?.sha256Url) {
        throw new UpdateDownloadError('unavailable')
      }
      if (!trustedUpdateAssets(version, info.url, info.sha256Url)) {
        throw new UpdateDownloadError('untrusted')
      }

      const assetName = `spate-${version}.AppImage`
      emit({ phase: 'checksum', received: 0, total: 0, percent: 0 })
      const checksum = await this.fetchChecksum(info.sha256Url, assetName, controller.signal)
      const targetDir = path.join(app.getPath('downloads'), UPDATE_DIR)

      try {
        await fs.promises.mkdir(targetDir, { recursive: true })
      } catch (error) {
        throw new UpdateDownloadError('write', String(error))
      }

      let finalPath = path.join(targetDir, assetName)
      if (await exists(finalPath)) {
        emit({ phase: 'verifying', received: 0, total: 0, percent: 0 })
        let existingHash = ''
        try {
          existingHash = await fileHash(finalPath)
        } catch {
          existingHash = ''
        }
        if (existingHash === checksum) {
          try {
            await fs.promises.chmod(finalPath, 0o755)
          } catch {
            /* keep the existing file even if its mode cannot be changed */
          }
          this.lastFile = finalPath
          emit(
            {
              phase: 'done',
              received: 0,
              total: 0,
              percent: 100,
              fileName: assetName,
              path: finalPath,
              alreadyDownloaded: true
            },
            true
          )
          log('update', `download already present: version=${version} file=${finalPath}`)
          return {
            ok: true,
            path: finalPath,
            fileName: assetName,
            alreadyDownloaded: true
          }
        }

        let suffix = 2
        while (await exists(path.join(targetDir, `spate-${version}-${suffix}.AppImage`))) suffix++
        finalPath = path.join(targetDir, `spate-${version}-${suffix}.AppImage`)
      }

      if (controller.signal.aborted) throw new UpdateDownloadError('unknown', 'cancelled')

      log('update', `download start: version=${version} file=${finalPath}`)
      const response = await this.fetchAsset(info.url, controller.signal)
      const declared = Number(response.headers.get('content-length') || 0)
      const total = Number.isFinite(declared) && declared > 0 ? declared : 0
      const reader = response.body?.getReader()
      if (!reader) throw new UpdateDownloadError('network', 'update response has no body')

      const folder = path.dirname(finalPath)
      tempPath = path.join(folder, `.${assetName}.${process.pid}-${Date.now()}.part`)
      let handle: fs.promises.FileHandle | null = null
      const hash = crypto.createHash('sha256')
      let received = 0
      try {
        handle = await fs.promises.open(tempPath, 'w')
      } catch (error) {
        await reader.cancel().catch(() => {})
        throw new UpdateDownloadError('write', String(error))
      }

      emit({ phase: 'downloading', received: 0, total, percent: 0 }, true)
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          if (controller.signal.aborted) throw new UpdateDownloadError('unknown', 'cancelled')
          if (!value || value.byteLength === 0) continue

          let written = 0
          while (written < value.byteLength) {
            let result: { bytesWritten: number }
            try {
              result = await handle.write(
                value,
                written,
                value.byteLength - written,
                received + written
              )
            } catch (error) {
              throw new UpdateDownloadError('write', String(error))
            }
            if (result.bytesWritten <= 0) throw new UpdateDownloadError('write', 'short write')
            written += result.bytesWritten
          }
          hash.update(value)
          received += value.byteLength
          emit(
            {
              phase: 'downloading',
              received,
              total,
              percent: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0
            },
            false
          )
        }
      } catch (error) {
        await reader.cancel().catch(() => {})
        if (controller.signal.aborted) throw new UpdateDownloadError('unknown', 'cancelled')
        if (error instanceof UpdateDownloadError) throw error
        throw new UpdateDownloadError('network', String(error))
      } finally {
        try {
          await handle?.close()
        } catch {
          /* ignore close errors */
        }
      }

      if (controller.signal.aborted) throw new UpdateDownloadError('unknown', 'cancelled')
      emit({ phase: 'verifying', received, total, percent: total > 0 ? 100 : 0 }, true)
      if (hash.digest('hex') !== checksum) {
        throw new UpdateDownloadError('checksum', 'downloaded checksum does not match')
      }

      try {
        await fs.promises.chmod(tempPath, 0o755)
        await fs.promises.rename(tempPath, finalPath)
        tempPath = ''
      } catch (error) {
        throw new UpdateDownloadError('write', String(error))
      }

      this.lastFile = finalPath
      emit(
        {
          phase: 'done',
          received,
          total,
          percent: 100,
          fileName: assetName,
          path: finalPath
        },
        true
      )
      log('update', `download complete: version=${version} file=${finalPath}`)
      return { ok: true, path: finalPath, fileName: assetName, alreadyDownloaded: false }
    } catch (error) {
      if (tempPath) await fs.promises.rm(tempPath, { force: true }).catch(() => {})
      if (controller.signal.aborted) {
        emit({ phase: 'cancelled', received: 0, total: 0, percent: 0, error: 'cancelled' }, true)
        log('update', `download cancelled: version=${version}`)
        return { ok: false, error: 'cancelled' }
      }
      const code = error instanceof UpdateDownloadError ? error.code : 'unknown'
      emit({ phase: 'error', received: 0, total: 0, percent: 0, error: code }, true)
      log(
        'update',
        `download failed: version=${version} code=${code} detail=${error instanceof Error ? error.message : String(error)}`
      )
      return { ok: false, error: code }
    } finally {
      if (this.controller === controller) this.controller = null
    }
  }

  private async fetchChecksum(
    url: string,
    assetName: string,
    signal: AbortSignal
  ): Promise<string> {
    const response = await this.fetchTrusted(url, signal)
    const length = Number(response.headers.get('content-length') || 0)
    if (length > MAX_CHECKSUM_BYTES) {
      if (response.body) await response.body.cancel().catch(() => {})
      throw new UpdateDownloadError('checksum', 'checksum file is too large')
    }
    let text: string
    try {
      text = await response.text()
    } catch (error) {
      throw new UpdateDownloadError('network', String(error))
    }
    if (text.length > MAX_CHECKSUM_BYTES) {
      throw new UpdateDownloadError('checksum', 'checksum file is too large')
    }
    const digest = checksumFromText(text, assetName)
    if (!digest) throw new UpdateDownloadError('checksum', 'checksum file is invalid')
    return digest
  }

  private async fetchAsset(url: string, signal: AbortSignal): Promise<Response> {
    return this.fetchTrusted(url, signal)
  }

  private async fetchTrusted(url: string, signal: AbortSignal): Promise<Response> {
    if (!isTrustedAssetUrl(url)) throw new UpdateDownloadError('untrusted')
    let current = new URL(url)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let response: Response
      try {
        response = await fetch(current, {
          redirect: 'manual',
          signal,
          headers: {
            Accept: 'application/octet-stream',
            'User-Agent': `SPATE/${app.getVersion()}`
          }
        })
      } catch (error) {
        if (signal.aborted) throw new UpdateDownloadError('unknown', 'cancelled')
        throw new UpdateDownloadError('network', String(error))
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        if (response.body) await response.body.cancel().catch(() => {})
        if (!location) throw new UpdateDownloadError('network', 'redirect without location')
        let next: URL
        try {
          next = new URL(location, current)
        } catch {
          throw new UpdateDownloadError('untrusted', 'invalid redirect')
        }
        if (!allowedRedirect(next)) throw new UpdateDownloadError('untrusted', 'redirect host')
        current = next
        continue
      }

      if (!response.ok) {
        if (response.body) await response.body.cancel().catch(() => {})
        throw new UpdateDownloadError('network', `HTTP ${response.status}`)
      }
      return response
    }
    throw new UpdateDownloadError('network', 'too many redirects')
  }
}

export const updateDownloader = new UpdateDownloader()
