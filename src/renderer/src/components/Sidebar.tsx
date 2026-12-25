import { useTranslation } from 'react-i18next'
import { BookOpen, Download, Monitor, Moon, Settings2, Sun, Terminal, Waves } from 'lucide-react'
import type { Language, ThemePreference } from '../../../shared/types'
import type { Page } from '../types'
import { formatSpeed } from '../lib'
import Brand from './Brand'

interface SidebarProps {
  page: Page
  onNavigate: (page: Page) => void
  language: Language
  onChangeLanguage: (language: Language) => void
  theme: ThemePreference
  onCycleTheme: () => void
  engineReady: boolean
  engineMessage: string | null
  version: string
  downloadSpeed: number
  activeCount: number
  queuedCount: number
  onShowLog: () => void
}

export default function Sidebar({
  page,
  onNavigate,
  language,
  onChangeLanguage,
  theme,
  onCycleTheme,
  engineReady,
  engineMessage,
  version,
  downloadSpeed,
  activeCount,
  queuedCount,
  onShowLog
}: SidebarProps) {
  const { t } = useTranslation()
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  const engineLabel = engineReady
    ? t('sidebar.online')
    : engineMessage
      ? t('sidebar.offline')
      : t('sidebar.starting')
  const engineClass = engineReady ? 'online' : engineMessage ? 'offline' : 'starting'

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Brand />
      </div>

      <nav className="sidebar-nav" aria-label={t('nav.main')}>
        <button
          type="button"
          className={`sidebar-link${page === 'downloads' ? ' is-active' : ''}`}
          onClick={() => onNavigate('downloads')}
          aria-current={page === 'downloads' ? 'page' : undefined}
        >
          <Download size={18} strokeWidth={1.9} />
          <span>{t('nav.downloads')}</span>
          {activeCount > 0 && <span className="sidebar-count">{activeCount}</span>}
        </button>
        <button
          type="button"
          className={`sidebar-link${page === 'settings' ? ' is-active' : ''}`}
          onClick={() => onNavigate('settings')}
          aria-current={page === 'settings' ? 'page' : undefined}
        >
          <Settings2 size={18} strokeWidth={1.9} />
          <span>{t('nav.settings')}</span>
        </button>
        <button
          type="button"
          className={`sidebar-link${page === 'guide' ? ' is-active' : ''}`}
          onClick={() => onNavigate('guide')}
          aria-current={page === 'guide' ? 'page' : undefined}
          aria-keyshortcuts="F1"
        >
          <BookOpen size={18} strokeWidth={1.9} />
          <span>{t('nav.guide')}</span>
        </button>
      </nav>

      <div className="sidebar-flow">
        <div className="sidebar-flow-head">
          <Waves size={15} strokeWidth={1.9} />
          <span>{t('sidebar.flow')}</span>
        </div>
        <div className="sidebar-flow-value" dir="ltr">
          {formatSpeed(downloadSpeed)}
        </div>
        <div className="sidebar-flow-meta">
          <span>
            <i className="dot dot-online" aria-hidden="true" />
            {activeCount} {t('sidebar.active')}
          </span>
          <span>
            {queuedCount} {t('sidebar.queued')}
          </span>
        </div>
        <svg
          className="sidebar-waves"
          viewBox="0 0 200 44"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M0 32c25-18 45 12 72-2s49-20 76-4 35 8 52 3" />
          <path d="M0 40c28-16 48 9 76-3s50-16 72-3 35 9 52 4" />
        </svg>
      </div>

      <div className="sidebar-spacer" />

      <div className={`engine-card engine-${engineClass}`} title={engineMessage || undefined}>
        <span className="engine-dot" aria-hidden="true" />
        <div className="engine-copy">
          <span>{t('sidebar.engine')}</span>
          <strong>{engineLabel}</strong>
        </div>
        <button
          type="button"
          className="sidebar-icon-button"
          onClick={onShowLog}
          title={t('sidebar.log')}
          aria-label={t('sidebar.log')}
        >
          <Terminal size={16} strokeWidth={1.9} />
        </button>
      </div>

      <div className="sidebar-preferences">
        <div className="segmented" role="group" aria-label={t('language.label')}>
          <button
            type="button"
            className={language === 'en' ? 'is-active' : ''}
            onClick={() => onChangeLanguage('en')}
            title={t('language.english')}
            aria-pressed={language === 'en'}
          >
            {t('language.shortEnglish')}
          </button>
          <button
            type="button"
            className={language === 'ar' ? 'is-active' : ''}
            onClick={() => onChangeLanguage('ar')}
            title={t('language.arabic')}
            aria-pressed={language === 'ar'}
          >
            {t('language.shortArabic')}
          </button>
        </div>
        <button
          type="button"
          className="sidebar-icon-button theme-toggle"
          onClick={onCycleTheme}
          title={t('theme.switch', { theme: t(`theme.${theme}`) })}
          aria-label={t('theme.switch', { theme: t(`theme.${theme}`) })}
        >
          <ThemeIcon size={16} strokeWidth={1.9} />
        </button>
      </div>

      <div className="sidebar-version">{t('sidebar.version', { version })}</div>
    </aside>
  )
}
