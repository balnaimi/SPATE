import { app, BrowserWindow, dialog, shell, Menu, nativeTheme } from 'electron'
import path from 'path'
import { SettingsStore } from './store'
import { Aria2Manager, notificationGid } from './aria2'
import { registerIpc } from './ipc'
import { TrayController } from './tray'
import { ClipboardMonitor } from './clipboard'
import { SpeedScheduler } from './scheduler'
import { WatchFolder } from './watchFolder'
import { tr } from './locale'
import { checkForUpdates } from './updates'
import { updateDownloader } from './updateDownload'
import { setDataDir } from './paths'
import { isPathInside } from './validate'
import { initLogger, log } from './logger'
import type { FileInfo, Language } from '../shared/types'
import { isMetadataTransfer, transferName } from '../shared/naming'

const WIDTH = 1240
const HEIGHT = 820
const MIN_WIDTH = 1120
const MIN_HEIGHT = 620
/** Backoff between engine restarts, in ms (last value repeats). */
const RESTART_BACKOFF = [3000, 6000, 12000, 24000, 60000]
const MAX_RESTARTS = 5

let mainWindow: BrowserWindow | null = null
let settings: SettingsStore | null = null
let aria2: Aria2Manager | null = null
let tray: TrayController | null = null
let clipboard: ClipboardMonitor | null = null
let scheduler: SpeedScheduler | null = null
let watchFolder: WatchFolder | null = null
let quitting = false
let quitStarted = false
let restartAttempts = 0
/** The session is only cleaned once per app run. */
let startupCleanupDone = false
let restartTimer: ReturnType<typeof setTimeout> | null = null
/** Set by the renderer while the Settings form has unsaved edits. */
let settingsDirty = false
let unsavedPromptOpen = false

function createWindow(): void {
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '..', '..', 'build', 'icon.png')

  mainWindow = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    autoHideMenuBar: true,
    show: false,
    title: 'SPATE',
    icon,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#071a1f' : '#f4f7f5',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    const canStartHidden = Boolean(tray?.isAvailable() && settings?.get('startMinimized'))
    if (!canStartHidden) mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Right-click context menu: enable Cut/Copy/Paste/Select All in inputs.
  mainWindow.webContents.on('context-menu', (_e, params) => {
    const items: Electron.MenuItemConstructorOptions[] = []
    if (params.isEditable) {
      items.push(
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { role: 'selectAll' }
      )
    } else if (params.selectionText.trim().length > 0) {
      items.push({ role: 'copy' })
    }
    if (items.length > 0) Menu.buildFromTemplate(items).popup()
  })

  // Never navigate the privileged renderer away from the app's own content.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!isAllowedAppUrl(url)) e.preventDefault()
  })
  mainWindow.webContents.on('will-redirect', (e, url) => {
    if (!isAllowedAppUrl(url)) e.preventDefault()
  })
  mainWindow.webContents.on('will-attach-webview', (e) => e.preventDefault())

  mainWindow.on('close', (e) => {
    if (!quitting && tray?.isAvailable() && settings?.get('minimizeToTray')) {
      e.preventDefault()
      mainWindow?.hide()
      return
    }
    if (!quitting && settingsDirty) {
      e.preventDefault()
      if (unsavedPromptOpen) return
      unsavedPromptOpen = true
      void (async () => {
        const discard = await askDiscardChanges(mainWindow)
        unsavedPromptOpen = false
        if (discard) {
          settingsDirty = false
          mainWindow?.close()
        }
      })()
    }
  })

  // Tell the renderer once it is actually listening (a notice sent before the
  // page loads would be dropped).
  mainWindow.webContents.once('did-finish-load', () => {
    const load = settings?.lastLoad
    if (load?.repaired) {
      sendToRenderer('app:notice', {
        message: load.recovered ? 'notice.settingsRecovered' : 'notice.settingsReset'
      })
    }
  })

  const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

/** Only the packaged renderer (file:// inside its own dir) or the dev server. */
function isAllowedAppUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    if (url.protocol === 'file:') {
      const rendererDir = path.join(__dirname, '../renderer')
      return isPathInside(decodeURIComponent(url.pathname), rendererDir)
    }
    const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
    if (devUrl && url.origin === new URL(devUrl).origin) return true
    return false
  } catch {
    return false
  }
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

