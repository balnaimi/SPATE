import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import Modal from './Modal'

interface ConfirmDialogProps {
  title: string
  body: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  active?: boolean
  /** Optional less-common secondary action, e.g. "delete files too". */
  secondaryLabel?: string
  onSecondary?: () => void
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  active = true,
  secondaryLabel,
  onSecondary,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <Modal titleId={titleId} size="sm" onClose={onCancel} active={active} className="confirm-modal">
      <div className="confirm-head">
        {danger && (
          <span className="confirm-icon" aria-hidden="true">
            <TriangleAlert size={20} />
          </span>
        )}
        <div>
          <h2 id={titleId}>{title}</h2>
          <p>{body}</p>
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          {cancelLabel ?? t('common.cancel')}
        </button>
        {secondaryLabel && onSecondary && (
          <button
            type="button"
            className="button button-ghost button-danger-text"
            onClick={onSecondary}
          >
            {secondaryLabel}
          </button>
        )}
        <button
          type="button"
          className={`button ${danger ? 'button-danger' : 'button-primary'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
