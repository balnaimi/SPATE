import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  Inbox,
  Pause,
  Play,
  Search,
  SearchX,
  Trash2,
  TriangleAlert,
  X
} from 'lucide-react'
import type { DownloadsApi, NormalizedItem, ActionResult } from '../downloads'
import type { ToastKind } from './Toast'
import FlowSummary from './FlowSummary'
import DownloadRow from './DownloadRow'
import ConfirmDialog from './ConfirmDialog'
import { BrandMark } from './Brand'

type Tab = 'all' | 'active' | 'queue' | 'completed' | 'failed'

interface DownloadsPageProps {
  downloads: DownloadsApi
  engineReady: boolean
  onOpenAdd: () => void
  onOpenGuide: () => void
  notify: (message: string, kind?: ToastKind) => void
}

function failText(code: string, t: (key: string) => string): string {
  if (code === 'no-uri') return t('errors.noUri')
  if (code === 'not-found') return t('errors.notFound')
  if (code === 'open-failed') return t('errors.openFailed')
  if (code === 'delete-failed') return t('errors.deleteFailed')
  return code
}

export default function DownloadsPage({
  downloads,
  engineReady,
  onOpenAdd,
  onOpenGuide,
  notify
}: DownloadsPageProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  const pausedCount = downloads.waiting.filter((item) => item.status === 'paused').length

  const tabItems = useMemo(() => {
    const grouped: Record<Tab, NormalizedItem[]> = {
      all: [...downloads.active, ...downloads.waiting, ...downloads.completed, ...downloads.failed],
      active: downloads.active,
      queue: downloads.waiting,
      completed: downloads.completed,
      failed: downloads.failed
    }
    const normalizedQuery = query.trim().toLowerCase()
    const filter = (items: NormalizedItem[]): NormalizedItem[] => {
      if (!normalizedQuery) return items
      return items.filter((item) => {
        const haystack = `${item.name} ${item.host ?? ''}`.toLowerCase()
        return haystack.includes(normalizedQuery)
      })
    }
    return {
      all: filter(grouped.all),
      active: filter(grouped.active),
      queue: filter(grouped.queue),
      completed: filter(grouped.completed),
      failed: filter(grouped.failed)
    }
  }, [downloads.active, downloads.waiting, downloads.completed, downloads.failed, query])

  const counts: Record<Tab, number> = {
    all:
      downloads.active.length +
      downloads.waiting.length +
      downloads.completed.length +
      downloads.failed.length,
    active: downloads.active.length,
    queue: downloads.waiting.length,
    completed: downloads.completed.length,
    failed: downloads.failed.length
  }
  const items = tabItems[tab]
  const hasQuery = query.trim().length > 0
  const finishedCount = counts.completed + counts.failed

  const tabs: Tab[] = ['all', 'active', 'queue', 'completed', 'failed']

  const run = async (action: Promise<ActionResult>, label: string): Promise<void> => {
    const result = await action
    if (!result.ok) notify(`${label}: ${failText(result.error, t)}`, 'error')
  }

  const onChangeTab = (next: Tab): void => {
    setTab(next)
  }

  let emptyTitle: string
  let emptyBody: string
  let showEmptyCta = false

  if (!engineReady && counts.all === 0) {
    emptyTitle = t('engine.emptyWhileDown')
    emptyBody = ''
  } else if (hasQuery && items.length === 0) {
    emptyTitle = t('downloads.noMatchesTitle')
    emptyBody = t('downloads.noMatchesBody')
  } else if (tab === 'all') {
    emptyTitle = t('downloads.emptyTitle')
    emptyBody = t('downloads.emptyBody')
    showEmptyCta = true
  } else if (tab === 'active') {
    emptyTitle = t('downloads.activeEmptyTitle')
    emptyBody = t('downloads.activeEmptyBody')
  } else if (tab === 'queue') {
    emptyTitle = t('downloads.queueEmptyTitle')
    emptyBody = t('downloads.queueEmptyBody')
  } else if (tab === 'completed') {
    emptyTitle = t('downloads.completedEmptyTitle')
    emptyBody = t('downloads.completedEmptyBody')
  } else {
    emptyTitle = t('downloads.failedEmptyTitle')
    emptyBody = t('downloads.failedEmptyBody')
  }

  const emptyIcon =
    !engineReady && counts.all === 0 ? (
      <TriangleAlert size={30} strokeWidth={1.6} />
    ) : hasQuery && items.length === 0 ? (
      <SearchX size={30} strokeWidth={1.6} />
    ) : tab === 'all' && counts.all === 0 ? (
      <BrandMark size={64} />
    ) : (
      <Inbox size={30} strokeWidth={1.6} />
    )

  return (
    <div className="page-stack">
      <FlowSummary
        downloadSpeed={downloads.globalStat.downloadSpeed}
        uploadSpeed={downloads.globalStat.uploadSpeed}
        activeCount={downloads.active.length}
        queuedCount={downloads.waiting.length}
        completedCount={downloads.completed.length}
      />

      {downloads.error && (
        <div className="banner banner-danger" role="alert">
          <span className="banner-icon" aria-hidden="true">
            <TriangleAlert size={18} />
          </span>
          <div className="banner-copy">
            <strong>{t('engine.listError')}</strong>
            <span>{downloads.error}</span>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void downloads.refresh()}
          >
            {t('toolbar.refresh')}
          </button>
        </div>
      )}

      <div className="list-toolbar">
        <div className="tab-list" role="tablist" aria-label={t('nav.downloads')}>
          {tabs.map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={tab === entry}
              className={`tab-button${tab === entry ? ' is-active' : ''}`}
              onClick={() => onChangeTab(entry)}
            >
              {t(`tabs.${entry}`)}
              <span className="tab-count">{counts[entry]}</span>
            </button>
          ))}
        </div>

        <div className="list-tools">
          <label className="search-field">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('search.placeholder')}
              aria-label={t('search.placeholder')}
              aria-keyshortcuts="Control+F Meta+F"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery('')}
                title={t('search.clear')}
                aria-label={t('search.clear')}
              >
                <X size={14} />
              </button>
            )}
          </label>

          <div className="toolbar-buttons">
            <button
              type="button"
              className="icon-button"
              disabled={!engineReady || downloads.active.length === 0}
              onClick={() => void run(downloads.pauseAll(), t('toolbar.pauseAll'))}
              title={t('toolbar.pauseAll')}
              aria-label={t('toolbar.pauseAll')}
            >
              <Pause size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              disabled={!engineReady || pausedCount === 0}
              onClick={() => void run(downloads.resumeAll(), t('toolbar.resumeAll'))}
              title={t('toolbar.resumeAll')}
              aria-label={t('toolbar.resumeAll')}
            >
              <Play size={16} />
            </button>
            <button
              type="button"
              className="icon-button icon-button-remove"
              disabled={!engineReady || finishedCount === 0}
              onClick={() => setConfirmClear(true)}
              title={t('toolbar.clearFinished')}
              aria-label={t('toolbar.clearFinished')}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>

      {items.length > 0 ? (
        <div className="download-list">
          {items.map((item) => (
            <DownloadRow
              key={item.gid}
              item={item}
              downloads={downloads}
              disabled={!engineReady}
              notify={notify}
              showQueueActions={tab === 'queue'}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-mark" aria-hidden="true">
            {emptyIcon}
          </div>
          <h2>{emptyTitle}</h2>
          {emptyBody && <p>{emptyBody}</p>}
          {showEmptyCta && engineReady && (
            <div className="empty-actions">
              <button type="button" className="button button-primary" onClick={onOpenAdd}>
                {t('toolbar.addFirst')}
              </button>
              <button type="button" className="button button-secondary" onClick={onOpenGuide}>
                <BookOpen size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('guide.open')}
              </button>
            </div>
          )}
        </div>
      )}

      {confirmClear && (
        <ConfirmDialog
          title={t('toolbar.clearFinished')}
          body={t('toolbar.clearFinishedConfirm')}
          confirmLabel={t('actions.clear')}
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false)
            void run(downloads.clearFinished(), t('toolbar.clearFinished'))
          }}
        />
      )}
    </div>
  )
}
