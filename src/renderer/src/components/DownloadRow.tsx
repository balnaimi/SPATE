import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  File,
  FileText,
  Film,
  FolderOpen,
  Image,
  ListChecks,
  Magnet,
  Music2,
  Package2,
  Pause,
  Play,
  RotateCcw,
  TriangleAlert,
  X
} from 'lucide-react'
import type { NormalizedItem, DownloadsApi, ActionResult } from '../downloads'
import type { ToastKind } from './Toast'
import ConfirmDialog from './ConfirmDialog'
import TorrentFilesDialog from './TorrentFilesDialog'
import { aria2ErrorKey } from '../errors'
import { fileKind, formatBytes, formatEta, formatSpeed, percent, type FileKind } from '../lib'

interface DownloadRowProps {
  item: NormalizedItem
  downloads: DownloadsApi
  disabled: boolean
  notify: (message: string, kind?: ToastKind) => void
  /** Show up/down ordering controls in the queue view. */
  showQueueActions?: boolean
}

const FILE_ICONS: Record<FileKind, typeof File> = {
  video: Film,
  audio: Music2,
  archive: Archive,
  software: Package2,
  document: FileText,
  image: Image,
  file: File
}

function statusLabelKey(status: string): string {
  switch (status) {
    case 'active':
      return 'status.active'
    case 'waiting':
      return 'status.waiting'
    case 'paused':
      return 'status.paused'
    case 'complete':
      return 'status.complete'
    case 'error':
      return 'status.error'
    case 'removed':
      return 'status.removed'
    default:
      return 'status.waiting'
  }
}

function statusTone(status: string): string {
  switch (status) {
    case 'active':
      return 'active'
    case 'waiting':
    case 'paused':
      return 'queued'
    case 'complete':
      return 'complete'
    case 'error':
      return 'error'
    default:
      return 'muted'
  }
}

