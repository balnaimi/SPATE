import { useId } from 'react'

interface ToggleRowProps {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

export function ToggleRow({ label, hint, checked, disabled, onChange }: ToggleRowProps) {
  const id = useId()
  return (
    <div className="setting-row">
      <div className="setting-copy">
        <label htmlFor={id} className="setting-label">
          {label}
        </label>
        {hint && <span className="setting-hint">{hint}</span>}
      </div>
      <input
        id={id}
        type="checkbox"
        className="switch-input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id} className="switch" aria-hidden="true">
        <span className="switch-thumb" />
      </label>
    </div>
  )
}

interface InlineSwitchProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function InlineSwitch({ label, checked, onChange }: InlineSwitchProps) {
  const id = useId()
  return (
    <span className="inline-switch">
      <input
        id={id}
        type="checkbox"
        className="switch-input"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id} className="switch switch-small" aria-hidden="true">
        <span className="switch-thumb" />
      </label>
      <label htmlFor={id} className="inline-switch-label">
        {label}
      </label>
    </span>
  )
}

interface NumberFieldProps {
  id: string
  label: string
  hint?: string
  value: number
  min?: number
  max?: number
  step?: number
  inputMode?: 'numeric' | 'decimal'
  suffix?: string
  onChange: (value: number) => void
}

export function NumberField({
  id,
  label,
  hint,
  value,
  min,
  max,
  step,
  inputMode = 'numeric',
  suffix,
  onChange
}: NumberFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id} className="setting-label">
        {label}
      </label>
      {hint && <span className="setting-hint">{hint}</span>}
      <div className="number-wrap">
        <input
          id={id}
          className="input"
          type="number"
          inputMode={inputMode}
          step={step}
          min={min}
          max={max}
          value={Number.isFinite(value) ? value : 0}
          onChange={(event) => onChange(Number(event.target.value) || 0)}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>
    </div>
  )
}
