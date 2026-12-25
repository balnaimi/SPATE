import { useTranslation } from 'react-i18next'
import { Plus, Settings2 } from 'lucide-react'
import { GUIDE_SECTIONS, GUIDE_SHORTCUTS } from '../guide'

interface GuidePageProps {
  engineReady: boolean
  onOpenAdd: () => void
  onOpenSettings: () => void
}

function jumpTo(id: string): void {
  document.getElementById(`guide-${id}`)?.scrollIntoView({ block: 'start' })
}

export default function GuidePage({ engineReady, onOpenAdd, onOpenSettings }: GuidePageProps) {
  const { t } = useTranslation()

  return (
    <div className="guide-page page-stack">
      <section className="guide-hero">
        <div className="guide-hero-copy">
          <p className="guide-eyebrow">{t('guide.hero.eyebrow')}</p>
          <h2>{t('guide.hero.title')}</h2>
          <p>{t('guide.hero.body')}</p>
        </div>
        <div className="guide-hero-actions">
          <button
            type="button"
            className="button button-primary"
            disabled={!engineReady}
            onClick={onOpenAdd}
          >
            <Plus size={16} strokeWidth={2.1} aria-hidden="true" />
            {t('guide.hero.add')}
          </button>
          <button type="button" className="button button-secondary" onClick={onOpenSettings}>
            <Settings2 size={16} strokeWidth={1.9} aria-hidden="true" />
            {t('guide.hero.settings')}
          </button>
        </div>
      </section>

      <div className="guide-layout">
        <nav className="guide-toc" aria-label={t('guide.contents')}>
          <span className="guide-toc-title">{t('guide.contents')}</span>
          <div className="guide-toc-list">
            {GUIDE_SECTIONS.map((section) => {
              const Icon = section.icon
              return (
                <button
                  key={section.id}
                  type="button"
                  className="guide-toc-button"
                  onClick={() => jumpTo(section.id)}
                >
                  <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>{t(section.titleKey)}</span>
                </button>
              )
            })}
          </div>
        </nav>

        <div className="guide-sections">
          {GUIDE_SECTIONS.map((section) => {
            const Icon = section.icon
            const headingId = `guide-${section.id}-title`
            return (
              <section
                key={section.id}
                id={`guide-${section.id}`}
                className="guide-section"
                aria-labelledby={headingId}
              >
                <div className="guide-section-head">
                  <span className="guide-section-icon" aria-hidden="true">
                    <Icon size={17} strokeWidth={1.9} />
                  </span>
                  <h2 id={headingId}>{t(section.titleKey)}</h2>
                </div>
                <p className="guide-lead">{t(section.leadKey)}</p>

                {section.stepKeys && (
                  <ol className="guide-steps">
                    {section.stepKeys.map((key) => (
                      <li key={key}>{t(key)}</li>
                    ))}
                  </ol>
                )}

                {section.bulletKeys && (
                  <ul className="guide-bullets">
                    {section.bulletKeys.map((key) => (
                      <li key={key}>{t(key)}</li>
                    ))}
                  </ul>
                )}

                {section.tipKey && <p className="guide-tip">{t(section.tipKey)}</p>}

                {section.shortcutList && (
                  <div className="guide-shortcuts">
                    {GUIDE_SHORTCUTS.map((shortcut) => (
                      <div className="guide-shortcut-row" key={shortcut.labelKey}>
                        <span>{t(shortcut.labelKey)}</span>
                        <span className="shortcut-keys" dir="ltr">
                          {shortcut.keys.map((key, index) => (
                            <span
                              className="guide-shortcut-key"
                              key={`${shortcut.labelKey}-${key}`}
                            >
                              {index > 0 && <span aria-hidden="true">+</span>}
                              <kbd>{key}</kbd>
                            </span>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}
