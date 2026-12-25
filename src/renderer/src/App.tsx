import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  Language,
  ThemePreference,
  UpdateDownloadState,
  UpdateInfo
} from '../../shared/types'
import type { Page } from './types'
import { useDownloads } from './downloads'
import { getErrorMessage } from './lib'
import {
  THEME_STORAGE_KEY,
  applyThemeClass,
  readStoredTheme,
  resolveDark,
  systemPrefersDark
} from './theme'
import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import DownloadsPage from './components/DownloadsPage'
import SettingsPage from './components/SettingsPage'
import GuidePage from './components/GuidePage'
import AddDownloadDialog from './components/AddDownloadDialog'
import LogDialog from './components/LogDialog'
import UpdateBanner from './components/UpdateBanner'
import EngineBanner from './components/EngineBanner'
import Toast, { type ToastData, type ToastKind } from './components/Toast'
import ConfirmDialog from './components/ConfirmDialog'
import { BrandMark } from './components/Brand'
import { shortcutAction } from './shortcuts'

const UPDATE_DISMISS_KEY = 'spate.dismissUpdate'

interface EngineState {
  ready: boolean
  message: string | null
  restarting: boolean
}

function readDismissedUpdate(): string {
  try {
    return localStorage.getItem(UPDATE_DISMISS_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function App() {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<AppState | null>(null)
  const [page, setPage] = useState<Page>('downloads')
  const [theme, setTheme] = useState<ThemePreference>(() => readStoredTheme())
  const [systemDark, setSystemDark] = useState<boolean>(() => systemPrefersDark())
  const [engine, setEngine] = useState<EngineState>({
    ready: false,
    message: null,
    restarting: false
  })
  const [showOfflineBanner, setShowOfflineBanner] = useState(false)
  const [toast, setToast] = useState<ToastData | null>(null)
  const toastTimer = useRef<number | null>(null)
  const pageScrollRef = useRef<HTMLDivElement>(null)
  const updateDownloadBusy = useRef(false)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateDownload, setUpdateDownload] = useState<UpdateDownloadState | null>(null)
  const [dismissedUpdate, setDismissedUpdate] = useState<string>(() => readDismissedUpdate())
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [addPrefill, setAddPrefill] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [showLog, setShowLog] = useState(false)
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [pendingNav, setPendingNav] = useState<Page | null>(null)

  const language: Language = state?.settings.language === 'ar' ? 'ar' : 'en'
  const dark = resolveDark(theme, systemDark)

  const clearToastTimer = useCallback((): void => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
  }, [])

  const closeToast = useCallback((): void => {
    clearToastTimer()
    setToast(null)
  }, [clearToastTimer])

  const notify = useCallback(
    (
      message: string,
      kind: ToastKind = 'info',
      action?: { label: string; onAction: () => void }
    ): void => {
      clearToastTimer()
      setToast({
        message,
        kind,
        actionLabel: action?.label,
        onAction: action?.onAction
      })
      toastTimer.current = window.setTimeout(
        () => {
          setToast(null)
          toastTimer.current = null
        },
        kind === 'error' ? 6000 : 3600
      )
    },
    [clearToastTimer]
  )

  const startUpdateDownload = useCallback(
    async (info: UpdateInfo): Promise<void> => {
      if (updateDownloadBusy.current) return
      updateDownloadBusy.current = true
      closeToast()
      setDismissedUpdate('')
      try {
        localStorage.removeItem(UPDATE_DISMISS_KEY)
      } catch {
        /* storage unavailable */
      }
      pageScrollRef.current?.scrollTo({ top: 0 })
      setUpdateDownload({
        version: info.latestVersion,
        phase: 'checksum',
        received: 0,
        total: 0,
        percent: 0
      })
      try {
        const result = await window.api.update.download(info)
        if (result.ok) {
          setUpdateDownload({
            version: info.latestVersion,
            phase: 'done',
            received: 0,
            total: 0,
            percent: 100,
            path: result.path,
            fileName: result.fileName,
            alreadyDownloaded: result.alreadyDownloaded
          })
        } else {
          setUpdateDownload({
            version: info.latestVersion,
            phase: result.error === 'cancelled' ? 'cancelled' : 'error',
            received: 0,
            total: 0,
            percent: 0,
            error: result.error
          })
        }
      } catch (downloadError) {
        setUpdateDownload({
          version: info.latestVersion,
          phase: 'error',
          received: 0,
          total: 0,
          percent: 0,
          error: getErrorMessage(downloadError)
        })
      } finally {
        updateDownloadBusy.current = false
      }
    },
    [closeToast]
  )

  const refresh = useCallback(async (): Promise<void> => {
    const next = await window.api.getState()
    setState(next)
  }, [])

  const handleSettingsDirty = useCallback((dirty: boolean): void => {
    setSettingsDirty(dirty)
    void window.api.settings.setDirty(dirty).catch(() => {})
  }, [])

  const openAdd = useCallback((prefill?: string | null): void => {
    setAddPrefill((prefill ?? '').trim())
    setShowAdd(true)
  }, [])

  const closeAdd = useCallback((): void => {
    setShowAdd(false)
    setAddPrefill('')
  }, [])

  const retryEngine = useCallback(async (): Promise<void> => {
    setEngine((previous) => ({ ...previous, restarting: true }))
    try {
      const result = await window.api.engine.restart()
      if (result.ready) {
        setEngine({ ready: true, message: null, restarting: false })
      } else {
        notify(t('engine.stillDown'), 'error')
      }
    } catch (retryError) {
      notify(getErrorMessage(retryError), 'error')
    } finally {
      setEngine((previous) => ({ ...previous, restarting: false }))
    }
  }, [notify, t])

  const checkUpdates = useCallback(
    async (manual: boolean): Promise<void> => {
      setCheckingUpdate(true)
      try {
        const info = await window.api.update.check()
        setUpdate(info.hasUpdate ? info : null)
        if (manual) {
          if (info.hasUpdate) {
            setDismissedUpdate('')
            try {
              localStorage.removeItem(UPDATE_DISMISS_KEY)
            } catch {
              /* storage unavailable */
            }
            notify(t('update.available', { version: info.latestVersion }), 'info', {
              label: t('update.download'),
              onAction: () => void startUpdateDownload(info)
            })
          } else {
            notify(t('update.upToDate'), 'success')
          }
        }
      } catch {
        if (manual) notify(t('update.failed'), 'error')
      } finally {
        setCheckingUpdate(false)
      }
    },
    [notify, startUpdateDownload, t]
  )

  const dismissUpdate = useCallback((): void => {
    if (!update) return
    setUpdateDownload(null)
    setDismissedUpdate(update.latestVersion)
    try {
      localStorage.setItem(UPDATE_DISMISS_KEY, update.latestVersion)
    } catch {
      /* storage unavailable */
    }
  }, [update])

  const cancelUpdate = useCallback(async (): Promise<void> => {
    try {
      await window.api.update.cancel()
    } catch {
      /* the active download call reports its own result */
    }
  }, [])

  const revealUpdate = useCallback(async (): Promise<void> => {
    try {
      const revealed = await window.api.update.reveal()
      if (!revealed) notify(t('update.revealFailed'), 'error')
    } catch (revealError) {
      notify(getErrorMessage(revealError), 'error')
    }
  }, [notify, t])

  const changeLanguage = useCallback(
    async (next: Language): Promise<void> => {
      if (!state) return
      try {
        const saved = await window.api.settings.set('language', next)
        setState((previous) => (previous ? { ...previous, settings: saved } : previous))
      } catch (languageError) {
        notify(getErrorMessage(languageError), 'error')
      }
    },
    [notify, state]
  )

  const handleAdded = useCallback((): void => {
    closeAdd()
    notify(t('add.added'), 'success')
  }, [closeAdd, notify, t])

  const requestNavigate = useCallback(
    (next: Page): void => {
      if (next === page) return
      if (page === 'settings' && settingsDirty) {
        setPendingNav(next)
        return
      }
      setPage(next)
    },
    [page, settingsDirty]
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const systemQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent): void => setSystemDark(event.matches)
    systemQuery.addEventListener('change', onChange)
    return () => systemQuery.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyThemeClass(dark)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      /* storage unavailable */
    }
  }, [dark, theme])

  useEffect(() => {
    if (!state) return
    const lang: Language = state.settings.language === 'ar' ? 'ar' : 'en'
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.title = 'SPATE'
    if (i18n.language !== lang) void i18n.changeLanguage(lang)
  }, [state?.settings.language, i18n])

  useEffect(() => {
    if (engine.ready || engine.message) {
      setShowOfflineBanner(false)
      return
    }
    const timer = window.setTimeout(() => setShowOfflineBanner(true), 2500)
    return () => window.clearTimeout(timer)
  }, [engine.ready, engine.message])

  useEffect(() => {
    const offReady = window.api.on('aria2:ready', () => {
      setEngine({ ready: true, message: null, restarting: false })
    })
    const offExit = window.api.on('aria2:exit', (payload) => {
      const data = payload as { message?: string } | null
      setEngine((previous) => ({
        ready: false,
        message: data?.message ?? null,
        restarting: previous.restarting
      }))
    })
    const offUpdate = window.api.on('update:result', (payload) => {
      const info = payload as UpdateInfo
      setUpdate(info.hasUpdate ? info : null)
    })
    const offUpdateProgress = window.api.on('update:progress', (payload) => {
      const next = payload as UpdateDownloadState | null
      if (next && typeof next.version === 'string') setUpdateDownload(next)
    })
    const offClipboard = window.api.on('clipboard:url', (payload) => {
      const url = typeof payload === 'string' ? payload : ''
      if (!url) return
      notify(t('toast.urlCaptured'), 'info', {
        label: t('toast.addLink'),
        onAction: () => openAdd(url)
      })
    })
    const offError = window.api.on('app:error', (payload) => {
      const data = payload as { message?: string } | null
      notify(data?.message || t('errors.generic'), 'error')
    })
    const offNotice = window.api.on('app:notice', (payload) => {
      const data = payload as { message?: string } | null
      if (data?.message) notify(t(data.message))
    })

    let attempts = 0
    const timer = window.setInterval(() => {
      attempts++
      window.api.rpc
        .call('aria2.getVersion', [])
        .then(() => {
          window.clearInterval(timer)
          setEngine((previous) =>
            previous.ready ? previous : { ready: true, message: null, restarting: false }
          )
        })
        .catch(() => {
          if (attempts > 30) window.clearInterval(timer)
        })
    }, 1000)

    return () => {
      offReady()
      offExit()
      offUpdate()
      offUpdateProgress()
      offClipboard()
      offError()
      offNotice()
      window.clearInterval(timer)
    }
  }, [notify, openAdd, t])

  useEffect(() => {
    if (!update) setUpdateDownload(null)
    else if (updateDownload && updateDownload.version !== update.latestVersion) {
      setUpdateDownload(null)
    }
  }, [update, updateDownload])

  useEffect(() => () => clearToastTimer(), [clearToastTimer])

  useEffect(() => {
    let alive = true
    window.api.update
      .check()
      .then((info) => {
        if (alive) setUpdate(info.hasUpdate ? info : null)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const downloads = useDownloads(engine.ready)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      const action = shortcutAction(event, {
        page,
        engineReady: engine.ready,
        modalOpen: document.querySelector('[role="dialog"]') !== null
      })
      if (!action) return
      event.preventDefault()
      if (action === 'new-download') {
        openAdd()
      } else if (action === 'search') {
        const input = document.querySelector<HTMLInputElement>('input[type="search"]')
        input?.focus()
        input?.select()
      } else if (action === 'guide') {
        requestNavigate('guide')
      } else {
        requestNavigate('settings')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [engine.ready, openAdd, page, requestNavigate])

  if (!state) {
    return (
      <div className="boot">
        <div className="boot-mark">
          <BrandMark size={72} />
        </div>
        <div className="boot-name">SPATE</div>
        <div className="boot-sub">{t('app.tagline')}</div>
        <div className="boot-spinner" aria-hidden="true" />
        <div className="boot-text">{t('common.loading')}</div>
      </div>
    )
  }

  const pageTitle =
    page === 'downloads'
      ? t('page.downloadsTitle')
      : page === 'settings'
        ? t('page.settingsTitle')
        : t('page.guideTitle')
  const pageSubtitle =
    page === 'downloads'
      ? t('page.downloadsSubtitle')
      : page === 'settings'
        ? t('page.settingsSubtitle')
        : t('page.guideSubtitle')
  const canAdd = engine.ready
  const offlineBanner = !engine.ready && (engine.message !== null || showOfflineBanner)
  const updateVisible = Boolean(update?.hasUpdate && update.latestVersion !== dismissedUpdate)

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        onNavigate={requestNavigate}
        language={language}
        onChangeLanguage={(next) => void changeLanguage(next)}
        theme={theme}
        onCycleTheme={() =>
          setTheme((previous) =>
            previous === 'system' ? 'light' : previous === 'light' ? 'dark' : 'system'
          )
        }
        engineReady={engine.ready}
        engineMessage={engine.message}
        version={state.version}
        downloadSpeed={downloads.globalStat.downloadSpeed}
        activeCount={downloads.active.length}
        queuedCount={downloads.waiting.length}
        onShowLog={() => setShowLog(true)}
      />

      <main className="main">
        <Topbar
          title={pageTitle}
          subtitle={pageSubtitle}
          canAdd={canAdd}
          onNewDownload={() => openAdd()}
        />

        <div className="page-scroll" ref={pageScrollRef}>
          {offlineBanner && (
            <EngineBanner
              message={engine.message}
              restarting={engine.restarting}
              onRetry={() => void retryEngine()}
            />
          )}
          {update && updateVisible && (
            <UpdateBanner
              update={update}
              state={updateDownload?.version === update.latestVersion ? updateDownload : null}
              onDownload={() => void startUpdateDownload(update)}
              onCancel={() => void cancelUpdate()}
              onReveal={() => void revealUpdate()}
              onDismiss={dismissUpdate}
            />
          )}

          {page === 'downloads' ? (
            <DownloadsPage
              downloads={downloads}
              engineReady={engine.ready}
              onOpenAdd={() => openAdd()}
              onOpenGuide={() => requestNavigate('guide')}
              notify={notify}
            />
          ) : page === 'settings' ? (
            <SettingsPage
              state={state}
              onChanged={refresh}
              onCheckUpdates={() => void checkUpdates(true)}
              checkingUpdate={checkingUpdate}
              onShowLog={() => setShowLog(true)}
              onShowGuide={() => requestNavigate('guide')}
              onDirtyChange={handleSettingsDirty}
              notify={notify}
            />
          ) : (
            <GuidePage
              engineReady={engine.ready}
              onOpenAdd={() => openAdd()}
              onOpenSettings={() => requestNavigate('settings')}
            />
          )}
        </div>
      </main>

      {showAdd && (
        <AddDownloadDialog
          settings={state.settings}
          downloads={downloads}
          engineReady={engine.ready}
          initialUrls={addPrefill}
          onClose={closeAdd}
          onAdded={handleAdded}
        />
      )}

      {showLog && <LogDialog onClose={() => setShowLog(false)} notify={notify} />}

      {pendingNav && (
        <ConfirmDialog
          title={t('settings.discardTitle')}
          body={t('settings.discardBody')}
          confirmLabel={t('settings.discard')}
          danger
          onCancel={() => setPendingNav(null)}
          onConfirm={() => {
            if (pendingNav) setPage(pendingNav)
            setPendingNav(null)
          }}
        />
      )}

      {toast && <Toast toast={toast} onClose={closeToast} />}
    </div>
  )
}
