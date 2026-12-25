import {
  ipcMain,
  shell,
  app,
  dialog,
  clipboard as electronClipboard,
  type IpcMainInvokeEvent
} from 'electron'
import fs from 'fs'
import path from 'path'
import type { Settings, UpdateInfo } from '../shared/types'
import { checkForUpdates } from './updates'
import { updateDownloader } from './updateDownload'
import { probeConnections } from './probe'
import { clearLog, log, logInfo, logPath, readLog } from './logger'
import { tr } from './locale'
import { fetchTorrent, parseTorrent } from './torrent'
import { applyNetworkOptions } from './network'
import type { SettingsStore } from './store'
import type { Aria2Manager } from './aria2'
import type { ClipboardMonitor } from './clipboard'
import type { SpeedScheduler } from './scheduler'
import {
  ALLOWED_DOWNLOAD_OPTIONS,
  WRITABLE_SETTINGS_KEYS,
  classifyDownloadFile,
  filterAllowedOptions,
  isPathInside,
  resolveRelativeInsideRoots,
  sanitizeRpcParams
} from './validate'

/**
 * RPC methods the renderer may call. `aria2.shutdown` is deliberately absent:
 * the renderer cannot stop the engine.
 */
const ALLOWED_RPC = new Set([
  'aria2.addUri',
  'aria2.tellActive',
  'aria2.tellStatus',
  'aria2.tellWaiting',
  'aria2.tellStopped',
  'aria2.getFiles',
  'aria2.getPeers',
  'aria2.getServers',
  'aria2.getUris',
  'aria2.getGlobalStat',
  'aria2.getGlobalOption',
  'aria2.getOption',
  'aria2.getVersion',
  'aria2.pause',
  'aria2.unpause',
  'aria2.pauseAll',
  'aria2.unpauseAll',
  'aria2.forcePause',
  'aria2.forcePauseAll',
  'aria2.forceRemove',
  'aria2.remove',
  'aria2.removeDownloadResult',
  'aria2.purgeDownloadResult',
  'aria2.changeOption',
  'aria2.changeGlobalOption',
  'aria2.changePosition',
  'aria2.saveSession',
  'aria2.getSessionInfo'
])

/** Calls worth recording: they change what the engine is doing. */
const LOGGED_RPC = new Set([
  'aria2.addUri',
  'aria2.pause',
  'aria2.unpause',
  'aria2.pauseAll',
  'aria2.unpauseAll',
  'aria2.remove',
  'aria2.forceRemove',
  'aria2.removeDownloadResult',
  'aria2.purgeDownloadResult',
  'aria2.changePosition',
  'aria2.changeOption',
  'aria2.changeGlobalOption'
])

const MAX_METADATA_BYTES = 10 * 1024 * 1024
const METADATA_EXT = /\.(torrent|metalink|meta4)$/i
const MAX_REMEMBERED_FILES = 100

interface Ctx {
  settings: SettingsStore
  aria2: Aria2Manager
  clipboard: ClipboardMonitor
  scheduler: SpeedScheduler
  restartEngine: () => Promise<void>
  refreshTrayMenu: () => void
  trayAvailable: boolean
  setSettingsDirty: (dirty: boolean) => void
  sendToRenderer: (channel: string, payload: unknown) => void
}

