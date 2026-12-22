import { useTranslation } from 'react-i18next'
import { RefreshCw, TriangleAlert } from 'lucide-react'

interface EngineBannerProps {
  message: string | null
  restarting: boolean
  onRetry: () => void
}

export default function EngineBanner({ message, restarting, onRetry }: EngineBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="banner banner-danger" role="alert">
      <span className="banner-icon" aria-hidden="true">
        <TriangleAlert size={18} />
      </span>
      <div className="banner-copy">
        <strong>{t('engine.downTitle')}</strong>
        <span>{t('engine.downBody')}</span>
        {message && <code className="banner-detail">{message}</code>}
      </div>
      <button
        type="button"
        className="button button-secondary"
        disabled={restarting}
        onClick={onRetry}
      >
        <RefreshCw size={15} className={restarting ? 'spin' : undefined} />
        {restarting ? t('engine.retrying') : t('engine.retry')}
      </button>
    </div>
  )
}