function currentLanguage(): Language {
  return settings?.get('language') === 'ar' ? 'ar' : 'en'
}

function registerAria2Handlers(): void {
  if (!aria2 || !tray) return
  const engine = aria2
  const trayCtl = tray

  const STATUS_KEYS = [
    'status',
    'files',
    'bittorrent',
    'totalLength',
    'completedLength',
    'errorCode',
    'errorMessage',
    'dir',
    'followedBy',
    'following'
  ]

  interface StatusLike {
    status?: string
    files?: FileInfo[]
    bittorrent?: { info?: { name?: string } }
    totalLength?: string
    completedLength?: string
    errorCode?: string
    errorMessage?: string
    dir?: string
    followedBy?: string[]
    following?: string
  }

  /** One readable line describing a download, for the diagnostic log. */
  const describe = async (gid: string): Promise<string> => {
    try {
      const st = (await engine.request('aria2.tellStatus', [gid, STATUS_KEYS])) as StatusLike
      const file = st.files?.[0]?.path || ''
      const name = transferName({ gid, files: st.files, bittorrent: st.bittorrent })
      const parts = [
        `gid=${gid}`,
        `name=${name}`,
        `status=${st.status ?? '?'}`,
        `bytes=${st.completedLength ?? '?'}/${st.totalLength ?? '?'}`
      ]
      if (file) parts.push(`file=${file}`)
      if (st.errorCode && st.errorCode !== '0') {
        parts.push(`errorCode=${st.errorCode}`, `errorMessage=${st.errorMessage ?? ''}`)
      }
      if (st.following) parts.push(`following=${st.following}`)
      if (st.followedBy?.length) parts.push(`followedBy=${st.followedBy.join(',')}`)
      return parts.join(' ')
    } catch (e) {
      return `gid=${gid} (status unavailable: ${e instanceof Error ? e.message : String(e)})`
    }
  }

  engine.onEvent('aria2.onDownloadStart', (params) => {
    log('download', `started gid=${notificationGid(params) || '?'}`)
  })

  engine.onEvent('aria2.onDownloadPause', (params) => {
    log('download', `paused gid=${notificationGid(params) || '?'}`)
  })

  engine.onEvent('aria2.onDownloadStop', (params) => {
    log('download', `stopped gid=${notificationGid(params) || '?'}`)
  })

  engine.onEvent('aria2.onDownloadComplete', async (params) => {
    const gid = notificationGid(params)
    const summary = await describe(gid)
    log('download', `COMPLETE ${summary}`)
    let status: StatusLike = {}
    try {
      status = (await engine.request('aria2.tellStatus', [
        gid,
        ['files', 'bittorrent', 'followedBy']
      ])) as StatusLike
    } catch {
      /* ignore */
    }
    sendToRenderer('aria2:event', { method: 'aria2.onDownloadComplete', params: [gid] })
    // A magnet metadata pseudo-download and a followed .torrent/.metalink
    // descriptor are implementation details. Only the real content download
    // should raise a desktop notification.
    if (
      !status.followedBy?.length &&
      !isMetadataTransfer({ gid, files: status.files, bittorrent: status.bittorrent })
    ) {
      const name = transferName({ gid, files: status.files, bittorrent: status.bittorrent })
      trayCtl.notify(tr(currentLanguage(), 'notify.downloadComplete'), name || String(gid))
    }
  })

  engine.onEvent('aria2.onBtDownloadComplete', async (params) => {
    log('download', `BT COMPLETE ${await describe(notificationGid(params))}`)
  })

  engine.onEvent('aria2.onDownloadError', async (params) => {
    const gid = notificationGid(params)
    // This line is the whole point of the log: what failed, and why.
    log('download', `FAILED ${await describe(gid)}`)
    sendToRenderer('aria2:event', { method: 'aria2.onDownloadError', params: [gid] })
    let status: StatusLike = {}
    try {
      status = (await engine.request('aria2.tellStatus', [
        gid,
        ['files', 'bittorrent']
      ])) as StatusLike
    } catch {
      /* the notification falls back to the GID */
    }
    const metadata = isMetadataTransfer({ gid, files: status.files, bittorrent: status.bittorrent })
    const name = metadata
      ? tr(currentLanguage(), 'downloads.metadataName')
      : transferName({ gid, files: status.files, bittorrent: status.bittorrent })
    trayCtl.notify(tr(currentLanguage(), 'notify.downloadError'), name || String(gid))
  })

  engine.on('event', (ev) => sendToRenderer('aria2:event', ev))

  engine.on('process-error', (err: Error) => {
    log('aria2', 'process error: ' + err.message)
    sendToRenderer('app:error', { message: 'aria2c: ' + err.message })
  })

  engine.on('process-exit', ({ code, signal }: { code: number | null; signal: string | null }) => {
    log('aria2', `process exited (code=${code} signal=${signal})`)
    sendToRenderer('aria2:exit', {
      code,
      signal,
      message: engine.lastError || `aria2c exited (code=${code})`
    })
    scheduleRestart()
  })
}