export function registerIpc(ctx: Ctx): void {
  const {
    settings,
    aria2,
    clipboard,
    scheduler,
    restartEngine,
    refreshTrayMenu,
    trayAvailable,
    setSettingsDirty,
    sendToRenderer
  } = ctx

  /** Directories the user explicitly chose (or that are configured). */
  const chosenDirs = new Set<string>()
  /** Files returned by the native picker — only these may be read. */
  const pickedFiles = new Set<string>()

  const rememberDir = (dir: unknown): void => {
    if (typeof dir !== 'string' || !dir || !path.isAbsolute(dir)) return
    try {
      if (fs.statSync(dir).isDirectory()) chosenDirs.add(path.resolve(dir))
    } catch {
      /* not an existing directory */
    }
  }
  rememberDir(settings.get('downloadDir'))

  const knownRoots = (): string[] => {
    const roots = new Set(chosenDirs)
    const configured = settings.get('downloadDir')
    if (configured) roots.add(path.resolve(configured))
    return [...roots]
  }

  /** Only the app's own renderer (packaged file:// or the dev server) may call IPC. */
  const isTrustedSender = (event: IpcMainInvokeEvent): boolean => {
    const url = event.senderFrame?.url
    if (!url) return false
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'file:') return true
      const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
      return !!devUrl && parsed.origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }

  const handle = (
    channel: string,
    fn: (event: IpcMainInvokeEvent, ...args: never[]) => unknown
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedSender(event)) throw new Error('IPC call from an untrusted frame')
      return fn(event, ...(args as never[]))
    })
  }

  handle('app:version', () => app.getVersion())
  handle('app:getState', () => ({
    settings: settings.publicSettings(),
    version: app.getVersion(),
    trayAvailable
  }))

  handle('engine:restart', async () => {
    await restartEngine()
    return { ready: aria2.ready }
  })

  handle('settings:get', (_e, key?: keyof Settings) => {
    const pub = settings.publicSettings()
    if (key === undefined) return pub
    if (key === 'rpcSecret') return ''
    return pub[key as keyof Omit<Settings, 'rpcSecret'>]
  })

  handle('settings:set', async (_e, key: string | Partial<Settings>, value?: unknown) => {
    const raw =
      typeof key === 'object' && key !== null && !Array.isArray(key)
        ? (key as Record<string, unknown>)
        : ({ [String(key)]: value } as Record<string, unknown>)
    const patch: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(raw)) {
      if (!WRITABLE_SETTINGS_KEYS.has(k as keyof Settings)) continue
      patch[k] = v
    }
    if (Object.keys(patch).length === 0) return settings.publicSettings()
    settings.set(patch as Partial<Settings>)
    if ('clipboardWatch' in patch && clipboard) clipboard.setEnabled(!!patch.clipboardWatch)
    if ('language' in patch) refreshTrayMenu()
    if (
      'scheduler' in patch ||
      'speedLimitDownload' in patch ||
      'speedLimitUpload' in patch ||
      'maxConcurrentDownloads' in patch
    ) {
      void scheduler.apply().catch(() => {})
    }
    if (
      ['proxy', 'proxyUser', 'proxyPass', 'noProxy', 'userAgent'].some((entry) => entry in patch)
    ) {
      await applyNetworkOptions(aria2, settings).catch((e) => {
        log('aria2', 'network settings were not applied: ' + (e instanceof Error ? e.message : e))
      })
    }
    return settings.publicSettings()
  })

  handle('settings:setDirty', (_e, dirty: unknown) => {
    if (typeof dirty === 'boolean') setSettingsDirty(dirty)
  })

  handle('settings:reset', async () => {
    const result = settings.reset()
    if (clipboard) clipboard.setEnabled(!!result.clipboardWatch)
    void scheduler.apply().catch(() => {})
    await applyNetworkOptions(aria2, settings).catch((e) => {
      log('aria2', 'network settings were not applied: ' + (e instanceof Error ? e.message : e))
    })
    refreshTrayMenu()
    return settings.publicSettings()
  })

  handle('rpc:call', async (_e, method: string, params?: unknown[]) => {
    if (!ALLOWED_RPC.has(method)) throw new Error(`RPC method not allowed: ${method}`)
    if (!aria2.ready) {
      const extra = aria2.lastError ? `: ${aria2.lastError}` : ''
      throw new Error(`Download engine is starting or failed to start${extra}`)
    }
    const sanitized = sanitizeRpcParams(method, params || [])
    if (method === 'aria2.addUri') {
      const opts = sanitized[1] as Record<string, string> | undefined
      if (opts?.dir) rememberDir(opts.dir)
    }
    if (LOGGED_RPC.has(method)) {
      const detail = JSON.stringify(sanitized)
      log('action', `${method} ${detail.length > 400 ? detail.slice(0, 400) + '…' : detail}`)
    }
    try {
      return await aria2.request(method, sanitized)
    } catch (e) {
      log('rpc', `${method} failed: ${e instanceof Error ? e.message : String(e)}`)
      throw e
    }
  })

  handle('clipboard:write', async (_e, text: unknown) => {
    await electronClipboard.writeText(String(text ?? '').slice(0, 200_000))
    return true
  })

  handle('clipboard:read', async () => (await electronClipboard.readText()).slice(0, 200_000))

  handle('log:tail', (_e, lines?: number) => {
    const info = logInfo()
    return {
      path: info.path ?? logPath(),
      size: info.size,
      limit: info.limit,
      text: readLog(typeof lines === 'number' && lines > 0 ? Math.min(lines, 5000) : 500)
    }
  })

  handle('log:clear', () => clearLog())

  handle('log:reveal', () => {
    const p = logPath()
    if (!p) return false
    shell.showItemInFolder(p)
    return true
  })

  handle('probe:connections', (_e, url: string) => probeConnections(url))

  handle('update:check', () => checkForUpdates())
  handle('update:download', (_e, info: UpdateInfo) =>
    updateDownloader.download(info, (state) => sendToRenderer('update:progress', state))
  )
  handle('update:cancel', () => updateDownloader.cancel())
  handle('update:reveal', () => {
    const target = updateDownloader.lastPath()
    if (!target) return false
    try {
      if (!fs.statSync(target).isFile()) return false
    } catch {
      return false
    }
    shell.showItemInFolder(target)
    return true
  })

  handle('shell:openExternal', async (_e, url: string) => {
    try {
      const parsed = new URL(String(url))
      if (
        parsed.protocol !== 'http:' &&
        parsed.protocol !== 'https:' &&
        parsed.protocol !== 'mailto:'
      ) {
        return false
      }
    } catch {
      return false
    }
    await shell.openExternal(url)
    return true
  })

  handle('shell:openPath', async (_e, p: string) => {
    const target = path.resolve(String(p || ''))
    if (!knownRoots().some((root) => isPathInside(target, root))) {
      return { ok: false, error: 'path outside the download folders' }
    }
    let isDir = false
    try {
      isDir = fs.statSync(target).isDirectory()
    } catch {
      /* missing */
    }
    if (!isDir) return { ok: false, error: 'not a directory' }
    const err = await shell.openPath(target)
    return err ? { ok: false, error: err } : { ok: true }
  })

  handle('shell:showItem', (_e, p: string) => {
    const target = path.resolve(String(p || ''))
    if (!knownRoots().some((root) => isPathInside(target, root))) return false
    shell.showItemInFolder(target)
    return true
  })

  /* ------------------------------------------------ existing-file checks */

  const targetFor = (dir: unknown, filename: unknown): string | null =>
    resolveRelativeInsideRoots(dir, filename, knownRoots())

  /**
   * Report, for each file a download would produce, whether it is already there
   * and complete or only partially downloaded — so the user can be told before
   * anything starts.
   */
  handle(
    'download:preflight',
    (_e, dir: string, entries: Array<{ name?: string; length?: number }>) => {
      const roots = knownRoots()
      const list = Array.isArray(entries) ? entries.slice(0, 500) : []
      let checked = true
      log('action', `preflight dir=${dir} files=${list.length}`)
      const files = list.map((entry) => {
        const name = typeof entry?.name === 'string' ? entry.name : ''
        const expected = Number(entry?.length) || 0
        const target = resolveRelativeInsideRoots(dir, name, roots)
        if (!target) {
          checked = false
          return { name, state: 'missing' as const, size: 0 }
        }
        let exists: boolean
        let size = 0
        try {
          const st = fs.statSync(target)
          exists = st.isFile()
          size = exists ? st.size : 0
        } catch {
          exists = false
        }
        const hasControl = fs.existsSync(target + '.aria2')
        const state = classifyDownloadFile(exists, size, hasControl, expected)
        return { name, state, size }
      })
      return { checked, files }
    }
  )

  /** Read a .torrent (from a URL or a picked file) to learn its file list. */
  handle('torrent:inspect', async (_e, source: { url?: string; path?: string }) => {
    try {
      const url = typeof source?.url === 'string' ? source.url : ''
      const file = typeof source?.path === 'string' ? source.path : ''
      if (url) {
        const info = parseTorrent(await fetchTorrent(url))
        return { ok: true, ...info }
      }
      if (file) {
        const resolved = path.resolve(file)
        if (!pickedFiles.has(resolved)) {
          return { ok: false, error: 'file must be chosen with the file picker' }
        }
        const st = fs.statSync(resolved)
        if (!st.isFile() || st.size > MAX_METADATA_BYTES) {
          return { ok: false, error: 'unusable torrent file' }
        }
        const info = parseTorrent(fs.readFileSync(resolved))
        return { ok: true, ...info }
      }
      return { ok: false, error: 'no source' }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      log('torrent', 'inspect failed: ' + message)
      return { ok: false, error: message }
    }
  })

  handle('download:remove', (_e, dir: string, filename: string) => {
    const target = targetFor(dir, filename)
    if (!target) return { ok: false, error: 'path outside the download folders' }
    if (!filename || filename.split('/').some((seg) => !seg || seg === '.' || seg === '..')) {
      return { ok: false, error: 'invalid file name' }
    }
    try {
      const st = fs.existsSync(target) ? fs.lstatSync(target) : null
      if (st && !st.isFile()) return { ok: false, error: 'not a regular file' }
      fs.rmSync(target, { force: true })
      fs.rmSync(target + '.aria2', { force: true })
      log('action', `deleted ${target}`)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })

  /* ------------------------------------------------------------- metadata */

  const addFile = async (
    kind: 'torrent' | 'metalink',
    filePath: string,
    options?: Record<string, unknown>
  ): Promise<unknown> => {
    if (!aria2.ready) throw new Error('aria2 is not ready')
    const resolved = path.resolve(String(filePath || ''))
    // Only files the user actually picked with the native dialog may be read.
    if (!pickedFiles.has(resolved)) throw new Error('file must be chosen with the file picker')
    if (!METADATA_EXT.test(resolved)) throw new Error('unsupported metadata file type')
    let st: fs.Stats
    try {
      st = fs.lstatSync(resolved)
    } catch {
      throw new Error('file not found')
    }
    if (!st.isFile() || st.isSymbolicLink()) throw new Error('not a regular file')
    if (st.size > MAX_METADATA_BYTES) throw new Error('metadata file is too large')
    const opts = filterAllowedOptions(options, ALLOWED_DOWNLOAD_OPTIONS)
    if (!opts) throw new Error('unsupported download option')
    if (opts.dir) rememberDir(opts.dir)
    const content = fs.readFileSync(resolved).toString('base64')
    log('action', `add${kind} ${resolved} dir=${opts.dir || ''}`)
    if (kind === 'torrent') {
      return aria2.request('aria2.addTorrent', [content, [], opts])
    }
    return aria2.request('aria2.addMetalink', [content, opts])
  }

  handle('torrent:add', (_e, filePath: string, options?: Record<string, unknown>) =>
    addFile('torrent', filePath, options)
  )
  handle('metalink:add', (_e, filePath: string, options?: Record<string, unknown>) =>
    addFile('metalink', filePath, options)
  )

  /* -------------------------------------------------------------- dialogs */

  handle('dialog:chooseDirectory', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    rememberDir(r.filePaths[0])
    return r.filePaths[0]
  })

  handle('dialog:chooseKeyFile', async () => {
    const lang = settings.get('language') === 'ar' ? 'ar' : 'en'
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      title: tr(lang, 'add.privateKey')
    })
    return result.canceled ? null : result.filePaths[0] || null
  })

  handle(
    'dialog:chooseFiles',
    async (_e, filters?: Array<{ name: string; extensions: string[] }>) => {
      const r = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters:
          filters ||
          ([
            { name: 'Torrent', extensions: ['torrent'] },
            { name: 'Metalink', extensions: ['metalink', 'meta4'] }
          ] as Array<{ name: string; extensions: string[] }>)
      })
      const files = r.canceled ? [] : r.filePaths
      for (const f of files) {
        pickedFiles.add(path.resolve(f))
        while (pickedFiles.size > MAX_REMEMBERED_FILES) {
          const oldest = pickedFiles.values().next().value
          if (oldest === undefined) break
          pickedFiles.delete(oldest)
        }
      }
      return files
    }
  )
}
