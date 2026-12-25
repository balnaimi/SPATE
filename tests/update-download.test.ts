import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { UpdateDownloadState, UpdateInfo } from '../src/shared/types'

const appState = vi.hoisted(() => ({ version: '1.0.0', downloadsDir: '' }))

vi.mock('electron', () => ({
  app: {
    getVersion: () => appState.version,
    getPath: () => appState.downloadsDir
  }
}))
vi.mock('../src/main/logger', () => ({ log: vi.fn() }))

import { UpdateDownloader } from '../src/main/updateDownload'

const ASSET = 'https://github.com/balnaimi/SPATE/releases/download/v2.0.0/spate-2.0.0.AppImage'
const CHECKSUM = `${ASSET}.sha256`
const CDN = 'https://release-assets.githubusercontent.com/github-production-release-asset/test'

function info(overrides: Partial<UpdateInfo> = {}): UpdateInfo {
  return {
    currentVersion: '1.0.0',
    latestVersion: '2.0.0',
    hasUpdate: true,
    name: 'SPATE 2.0.0',
    url: ASSET,
    sha256Url: CHECKSUM,
    sourceUrl: 'https://github.com/balnaimi/SPATE/releases/tag/v2.0.0',
    ...overrides
  }
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function checksumResponse(body: Buffer): Response {
  const text = `${crypto.createHash('sha256').update(body).digest('hex')}  spate-2.0.0.AppImage\n`
  return new Response(text, {
    status: 200,
    headers: { 'content-length': String(Buffer.byteLength(text)) }
  })
}

let tempDir = ''

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'spate-update-'))
  appState.downloadsDir = tempDir
  appState.version = '1.0.0'
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(tempDir, { recursive: true, force: true })
})

describe('UpdateDownloader', () => {
  it('downloads a trusted asset, follows the GitHub CDN redirect, verifies it, and saves an executable', async () => {
    const body = Buffer.from('SPATE update fixture\n'.repeat(1000))
    const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      const url = urlOf(input)
      if (url === CHECKSUM) return checksumResponse(body)
      if (url === ASSET) {
        return new Response(null, { status: 302, headers: { location: CDN } })
      }
      if (url === CDN) {
        return new Response(body, {
          status: 200,
          headers: { 'content-length': String(body.length) }
        })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const downloader = new UpdateDownloader()
    const progress: UpdateDownloadState[] = []
    const result = await downloader.download(info(), (state) => progress.push(state))

    expect(result.ok).toBe(true)
    expect(result.fileName).toBe('spate-2.0.0.AppImage')
    expect(result.alreadyDownloaded).toBe(false)
    const file = join(tempDir, 'SPATE Updates', 'spate-2.0.0.AppImage')
    expect(result.path).toBe(file)
    expect(readFileSync(file)).toEqual(body)
    expect(fs.statSync(file).mode & 0o111).not.toBe(0)
    expect(downloader.lastPath()).toBe(file)
    expect(progress.map((state) => state.phase)).toContain('downloading')
    expect(progress.map((state) => state.phase)).toContain('verifying')
    expect(progress.at(-1)?.phase).toBe('done')
  })

  it('reuses an already verified download without fetching the asset again', async () => {
    const body = Buffer.from('already here')
    const dir = join(tempDir, 'SPATE Updates')
    fs.mkdirSync(dir, { recursive: true })
    const file = join(dir, 'spate-2.0.0.AppImage')
    fs.writeFileSync(file, body)
    const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      if (urlOf(input) === CHECKSUM) return checksumResponse(body)
      throw new Error('the asset should not be requested')
    })
    vi.stubGlobal('fetch', fetchMock)

    const downloader = new UpdateDownloader()
    const result = await downloader.download(info(), () => {})
    expect(result.ok).toBe(true)
    expect(result.alreadyDownloaded).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(readFileSync(file)).toEqual(body)
  })

  it('rejects a checksum mismatch and leaves no partial AppImage behind', async () => {
    const advertised = Buffer.from('expected bytes')
    const downloaded = Buffer.from('different bytes')
    const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      const url = urlOf(input)
      if (url === CHECKSUM) return checksumResponse(advertised)
      if (url === ASSET) {
        return new Response(downloaded, {
          status: 200,
          headers: { 'content-length': String(downloaded.length) }
        })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const progress: UpdateDownloadState[] = []
    const downloader = new UpdateDownloader()
    const result = await downloader.download(info(), (state) => progress.push(state))
    expect(result).toEqual({ ok: false, error: 'checksum' })
    expect(progress.at(-1)?.phase).toBe('error')
    expect(progress.at(-1)?.error).toBe('checksum')
    const dir = join(tempDir, 'SPATE Updates')
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([])
  })

  it('refuses a release without both the AppImage and its checksum', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    const result = await downloader.download(info({ sha256Url: '' }), () => {})
    expect(result).toEqual({ ok: false, error: 'unavailable' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not overwrite a different file already using the target name', async () => {
    const body = Buffer.from('new update bytes')
    const dir = join(tempDir, 'SPATE Updates')
    fs.mkdirSync(dir, { recursive: true })
    const occupied = join(dir, 'spate-2.0.0.AppImage')
    fs.writeFileSync(occupied, 'something else')
    const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      const url = urlOf(input)
      if (url === CHECKSUM) return checksumResponse(body)
      if (url === ASSET) {
        return new Response(body, {
          status: 200,
          headers: { 'content-length': String(body.length) }
        })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    const result = await downloader.download(info(), () => {})
    expect(result.ok).toBe(true)
    expect(result.path).toBe(join(dir, 'spate-2.0.0-2.AppImage'))
    expect(readFileSync(occupied, 'utf8')).toBe('something else')
    expect(readFileSync(result.path as string)).toEqual(body)
  })

  it('does not fetch when the asset is not the exact trusted release path', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    const result = await downloader.download(
      info({ url: 'https://evil.example/spate-2.0.0.AppImage' }),
      () => {}
    )
    expect(result).toEqual({ ok: false, error: 'untrusted' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('blocks an unexpected redirect host', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
      const url = urlOf(input)
      if (url === CHECKSUM) return checksumResponse(Buffer.from('x'))
      if (url === ASSET) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/spate-2.0.0.AppImage' }
        })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    const result = await downloader.download(info(), () => {})
    expect(result).toEqual({ ok: false, error: 'untrusted' })
  })

  it('refuses to download a release that is not newer than the installed version', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    const result = await downloader.download(info({ latestVersion: '1.0.0' }), () => {})
    expect(result).toEqual({ ok: false, error: 'not-newer' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('can be cancelled while the asset is streaming', async () => {
    const checksumBody = Buffer.from([1, 2, 3, 4])
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = urlOf(input)
        if (url === CHECKSUM) return checksumResponse(checksumBody)
        if (url === ASSET) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array([1, 2, 3, 4]))
              init?.signal?.addEventListener('abort', () => {
                try {
                  controller.error(new DOMException('Aborted', 'AbortError'))
                } catch {
                  /* already closed */
                }
              })
            }
          })
          return new Response(stream, {
            status: 200,
            headers: { 'content-length': '4' }
          })
        }
        throw new Error(`unexpected fetch ${url}`)
      }
    )
    vi.stubGlobal('fetch', fetchMock)
    const downloader = new UpdateDownloader()
    let cancelled = false
    const promise = downloader.download(info(), (state) => {
      if (!cancelled && state.phase === 'downloading' && state.received > 0) {
        cancelled = true
        downloader.cancel()
      }
    })
    const result = await promise
    expect(result).toEqual({ ok: false, error: 'cancelled' })
    expect(cancelled).toBe(true)
  })
})