/**
 * Restart the engine with exponential backoff and a hard attempt cap, so a
 * binary that cannot start never turns into an infinite spawn loop.
 */
function scheduleRestart(): void {
  if (quitting || restartTimer) return
  if (restartAttempts >= MAX_RESTARTS) {
    console.error('[aria2] restart limit reached; giving up')
    return
  }
  const wait = RESTART_BACKOFF[Math.min(restartAttempts, RESTART_BACKOFF.length - 1)]
  restartAttempts++
  log('aria2', `restart #${restartAttempts} scheduled in ${wait}ms`)
  restartTimer = setTimeout(() => {
    restartTimer = null
    void startAria2()
  }, wait)
  restartTimer.unref?.()
}

async function startAria2(): Promise<void> {
  if (!aria2 || quitting) return
  try {
    const info = await aria2.start()
    restartAttempts = 0
    log('aria2', `engine ready on port ${info.port}`)
    try {
      const engineInfo = (await aria2.request('aria2.getVersion', [])) as {
        version?: string
        enabledFeatures?: string[]
      }
      log(
        'aria2',
        `version=${engineInfo.version || 'unknown'} features=${(engineInfo.enabledFeatures || []).join(',')}`
      )
    } catch {
      /* the version is only diagnostic information */
    }
    // aria2 restores "error/unfinished" downloads from the session file and
    // retries them on every start, so a transfer that can never succeed comes
    // back forever. Snapshot those pre-existing results before the window can
    // add anything, then drop only that snapshot. This avoids wiping a quick
    // download that finishes shortly after launch.
    let restoredGids = new Set<string>()
    if (!startupCleanupDone) {
      startupCleanupDone = true
      restoredGids = await snapshotStoppedGids()
      if (restoredGids.size) {
        setTimeout(() => void clearRestoredResults(restoredGids), 2000).unref?.()
      }
    }
    sendToRenderer('aria2:ready', { port: info.port })
    scheduler?.start()
    void scheduler?.apply().catch(() => {})
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    log('aria2', 'failed to start: ' + message)
    sendToRenderer('aria2:exit', { code: null, signal: null, message })
    scheduleRestart()
  }
}

/** The stopped GIDs that existed when the engine first became ready. */
async function snapshotStoppedGids(): Promise<Set<string>> {
  const gids = new Set<string>()
  if (!aria2) return gids
  try {
    const stopped = (await aria2.request('aria2.tellStopped', [0, 1000, ['gid']], 3000)) as
      Array<{ gid?: string }> | undefined
    for (const item of stopped ?? []) {
      if (typeof item.gid === 'string' && item.gid) gids.add(item.gid)
    }
  } catch (e) {
    log(
      'aria2',
      'could not snapshot restored results: ' + (e instanceof Error ? e.message : String(e))
    )
  }
  return gids
}

/**
 * Remove only download results captured from a previous session, then persist
 * the session immediately. Results created after launch are never touched.
 */
async function clearRestoredResults(gids: Set<string>): Promise<void> {
  if (!aria2 || quitting || gids.size === 0) return
  let removed = 0
  for (const gid of gids) {
    try {
      await aria2.request('aria2.removeDownloadResult', [gid], 2000)
      removed++
    } catch {
      /* the user may already have removed this row */
    }
  }
  try {
    await aria2.request('aria2.saveSession', [], 5000)
    log('aria2', `cleared ${removed} pre-existing finished/failed download result(s)`)
  } catch (e) {
    log('aria2', 'startup cleanup failed: ' + (e instanceof Error ? e.message : String(e)))
  }
}

