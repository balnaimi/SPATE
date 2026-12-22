import { useTranslation } from 'react-i18next'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastData {
  message: string
  kind: ToastKind
  actionLabel?: string
  onAction?: () => void
}

interface ToastProps {
  toast: ToastData
  onClose: () => void
}

export default function Toast({ toast, onClose }: ToastProps) {
  const { t } = useTranslation()
  const Icon =
    toast.kind === 'error' ? TriangleAlert : toast.kind === 'success' ? CheckCircle2 : Info
  return (
    <div
      className={`toast toast-${toast.kind}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
    >
      <span className="toast-icon" aria-hidden="true">
        <Icon size={17} />
      </span>
      <span className="toast-message">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.onAction?.()
            onClose()
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        className="toast-close"
        onClick={onClose}
        aria-label={t('common.close')}
      >
        <X size={15} />
      </button>
    </div>
  )
}
