import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDown,
  ClipboardPaste,
  FileUp,
  FolderOpen,
  KeyRound,
  Link2,
  LoaderCircle,
  TriangleAlert,
  X
} from 'lucide-react'
import type { Settings } from '../../../shared/types'
import type { DownloadsApi } from '../downloads'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import { getErrorMessage, joinPath } from '../lib'
import { extractUrls } from '../../../shared/urls'
import { credentialOptions } from '../credentials'
import { probeConnectionOverrides } from '../connectionProbe'

interface AddDownloadDialogProps {
  settings: Settings
  downloads: DownloadsApi
  engineReady: boolean
  initialUrls?: string | null
  onClose: () => void
  onAdded: (count: number) => void
}

type Mode = 'links' | 'file'

function filenameFromUrl(url: string): string | null {
  if (/^magnet:/i.test(url)) return null
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean)
    if (!parts.length) return null
    return decodeURIComponent(parts[parts.length - 1])
  } catch {
    return null
  }
}

function supportedLinks(text: string): string[] {
  return extractUrls(text)
}

export default function AddDownloadDialog({
  settings,
  downloads,
  engineReady,
  initialUrls,
  onClose,
  onAdded
}: AddDownloadDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const [mode, setMode] = useState<Mode>('links')
  const [urls, setUrls] = useState(initialUrls ?? '')
  const [files, setFiles] = useState<string[]>([])
  const [category, setCategory] = useState('')
  const [dir, setDir] = useState(settings.downloadDir || '')
  const [connections, setConnections] = useState('')
  const [limitDownload, setLimitDownload] = useState('')
  const [limitUpload, setLimitUpload] = useState('')
  const [authUser, setAuthUser] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [privateKeyPath, setPrivateKeyPath] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflicts, setConflicts] = useState<string[] | null>(null)
  const [resumable, setResumable] = useState<string[] | null>(null)
  const [stalled, setStalled] = useState<string[] | null>(null)

  const categories = settings.categories || []
  const validUrls = useMemo(() => supportedLinks(urls), [urls])
  const ignoredLines = useMemo(() => {
    const lines = urls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    return lines.filter((line) => supportedLinks(line).length === 0).length
  }, [urls])
  const confirmOpen = conflicts !== null || resumable !== null || stalled !== null
  const busyOrUnavailable = busy || !engineReady

  const finalDir = (): string => {
    const base = dir || settings.downloadDir
    if (!category) return base
    const selected = categories.find((entry) => entry.id === category)
    return selected?.dir ? joinPath(base, selected.dir) : base
  }

  const pickDirectory = async (): Promise<void> => {
    const chosen = await window.api.dialog.chooseDirectory()
    if (chosen) setDir(chosen)
  }

  const pickKeyFile = async (): Promise<void> => {
    const chosen = await window.api.dialog.chooseKeyFile()
    if (chosen) setPrivateKeyPath(chosen)
  }

  const pickFiles = async (): Promise<void> => {
    const picked = await window.api.dialog.chooseFiles([
      { name: t('add.fileFilter'), extensions: ['torrent', 'metalink', 'meta4'] }
    ])
    if (picked.length) {
      setFiles((previous) => Array.from(new Set([...previous, ...picked])))
      setMode('file')
    }
  }

  const paste = async (): Promise<void> => {
    try {
      const text = (await window.api.clipboard.read()).trim()
      if (!text) {
        setError(t('add.pasteEmpty'))
        return
      }
      setUrls((previous) => (previous.trim() ? `${previous.trim()}\n${text}` : text))
      setMode('links')
      setError('')
    } catch (pasteError) {
      setError(getErrorMessage(pasteError))
    }
  }

  const manualConnections = (): Record<string, string> => {
    if (!connections) return {}
    return { 'max-connection-per-server': connections, split: connections }
  }

  const baseOptions = (baseDir: string): Record<string, string> => ({
    dir: baseDir,
    'max-connection-per-server': String(settings.maxConnectionsPerServer),
    split: String(settings.split),
    'min-split-size': settings.minSplitSize,
    'max-tries': String(settings.maxTries),
    'retry-wait': String(settings.retryWait),
    timeout: String(settings.timeout),
    'connect-timeout': String(settings.connectTimeout),
    'seed-time': String(settings.seedTime),
    'seed-ratio': String(Number.isFinite(settings.seedRatio) ? settings.seedRatio : 1),
    ...perDownloadLimits(),
    ...credentialOptions({
      username: authUser,
      password: authPassword,
      privateKey: privateKeyPath
    })
  })

  const perDownloadLimits = (): Record<string, string> => {
    const limits: Record<string, string> = {}
    const download = Number(limitDownload)
    const upload = Number(limitUpload)
    if (Number.isFinite(download) && download > 0) {
      limits['max-download-limit'] = String(Math.max(1, Math.round(download * 1024)))
    }
    if (Number.isFinite(upload) && upload > 0) {
      limits['max-upload-limit'] = String(Math.max(1, Math.round(upload * 1024)))
    }
    return limits
  }

  const connectionOverridesFor = async (url: string): Promise<Record<string, string>> => {
    if (connections) return manualConnections()
    if (!/^https?:/i.test(url)) return {}
    try {
      const probe = await window.api.probe.connections(url)
      return probeConnectionOverrides(probe)
    } catch {
      /* the probe is best-effort; keep the configured defaults */
    }
    return {}
  }

  const doDownload = async (baseDir: string, urlsToAdd: string[]): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      const options = baseOptions(baseDir)
      const fileOptions = { ...options, ...manualConnections() }
      for (const file of files) {
        if (/\.torrent$/i.test(file)) await downloads.addTorrentFile(file, fileOptions)
        else await downloads.addMetalinkFile(file, fileOptions)
      }

      const prepared = await Promise.all(
        urlsToAdd.map(async (url) => ({
          url,
          options: { ...options, ...(await connectionOverridesFor(url)) }
        }))
      )
      for (const entry of prepared) {
        await downloads.addUrls([entry.url], entry.options)
      }

      onAdded(files.length + urlsToAdd.length)
      onClose()
    } catch (downloadError) {
      setError(getErrorMessage(downloadError))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Work out every file this add would produce so the user can be told up front
   * what will happen. Torrents are opened first, because the files that matter
   * are the ones inside the .torrent, not the .torrent itself.
   */
  const plannedEntries = async (
    urlsToCheck: string[]
  ): Promise<Array<{ name: string; length?: number }>> => {
    const entries: Array<{ name: string; length?: number }> = []
    for (const url of urlsToCheck) {
      if (/\.torrent(\?|#|$)/i.test(url)) {
        const info = await window.api.torrent.inspect({ url })
        if (info.ok) {
          for (const file of info.files) entries.push({ name: file.path, length: file.length })
          continue
        }
      }
      const name = filenameFromUrl(url)
      if (name) entries.push({ name })
    }
    for (const file of files) {
      if (!/\.torrent$/i.test(file)) continue
      const info = await window.api.torrent.inspect({ path: file })
      if (info.ok)
        for (const entry of info.files) entries.push({ name: entry.path, length: entry.length })
    }
    return entries
  }

  const submit = async (): Promise<void> => {
    setError('')
    if (!validUrls.length && !files.length) {
      setError(t('add.invalid'))
      return
    }
    const baseDir = finalDir()

    // Nothing is added before the user has seen what is already on disk.
    setBusy(true)
    try {
      const entries = await plannedEntries(validUrls)
      if (entries.length) {
        const preflight = await window.api.download.preflight(baseDir, entries)
        if (preflight.checked) {
          const complete = preflight.files
            .filter((file) => file.state === 'complete')
            .map((file) => file.name)
          const partial = preflight.files
            .filter((file) => file.state === 'partial')
            .map((file) => file.name)
          const broken = preflight.files
            .filter((file) => file.state === 'stalled')
            .map((file) => file.name)
          if (complete.length) {
            setConflicts(complete)
            return
          }
          if (broken.length) {
            setStalled(broken)
            return
          }
          if (partial.length) {
            setResumable(partial)
            return
          }
        }
      }
    } catch (preflightError) {
      setError(getErrorMessage(preflightError))
      return
    } finally {
      setBusy(false)
    }

    await doDownload(baseDir, validUrls)
  }

  const removeFromDisk = async (names: string[]): Promise<boolean> => {
    const baseDir = finalDir()
    const failed: string[] = []
    for (const name of names) {
      const result = await window.api.download.remove(baseDir, name)
      if (!result.ok) failed.push(name)
    }
    if (failed.length) {
      setError(t('add.replaceFailed', { names: failed.join(', ') }))
      return false
    }
    return true
  }

  const confirmReplace = async (): Promise<void> => {
    const names = conflicts ?? []
    setConflicts(null)
    if (!(await removeFromDisk(names))) return
    await doDownload(finalDir(), validUrls)
  }

  const confirmResume = async (): Promise<void> => {
    setResumable(null)
    await doDownload(finalDir(), validUrls)
  }

  const confirmRestart = async (): Promise<void> => {
    const names = stalled ?? []
    setStalled(null)
    if (!(await removeFromDisk(names))) return
    await doDownload(finalDir(), validUrls)
  }

  return (
    <>
      <Modal titleId={titleId} size="lg" onClose={onClose} active={!confirmOpen}>
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{t('add.title')}</h2>
            <p>{t('add.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body add-body">
          <div className="mode-tabs" role="tablist" aria-label={t('add.title')}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'links'}
              className={mode === 'links' ? 'is-active' : ''}
              onClick={() => setMode('links')}
            >
              <Link2 size={15} />
              {t('add.tabLinks')}
              {validUrls.length > 0 && <span className="mode-count">{validUrls.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              className={mode === 'file' ? 'is-active' : ''}
              onClick={() => setMode('file')}
            >
              <FileUp size={15} />
              {t('add.tabFile')}
              {files.length > 0 && <span className="mode-count">{files.length}</span>}
            </button>
          </div>

          {validUrls.length > 0 && files.length > 0 && (
            <p className="mode-summary" role="status">
              {t('add.willAddBoth', { links: validUrls.length, files: files.length })}
            </p>
          )}

          {mode === 'links' ? (
            <div className="form-block">
              <div className="field-label-row">
                <label htmlFor="download-links">{t('add.linksLabel')}</label>
                <span className="field-hint">{t('add.linksHint')}</span>
              </div>
              <textarea
                id="download-links"
                className="input textarea"
                value={urls}
                onChange={(event) => setUrls(event.target.value)}
                placeholder={t('add.placeholder')}
                rows={6}
                spellCheck={false}
                dir="ltr"
                data-autofocus
              />
              <div className="field-foot">
                <span className="muted">
                  {validUrls.length > 0 ? t('add.linksCount', { count: validUrls.length }) : ''}
                  {ignoredLines > 0 && (
                    <span className="field-warning">
                      {t('add.ignoredCount', { count: ignoredLines })}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  onClick={() => void paste()}
                >
                  <ClipboardPaste size={14} />
                  {t('add.paste')}
                </button>
              </div>
            </div>
          ) : (
            <div className="form-block">
              <button type="button" className="file-picker" onClick={() => void pickFiles()}>
                <span className="file-picker-icon" aria-hidden="true">
                  <FileUp size={22} />
                </span>
                <span className="file-picker-copy">
                  <strong>{t('add.filePick')}</strong>
                  <small>{t('add.fileHint')}</small>
                </span>
              </button>
              {files.length > 0 && (
                <div className="file-list">
                  <div className="field-foot">
                    <span className="muted">{t('add.filesCount', { count: files.length })}</span>
                  </div>
                  {files.map((file) => (
                    <div className="file-chip" key={file}>
                      <span className="file-chip-name" title={file}>
                        {file.split('/').pop()}
                      </span>
                      <button
                        type="button"
                        className="file-chip-remove"
                        onClick={() =>
                          setFiles((previous) => previous.filter((entry) => entry !== file))
                        }
                        title={t('add.removeFile')}
                        aria-label={t('add.removeFile')}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="form-grid">
            <div className="form-block">
              <label htmlFor="download-dest">{t('add.destination')}</label>
              <div className="input-with-button">
                <input
                  id="download-dest"
                  className="input"
                  value={dir}
                  onChange={(event) => setDir(event.target.value)}
                  dir="ltr"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void pickDirectory()}
                >
                  <FolderOpen size={15} />
                  {t('common.browse')}
                </button>
              </div>
            </div>

            <div className="form-block">
              <label htmlFor="download-category">{t('add.category')}</label>
              <select
                id="download-category"
                className="input select"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">{t('add.categoryNone')}</option>
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {t(`categories.${entry.id}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <details className="advanced-box">
            <summary>
              <ChevronDown size={16} aria-hidden="true" />
              {t('add.advanced')}
            </summary>
            <div className="advanced-content">
              <label htmlFor="download-connections">{t('add.connections')}</label>
              <select
                id="download-connections"
                className="input select"
                value={connections}
                onChange={(event) => setConnections(event.target.value)}
              >
                <option value="">{t('add.connectionsAuto')}</option>
                {['1', '2', '4', '8', '16'].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <p className="muted">{t('add.connectionsHint')}</p>

              <div className="field-grid">
                <div className="field">
                  <label htmlFor="download-limit">{t('add.downloadLimit')}</label>
                  <input
                    id="download-limit"
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={limitDownload}
                    placeholder={t('add.limitPlaceholder')}
                    onChange={(event) => setLimitDownload(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="download-upload-limit">{t('add.uploadLimit')}</label>
                  <input
                    id="download-upload-limit"
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={limitUpload}
                    placeholder={t('add.limitPlaceholder')}
                    onChange={(event) => setLimitUpload(event.target.value)}
                  />
                </div>
              </div>
              <p className="muted">{t('add.limitHint')}</p>

              <div className="advanced-auth">
                <span className="advanced-title">{t('add.authTitle')}</span>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="download-auth-user">{t('add.username')}</label>
                    <input
                      id="download-auth-user"
                      className="input"
                      value={authUser}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => setAuthUser(event.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="download-auth-password">{t('add.password')}</label>
                    <input
                      id="download-auth-password"
                      className="input"
                      type="password"
                      value={authPassword}
                      autoComplete="new-password"
                      onChange={(event) => setAuthPassword(event.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="download-auth-key">{t('add.privateKey')}</label>
                  <div className="input-with-button">
                    <input
                      id="download-auth-key"
                      className="input"
                      value={privateKeyPath}
                      readOnly
                      dir="ltr"
                      placeholder={t('add.privateKeyPlaceholder')}
                    />
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => void pickKeyFile()}
                    >
                      <KeyRound size={14} />
                      {t('add.chooseKey')}
                    </button>
                    {privateKeyPath && (
                      <button
                        type="button"
                        className="icon-button icon-button-small"
                        onClick={() => setPrivateKeyPath('')}
                        title={t('add.clearKey')}
                        aria-label={t('add.clearKey')}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <p className="muted">{t('add.authHint')}</p>
              </div>
            </div>
          </details>

          {error && (
            <div className="form-error" role="alert">
              <TriangleAlert size={16} />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="button button-ghost" onClick={onClose}>
            {t('add.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={busyOrUnavailable}
            onClick={() => void submit()}
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : <FileUp size={16} />}
            {busy ? t('add.starting') : t('add.start')}
          </button>
        </div>
      </Modal>

      {conflicts && conflicts.length > 0 && (
        <ConfirmDialog
          title={t('add.existsTitle')}
          body={t('add.existsBody', { names: conflicts.join(', ') })}
          confirmLabel={t('add.replace')}
          danger
          onConfirm={() => void confirmReplace()}
          onCancel={() => setConflicts(null)}
        />
      )}
      {stalled && stalled.length > 0 && (
        <ConfirmDialog
          title={t('add.stalledTitle')}
          body={t('add.stalledBody', { names: stalled.join(', ') })}
          confirmLabel={t('add.restart')}
          danger
          onConfirm={() => void confirmRestart()}
          onCancel={() => setStalled(null)}
        />
      )}
      {resumable && resumable.length > 0 && (
        <ConfirmDialog
          title={t('add.partialTitle')}
          body={t('add.partialBody', { names: resumable.join(', ') })}
          confirmLabel={t('add.continue')}
          onConfirm={() => void confirmResume()}
          onCancel={() => setResumable(null)}
        />
      )}
    </>
  )
}
