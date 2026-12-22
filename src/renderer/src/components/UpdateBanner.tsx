import { useTranslation } from 'react-i18next'
import { ArrowDownToLine, Sparkles } from 'lucide-react'
import type { UpdateInfo } from '../../../shared/types'

interface UpdateBannerProps {
  update: UpdateInfo
  onDownload: () => void
  onDismiss: () => void
}

export default function UpdateBanner({ update, onDownload, onDismiss }: UpdateBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="banner banner-update" role="status">
      <span className="banner-icon" aria-hidden="true">
        <Sparkles size={18} />
      </span>
      <div className="banner-copy">
        <strong>{t('update.available', { version: update.latestVersion })}</strong>
        <span>{t('update.body')}</span>
      </div>
      <div className="banner-actions">
        <button type="button" className="button button-secondary" onClick={onDismiss}>
          {t('update.later')}
        </button>
        <button type="button" className="button button-primary" onClick={onDownload}>
          <ArrowDownToLine size={15} />
          {t('update.download')}
        </button>
      </div>
    </div>
  )
}
