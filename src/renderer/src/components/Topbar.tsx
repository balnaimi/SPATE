import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'

interface TopbarProps {
  title: string
  subtitle: string
  canAdd: boolean
  onNewDownload: () => void
}

export default function Topbar({ title, subtitle, canAdd, onNewDownload }: TopbarProps) {
  const { t } = useTranslation()
  return (
    <header className="topbar">
      <div className="topbar-copy">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <button
        type="button"
        className="button button-primary topbar-action"
        disabled={!canAdd}
        aria-keyshortcuts="Control+N Meta+N"
        onClick={onNewDownload}
      >
        <Plus size={17} strokeWidth={2.2} />
        {t('toolbar.newDownload')}
      </button>
    </header>
  )
}
