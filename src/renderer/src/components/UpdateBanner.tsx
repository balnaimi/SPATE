import { useTranslation } from 'react-i18next'
import { ArrowDownToLine, CheckCircle2, FolderOpen, LoaderCircle, Sparkles, X } from 'lucide-react'
import type { UpdateDownloadState, UpdateInfo } from '../../../shared/types'
import { formatBytes } from '../lib'

interface UpdateBannerProps {
  update: UpdateInfo
  state: UpdateDownloadState | null
  onDownload: () => void
  onCancel: () => void
  onReveal: () => void
  onDismiss: () => void
}

const ACTIVE_PHASES = new Set(['checksum', 'downloading', 'verifying'])

function errorKey(code: string | undefined): string {
  switch (code) {
    case 'unavailable':
      return 'update.errors.unavailable'
    case 'not-newer':
      return 'update.errors.notNewer'
    case 'untrusted':
      return 'update.errors.untrusted'
    case 'busy':
      return 'update.errors.busy'
    case 'network':
      return 'update.errors.network'
    case 'checksum':
      return 'update.errors.checksum'
    case 'write':
      return 'update.errors.write'
    default:
      return 'update.errors.generic'
  }
}

export default function UpdateBanner({
  update,
  state,
  onDownload,
  onCancel,
  onReveal,
  onDismiss
}: UpdateBannerProps) {
  const { t } = useTranslation()
  const phase = state?.phase
  const active = Boolean(phase && ACTIVE_PHASES.has(phase))
  const downloading = phase === 'downloading'
  const verifying = phase === 'verifying'
  const done = phase === 'done'
  const error = phase === 'error'
  const cancelled = phase === 'cancelled'

  const title = done
    ? t(state?.alreadyDownloaded ? 'update.already' : 'update.ready', {
        version: update.latestVersion
      })
    : error
      ? t('update.failedTitle')
      : cancelled
        ? t('update.cancelledTitle')
        : active
          ? t('update.downloading', { version: update.latestVersion })
          : t('update.available', { version: update.latestVersion })

  const body = done
    ? t(state?.alreadyDownloaded ? 'update.alreadyBody' : 'update.readyBody')
    : error
      ? t(errorKey(state?.error))
      : cancelled
        ? t('update.cancelledBody')
        : active
          ? null
          : t('update.body')

  const percent = state?.percent ?? 0
  const received = state?.received ?? 0
  const total = state?.total ?? 0
  const hasProgress = downloading && total > 0
  const retryable = !['unavailable', 'not-newer', 'untrusted'].includes(state?.error ?? '')

  return (
    <div
      className="banner banner-update"
      role={error ? 'alert' : 'status'}
      aria-busy={active || undefined}
    >
      <span className="banner-icon" aria-hidden="true">
        {done ? (
          <CheckCircle2 size={18} />
        ) : active ? (
          <ArrowDownToLine size={18} />
        ) : (
          <Sparkles size={18} />
        )}
      </span>
      <div className="banner-copy">
        <strong>{title}</strong>
        {body && <span>{body}</span>}
        {active && (
          <div className="update-progress">
            {hasProgress ? (
              <>
                <div
                  className="update-progress-track"
                  role="progressbar"
                  aria-label={t('update.progressLabel')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  aria-valuetext={t('update.progress', {
                    percent,
                    received: formatBytes(received),
                    total: formatBytes(total)
                  })}
                >
                  <span className="update-progress-fill" style={{ width: `${percent}%` }} />
                </div>
                <span className="update-progress-text">
                  {t('update.progress', {
                    percent,
                    received: formatBytes(received),
                    total: formatBytes(total)
                  })}
                </span>
              </>
            ) : (
              <span className="update-progress-text">
                <LoaderCircle size={13} className="spin" aria-hidden="true" />
                {verifying
                  ? t('update.verifying')
                  : phase === 'checksum'
                    ? t('update.preparing')
                    : t('update.progressUnknown', { received: formatBytes(received) })}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="banner-actions">
        {active ? (
          <button type="button" className="button button-secondary" onClick={onCancel}>
            <X size={15} aria-hidden="true" />
            {t('update.cancel')}
          </button>
        ) : (
          <>
            <button type="button" className="button button-secondary" onClick={onDismiss}>
              {t('update.later')}
            </button>
            {done ? (
              <button type="button" className="button button-primary" onClick={onReveal}>
                <FolderOpen size={15} aria-hidden="true" />
                {t('update.openFolder')}
              </button>
            ) : error && !retryable ? null : (
              <button type="button" className="button button-primary" onClick={onDownload}>
                <ArrowDownToLine size={15} aria-hidden="true" />
                {error ? t('update.retry') : t('update.download')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
