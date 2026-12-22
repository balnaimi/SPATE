import { useCallback, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardCopy, Copy, FolderOpen, LoaderCircle, RefreshCw, Trash2, X } from 'lucide-react'
import type { ToastKind } from './Toast'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import { formatBytes, getErrorMessage } from '../lib'

interface LogDialogProps {
  onClose: () => void
  notify: (message: string, kind?: ToastKind) => void
}

interface LogPayload {
  path: string | null
  size: number
  limit: number
  text: string
}

export default function LogDialog({ onClose, notify }: LogDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const [log, setLog] = useState<LogPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [hasSelection, setHasSelection] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const result = (await window.api.log.tail(1000)) as LogPayload
      setLog(result)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setHasSelection(false)
  }, [log?.text])

  const copyAll = async (): Promise<void> => {
    if (!log?.text) return
    try {
      await window.api.clipboard.write(log.text)
      notify(t('log.copied'), 'success')
    } catch (copyError) {
      notify(getErrorMessage(copyError), 'error')
    }
  }

  const copySelection = async (): Promise<void> => {
    const selected = window.getSelection()?.toString() ?? ''
    if (!selected.trim()) return
    try {
      await window.api.clipboard.write(selected)
      notify(t('log.copiedSelection'), 'success')
    } catch (copyError) {
      notify(getErrorMessage(copyError), 'error')
    }
  }

  const clearLog = async (): Promise<void> => {
    setConfirmClear(false)
    try {
      await window.api.log.clear()
      notify(t('log.cleared'), 'success')
      await load()
    } catch (clearError) {
      notify(getErrorMessage(clearError), 'error')
    }
  }

  const reveal = async (): Promise<void> => {
    try {
      const shown = await window.api.log.reveal()
      if (!shown) notify(t('log.unavailable'), 'error')
    } catch (revealError) {
      notify(getErrorMessage(revealError), 'error')
    }
  }

  const refreshSelection = (): void => {
    setHasSelection(Boolean(window.getSelection()?.toString().trim()))
  }

  const hasText = Boolean(log?.text)

  return (
    <>
      <Modal titleId={titleId} size="xl" onClose={onClose} active={!confirmClear}>
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{t('log.title')}</h2>
            <p>{t('log.subtitle')}</p>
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

        <div className="modal-body log-body">
          <div className="log-meta">
            <code className="log-path" dir="ltr" title={log?.path ?? undefined}>
              {log?.path ?? t('log.unavailable')}
            </code>
            {log && (
              <span className="log-size">
                {t('log.size', {
                  size: formatBytes(log.size),
                  limit: formatBytes(log.limit)
                })}
              </span>
            )}
          </div>
          {error && (
            <div className="form-error" role="alert">
              <span>{error}</span>
            </div>
          )}
          {loading && !log ? (
            <div className="log-placeholder">
              <LoaderCircle size={20} className="spin" />
            </div>
          ) : hasText ? (
            <pre
              className="log-view"
              dir="ltr"
              tabIndex={0}
              onMouseUp={refreshSelection}
              onKeyUp={refreshSelection}
            >
              {log?.text}
            </pre>
          ) : (
            <div className="log-placeholder">{t('log.empty')}</div>
          )}
          <p className="field-hint">{t('log.hint')}</p>
        </div>

        <div className="modal-foot modal-foot-spread">
          <div className="foot-group">
            <button type="button" className="button button-ghost" onClick={() => void load()}>
              <RefreshCw size={15} className={loading ? 'spin' : undefined} />
              {t('log.refresh')}
            </button>
            <button
              type="button"
              className="button button-ghost"
              disabled={!log?.path}
              onClick={() => void reveal()}
            >
              <FolderOpen size={15} />
              {t('log.reveal')}
            </button>
            <button
              type="button"
              className="button button-ghost button-danger-text"
              disabled={!hasText}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={15} />
              {t('log.clear')}
            </button>
          </div>
          <div className="foot-group">
            <button
              type="button"
              className="button button-secondary"
              disabled={!hasSelection}
              onClick={() => void copySelection()}
            >
              <Copy size={15} />
              {t('log.copySelection')}
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={!hasText}
              onClick={() => void copyAll()}
            >
              <ClipboardCopy size={15} />
              {t('log.copy')}
            </button>
          </div>
        </div>
      </Modal>

      {confirmClear && (
        <ConfirmDialog
          title={t('log.clearConfirmTitle')}
          body={t('log.clearConfirmBody')}
          confirmLabel={t('log.clear')}
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => void clearLog()}
        />
      )}
    </>
  )
}