export default function DownloadRow({
  item,
  downloads,
  disabled,
  notify,
  showQueueActions = false
}: DownloadRowProps) {
  const { t } = useTranslation()
  const [fixing, setFixing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [showFiles, setShowFiles] = useState(false)
  const status = item.status
  const isActive = status === 'active'
  const canPause = status === 'active' || status === 'waiting'
  const canResume = status === 'paused'
  const queueIndex = downloads.waiting.findIndex((entry) => entry.gid === item.gid)
  const canReorder =
    showQueueActions && queueIndex >= 0 && (status === 'waiting' || status === 'paused')
  const canMoveUp = canReorder && queueIndex > 0
  const canMoveDown = canReorder && queueIndex < downloads.waiting.length - 1
  const isTorrent = item.isTorrent || item.isMagnet
  const canSelectFiles = isTorrent && !item.isMetadata && item.files.length > 0
  const kind = isTorrent ? 'file' : fileKind(item.name)
  const Icon = isTorrent ? Magnet : FILE_ICONS[kind]
  const total = item.totalLength
  const percentValue = Math.round(item.progress * 100)
  const indeterminate = total <= 0 && isActive
  const eta = formatEta(total, item.completedLength, item.downloadSpeed)
  const displayName = item.isMetadata ? t('downloads.metadataName') : item.name
  const displayStatus = item.isSeeding ? t('status.seeding') : t(statusLabelKey(status))
  const friendlyError = t(aria2ErrorKey(item.errorCode))
  const rawError = item.errorMessage.trim()
  const showRawError = Boolean(rawError) && rawError.toLowerCase() !== friendlyError.toLowerCase()

  const failText = (code: string): string => {
    if (code === 'no-uri') return t('errors.noUri')
    if (code === 'not-found') return t('errors.notFound')
    if (code === 'open-failed') return t('errors.openFailed')
    if (code === 'delete-failed') return t('errors.deleteFailed')
    return code
  }

  const run = async (action: Promise<ActionResult>, name: string): Promise<void> => {
    const result = await action
    if (!result.ok) notify(`${name}: ${failText(result.error)}`, 'error')
  }

  const removableFiles = item.files
    .map((file) => file.path)
    .filter((filePath): filePath is string => typeof filePath === 'string' && filePath.length > 0)
  const hasPartialData =
    !item.isMetadata &&
    (item.completedLength > 0 || removableFiles.length > 0) &&
    (status === 'active' || status === 'waiting' || status === 'paused')

  const removeFilesFromDisk = async (): Promise<void> => {
    if (!item.dir || removableFiles.length === 0) {
      notify(t('errors.deleteFailed'), 'error')
      return
    }
    const prefix = item.dir.endsWith('/') ? item.dir : `${item.dir}/`
    let failed = false
    for (const filePath of removableFiles) {
      if (!filePath.startsWith(prefix)) {
        failed = true
        continue
      }
      const relative = filePath.slice(prefix.length)
      if (!relative) {
        failed = true
        continue
      }
      const result = await window.api.download.remove(item.dir, relative)
      if (!result.ok) failed = true
    }
    if (failed) notify(t('errors.deleteFailed'), 'error')
    else notify(t('toast.filesDeleted'), 'success')
  }

  const removeDownload = async (deleteFiles: boolean): Promise<void> => {
    setConfirmRemove(false)
    const result = await downloads.remove(item.gid)
    if (!result.ok) {
      notify(`${t('actions.remove')}: ${failText(result.error)}`, 'error')
      return
    }
    if (deleteFiles) await removeFilesFromDisk()
  }

  const requestRemove = (): void => {
    if (hasPartialData) setConfirmRemove(true)
    else void run(downloads.remove(item.gid), t('actions.remove'))
  }

  const copyDetails = async (): Promise<void> => {
    const details = [
      'SPATE download diagnostics',
      `gid: ${item.gid}`,
      `name: ${displayName}`,
      `status: ${item.status}`,
      `errorCode: ${item.errorCode || ''}`,
      `errorMessage: ${item.errorMessage || ''}`,
      `dir: ${item.dir}`,
      `file: ${item.files[0]?.path ?? ''}`,
      `totalLength: ${item.totalLength}`,
      `completedLength: ${item.completedLength}`
    ].join('\n')
    try {
      await window.api.clipboard.write(details)
      notify(t('actions.detailsCopied'), 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'), 'error')
    }
  }

  const fixExistingFile = async (): Promise<void> => {
    setFixing(true)
    try {
      const result = await downloads.replaceAndRetry(item.gid)
      if (result.ok) notify(t('actions.replacedRetrying'), 'success')
      else if (result.error === 'deleted-readd') notify(t('actions.deletedReadd'))
      else notify(`${t('actions.replaceAndRetry')}: ${failText(result.error)}`, 'error')
    } finally {
      setFixing(false)
    }
  }

  return (
    <article className={`download-row row-${statusTone(status)}`}>
      <div className={`download-glyph kind-${kind}${isTorrent ? ' kind-torrent' : ''}`}>
        <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
      </div>

      <div className="download-main">
        <div className="download-title-row">
          <h3 className="download-name" dir="auto" title={item.name}>
            {displayName}
          </h3>
          <span className={`status-pill status-${statusTone(status)}`}>
            <i className="status-dot" aria-hidden="true" />
            {displayStatus}
          </span>
        </div>

        <div className="download-meta">
          {isTorrent && <span className="meta-chip">{t('status.torrent')}</span>}
          {!isTorrent && item.host && (
            <span className="meta-host">{t('card.from', { host: item.host })}</span>
          )}
          {total > 0 && (
            <span className="meta-size">
              <bdi>{formatBytes(item.completedLength)}</bdi> {t('card.of')}{' '}
              <bdi>{formatBytes(total)}</bdi>
            </span>
          )}
          {isActive && (
            <>
              {item.isSeeding ? (
                <span className="meta-speed meta-upload" dir="ltr">
                  <ArrowUp size={13} strokeWidth={2} aria-hidden="true" />
                  {formatSpeed(item.uploadSpeed)}
                </span>
              ) : (
                <span className="meta-speed" dir="ltr">
                  <ArrowDown size={13} strokeWidth={2} aria-hidden="true" />
                  {formatSpeed(item.downloadSpeed)}
                </span>
              )}
              {!item.isSeeding && item.uploadSpeed > 0 && (
                <span className="meta-speed meta-upload" dir="ltr">
                  <ArrowUp size={13} strokeWidth={2} aria-hidden="true" />
                  {formatSpeed(item.uploadSpeed)}
                </span>
              )}
              {!item.isSeeding && eta !== '—' && (
                <span>
                  {t('card.eta')} <bdi>{eta}</bdi>
                </span>
              )}
            </>
          )}
          {!isActive && item.connections > 0 && status !== 'complete' && (
            <span>{t('card.connections', { count: item.connections })}</span>
          )}
          {isTorrent && item.numSeeders > 0 && (
            <span>{t('card.seeders', { count: item.numSeeders })}</span>
          )}
        </div>

        <div className="download-progress-line">
          <div
            className={`progress-track${indeterminate ? ' is-indeterminate' : ''} progress-${statusTone(status)}`}
            role={total > 0 ? 'progressbar' : undefined}
            aria-valuemin={total > 0 ? 0 : undefined}
            aria-valuemax={total > 0 ? 100 : undefined}
            aria-valuenow={total > 0 ? percentValue : undefined}
            aria-label={total > 0 ? displayStatus : undefined}
            aria-hidden={total > 0 ? undefined : true}
          >
            <span
              className="progress-fill"
              style={total > 0 ? { width: `${percentValue}%` } : undefined}
            />
          </div>
          <span className="progress-value" dir="ltr">
            {total > 0 ? `${percent(item.progress)}%` : '—'}
          </span>
        </div>

        {status === 'error' && (
          <div className="download-error">
            <div className="download-error-copy">
              <TriangleAlert size={14} strokeWidth={2} aria-hidden="true" />
              <span>{friendlyError}</span>
              {item.errorCode > 0 && (
                <span className="error-code">{t('card.errorCode', { code: item.errorCode })}</span>
              )}
              {showRawError && (
                <span className="error-message" dir="ltr">
                  {rawError}
                </span>
              )}
            </div>
            <div className="download-error-actions">
              {item.errorCode === 13 && (
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={disabled || fixing}
                  onClick={() => void fixExistingFile()}
                >
                  <RotateCcw size={13} className={fixing ? 'spin' : undefined} />
                  {t('actions.replaceAndRetry')}
                </button>
              )}
              <button
                type="button"
                className="icon-button icon-button-small"
                onClick={() => void copyDetails()}
                title={t('actions.copyDetails')}
                aria-label={t('actions.copyDetails')}
              >
                <Copy size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="download-actions">
        {canSelectFiles && (
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            onClick={() => setShowFiles(true)}
            title={t('actions.selectFiles')}
            aria-label={t('actions.selectFiles')}
          >
            <ListChecks size={16} />
          </button>
        )}
        {canReorder && (
          <>
            <button
              type="button"
              className="icon-button"
              disabled={disabled || !canMoveUp}
              onClick={() => void run(downloads.move(item.gid, -1), t('actions.moveUp'))}
              title={t('actions.moveUp')}
              aria-label={t('actions.moveUp')}
            >
              <ArrowUp size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={disabled || !canMoveDown}
              onClick={() => void run(downloads.move(item.gid, 1), t('actions.moveDown'))}
              title={t('actions.moveDown')}
              aria-label={t('actions.moveDown')}
            >
              <ArrowDown size={16} />
            </button>
          </>
        )}
        {canPause && (
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            onClick={() => void run(downloads.pause(item.gid), t('actions.pause'))}
            title={t('actions.pause')}
            aria-label={t('actions.pause')}
          >
            <Pause size={16} />
          </button>
        )}
        {canResume && (
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            onClick={() => void run(downloads.resume(item.gid), t('actions.resume'))}
            title={t('actions.resume')}
            aria-label={t('actions.resume')}
          >
            <Play size={16} />
          </button>
        )}
        {status === 'complete' && (
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            onClick={() => void run(downloads.reveal(item.gid), t('actions.showInFolder'))}
            title={t('actions.showInFolder')}
            aria-label={t('actions.showInFolder')}
          >
            <FolderOpen size={16} />
          </button>
        )}
        {status === 'error' && (
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            onClick={() => void run(downloads.retry(item.gid), t('actions.retry'))}
            title={t('actions.retry')}
            aria-label={t('actions.retry')}
          >
            <RotateCcw size={16} />
          </button>
        )}
        <button
          type="button"
          className="icon-button icon-button-remove"
          disabled={disabled}
          onClick={requestRemove}
          title={t('actions.remove')}
          aria-label={t('actions.remove')}
        >
          <X size={16} />
        </button>
      </div>
      {confirmRemove && (
        <ConfirmDialog
          title={t('removePartial.title')}
          body={t('removePartial.body')}
          confirmLabel={t('removePartial.keep')}
          secondaryLabel={t('removePartial.delete')}
          onCancel={() => setConfirmRemove(false)}
          onSecondary={() => void removeDownload(true)}
          onConfirm={() => void removeDownload(false)}
        />
      )}
      {showFiles && (
        <TorrentFilesDialog
          item={item}
          downloads={downloads}
          disabled={disabled}
          notify={notify}
          onClose={() => setShowFiles(false)}
        />
      )}
    </article>
  )
}
