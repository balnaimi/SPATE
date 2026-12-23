import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoaderCircle, Search, TriangleAlert } from 'lucide-react'
import type { FileInfo } from '../../../shared/types'
import type { DownloadsApi, NormalizedItem } from '../downloads'
import type { ToastKind } from './Toast'
import Modal from './Modal'
import { formatBytes, getErrorMessage } from '../lib'

interface TorrentFilesDialogProps {
  item: NormalizedItem
  downloads: DownloadsApi
  disabled: boolean
  notify: (message: string, kind?: ToastKind) => void
  onClose: () => void
}

function fileIndex(file: FileInfo): number | null {
  const index = Number(file.index)
  return Number.isInteger(index) && index > 0 ? index : null
}

function isSelected(file: FileInfo): boolean {
  return file.selected === undefined || file.selected === true || file.selected === 'true'
}

function relativePath(file: FileInfo, dir: string): string {
  const raw = typeof file.path === 'string' ? file.path : ''
  if (!raw) return ''
  if (dir) {
    const prefix = dir.endsWith('/') ? dir : `${dir}/`
    if (raw.startsWith(prefix)) return raw.slice(prefix.length)
  }
  return raw
}

function sizeOf(file: FileInfo): number {
  const length = Number(file.length)
  return Number.isFinite(length) && length > 0 ? length : 0
}

export default function TorrentFilesDialog({
  item,
  downloads,
  disabled,
  notify,
  onClose
}: TorrentFilesDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const [files, setFiles] = useState<FileInfo[] | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const downloadsRef = useRef(downloads)
  downloadsRef.current = downloads

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    downloadsRef.current
      .getFiles(item.gid)
      .then((result) => {
        if (!alive) return
        const ordered = [...result].sort((a, b) => (fileIndex(a) ?? 0) - (fileIndex(b) ?? 0))
        setFiles(ordered)
        setSelected(
          new Set(
            ordered
              .filter((file) => isSelected(file))
              .map(fileIndex)
              .filter((index): index is number => index !== null)
          )
        )
      })
      .catch((loadError) => {
        if (!alive) return
        setError(getErrorMessage(loadError))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [item.gid])

  const totalSize = useMemo(
    () => (files ?? []).reduce((sum, file) => sum + sizeOf(file), 0),
    [files]
  )
  const selectedSize = useMemo(
    () =>
      (files ?? []).reduce(
        (sum, file) => (selected.has(fileIndex(file) ?? -1) ? sum + sizeOf(file) : sum),
        0
      ),
    [files, selected]
  )
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return files ?? []
    return (files ?? []).filter((file) =>
      relativePath(file, item.dir).toLowerCase().includes(needle)
    )
  }, [files, item.dir, query])
  const indexed = useMemo(() => (files ?? []).filter((file) => fileIndex(file) !== null), [files])
  const savedSelected = useMemo(
    () =>
      new Set(
        indexed
          .filter((file) => isSelected(file))
          .map(fileIndex)
          .filter((index): index is number => index !== null)
      ),
    [indexed]
  )
  const changed =
    savedSelected.size !== selected.size ||
    Array.from(savedSelected).some((index) => !selected.has(index))
  const allSelected =
    indexed.length > 0 &&
    indexed.every((file) => {
      const index = fileIndex(file)
      return index === null || selected.has(index)
    })

  const toggle = (index: number, checked: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(index)
      else next.delete(index)
      return next
    })
  }

  const selectAll = (checked: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous)
      for (const file of indexed) {
        const index = fileIndex(file)
        if (index === null) continue
        if (checked) next.add(index)
        else next.delete(index)
      }
      return next
    })
  }

  const apply = async (): Promise<void> => {
    if (!selected.size) return
    setSaving(true)
    setError('')
    const result = await downloads.selectFiles(item.gid, Array.from(selected))
    setSaving(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    notify(t('torrentFiles.applied'), 'success')
    onClose()
  }

  return (
    <Modal titleId={titleId} size="xl" onClose={onClose} className="torrent-files-modal">
      <div className="torrent-files-head">
        <div>
          <h2 id={titleId}>{t('torrentFiles.title')}</h2>
          <p>{item.name}</p>
        </div>
      </div>

      {loading ? (
        <div className="torrent-files-placeholder">
          <LoaderCircle size={20} className="spin" />
        </div>
      ) : error && !files ? (
        <div className="torrent-files-placeholder torrent-files-error" role="alert">
          <TriangleAlert size={18} />
          <span>{error}</span>
        </div>
      ) : files && files.length > 0 ? (
        <>
          <div className="torrent-files-toolbar">
            <label className="search-field torrent-files-search">
              <Search size={16} strokeWidth={2} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('torrentFiles.search')}
                aria-label={t('torrentFiles.search')}
                data-autofocus
              />
            </label>
            <div className="torrent-files-bulk">
              <button
                type="button"
                className="button button-ghost button-small"
                disabled={saving || indexed.length === 0 || allSelected}
                onClick={() => selectAll(true)}
              >
                {t('torrentFiles.selectAll')}
              </button>
              <button
                type="button"
                className="button button-ghost button-small"
                disabled={saving || indexed.length === 0 || selected.size === 0}
                onClick={() => selectAll(false)}
              >
                {t('torrentFiles.selectNone')}
              </button>
            </div>
          </div>
          <p className="torrent-files-count">
            {t('torrentFiles.selectedCount', { selected: selected.size, total: indexed.length })}
            {' · '}
            {t('torrentFiles.sizeCount', {
              selected: formatBytes(selectedSize),
              total: formatBytes(totalSize)
            })}
          </p>
          {visible.length > 0 ? (
            <div className="torrent-files-list">
              {visible.map((file) => {
                const index = fileIndex(file)
                const name = relativePath(file, item.dir)
                const checked = index !== null && selected.has(index)
                return (
                  <label className="torrent-file-row" key={`${index ?? 'x'}-${name}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={saving || index === null}
                      onChange={(event) => index !== null && toggle(index, event.target.checked)}
                      aria-label={name}
                    />
                    <span className="torrent-file-name" dir="auto" title={name}>
                      {name}
                    </span>
                    <span className="torrent-file-size">{formatBytes(sizeOf(file))}</span>
                  </label>
                )
              })}
            </div>
          ) : (
            <div className="torrent-files-placeholder">{t('torrentFiles.noMatches')}</div>
          )}
        </>
      ) : (
        <div className="torrent-files-placeholder">{t('torrentFiles.empty')}</div>
      )}

      {error && files && (
        <div className="form-error" role="alert">
          <TriangleAlert size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="torrent-files-hint">{t('torrentFiles.hint')}</div>
      <div className="modal-foot">
        <button type="button" className="button button-ghost" onClick={onClose}>
          {t('common.cancel')}
        </button>
        {files && files.length > 0 && (
          <button
            type="button"
            className="button button-primary"
            disabled={disabled || saving || loading || selected.size === 0 || !changed}
            onClick={() => void apply()}
          >
            {saving ? <LoaderCircle size={16} className="spin" /> : t('torrentFiles.apply')}
          </button>
        )}
      </div>
    </Modal>
  )
}