/** Ask before discarding unsaved Settings edits. */
async function askDiscardChanges(parent: BrowserWindow | null): Promise<boolean> {
  const lang = currentLanguage()
  const options = {
    type: 'warning' as const,
    buttons: [tr(lang, 'common.cancel'), tr(lang, 'settings.discard')],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: tr(lang, 'settings.discardTitle'),
    detail: tr(lang, 'settings.discardBody')
  }
  const result =
    parent && !parent.isDestroyed()
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options)
  return result.response === 1
}

/** Manual retry from the UI: reset the backoff budget and try again. */
async function restartEngine(): Promise<void> {
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  restartAttempts = 0
  await startAria2()
}

async function runUpdateCheck(): Promise<void> {
  try {
    const info = await checkForUpdates()
    log('update', `check: current=${info.currentVersion} latest=${info.latestVersion}`)
    sendToRenderer('update:result', info)
  } catch (e) {
    log('update', 'check failed: ' + (e instanceof Error ? e.message : String(e)))
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(null)
      setDataDir(app.getPath('userData'))
      initLogger(app.getPath('userData'))
      settings = new SettingsStore('en')
      log('app', `SPATE ${app.getVersion()} starting (packaged=${app.isPackaged})`)
      log(
        'app',
        `settings loaded (repaired=${settings.lastLoad.repaired} recovered=${settings.lastLoad.recovered})`
      )
      aria2 = new Aria2Manager(settings, {
        isPackaged: app.isPackaged,
        resourcesPath: process.resourcesPath
      })
      clipboard = new ClipboardMonitor(settings)
      scheduler = new SpeedScheduler(settings, aria2)
      watchFolder = new WatchFolder(settings, aria2)

      tray = new TrayController({
        settings,
        aria2,
        showWindow: () => {
          if (mainWindow) {
            mainWindow.show()
            mainWindow.focus()
          }
        },
        language: currentLanguage
      })
      tray.create()

      registerIpc({
        settings,
        aria2,
        clipboard,
        scheduler,
        restartEngine,
        refreshTrayMenu: () => tray?.rebuildMenu(),
        trayAvailable: tray.isAvailable(),
        setSettingsDirty: (dirty) => {
          settingsDirty = dirty
        },
        sendToRenderer
      })

      createWindow()

      clipboard.on('url', (url: string) => sendToRenderer('clipboard:url', url))
      clipboard.start()
      watchFolder.start()

      registerAria2Handlers()
      void startAria2()
      void runUpdateCheck()
      setInterval(() => void runUpdateCheck(), 6 * 60 * 60 * 1000).unref?.()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
        else mainWindow?.show()
      })
    })
    .catch((e: unknown) => {
      // A failure while booting must be loud, not an unhandled rejection.
      console.error('[boot] failed:', e instanceof Error ? e.stack || e.message : e)
    })

  app.on('before-quit', (event) => {
    if (settingsDirty) {
      event.preventDefault()
      if (unsavedPromptOpen) return
      unsavedPromptOpen = true
      void (async () => {
        const discard = await askDiscardChanges(mainWindow)
        unsavedPromptOpen = false
        if (discard) {
          settingsDirty = false
          app.quit()
        }
      })()
      return
    }
    quitting = true
    if (restartTimer) {
      clearTimeout(restartTimer)
      restartTimer = null
    }
  })

  app.on('window-all-closed', () => {
    if (
      process.platform !== 'darwin' &&
      !(tray?.isAvailable() && settings?.get('minimizeToTray'))
    ) {
      app.quit()
    }
  })

  app.on('will-quit', (e) => {
    updateDownloader.cancel()
    if (quitStarted || !aria2) return
    quitStarted = true
    e.preventDefault()
    // Hard safety net: never let a wedged engine keep the app alive.
    const hardExit = setTimeout(() => app.exit(0), 8000)
    hardExit.unref?.()
    void (async () => {
      try {
        await aria2?.shutdown()
      } catch {
        /* ignore */
      }
      try {
        clipboard?.stop()
      } catch {
        /* ignore */
      }
      try {
        scheduler?.stop()
      } catch {
        /* ignore */
      }
      try {
        watchFolder?.stop()
      } catch {
        /* ignore */
      }
      try {
        tray?.destroy()
      } catch {
        /* ignore */
      }
      log('app', 'shutdown complete')
      clearTimeout(hardExit)
      app.exit(0)
    })()
  })
}
