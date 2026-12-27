import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { X } from 'lucide-react'
import { moneyInput } from './format'

export type Errors = Record<string, string>

interface FieldProps {
  name: string
  label: string
  errors: Errors
  value?: string | number
  kind?: 'money' | 'date' | 'text'
  max?: string
  maxLength?: number
  id?: string
  onChange?: (value: string) => void
}

export function Field({ name, label, errors, value, kind = 'money', max, maxLength, id, onChange }: FieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const formatted = typeof value === 'number' ? moneyInput(value) : value
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <input id={inputId} name={name} type={kind === 'date' ? 'date' : 'text'}
        defaultValue={onChange ? undefined : formatted}
        value={onChange ? formatted : undefined}
        onChange={onChange ? event => onChange(event.target.value) : undefined}
        max={max} maxLength={maxLength} aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${inputId}-error` : undefined}
        inputMode={kind === 'money' ? 'decimal' : undefined}
        placeholder={kind === 'money' ? '₹' : undefined} />
      {errors[name] && <small id={`${inputId}-error`} role="alert">{errors[name]}</small>}
    </div>
  )
}

interface DialogProps {
  title: string
  action: string | null
  sample?: boolean
  busy: boolean
  errors: Errors
  danger?: boolean
  stale?: boolean
  className?: string
  disableSubmit?: boolean
  busyLabel?: string
  onClose: () => void
  onBack?: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  children: ReactNode
}

export function EditorDialog({
  title, action, sample, busy, errors, danger, stale, className, disableSubmit, busyLabel, onClose, onBack, onSubmit, children,
}: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useLayoutEffect(() => {
    const element = dialog.current!
    element.scrollTop = 0
    element.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [title])

  useEffect(() => {
    const invalid = dialog.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (invalid) invalid.focus()
    else if (errors.form) dialog.current?.querySelector<HTMLElement>('.error')?.focus()
  }, [errors])

  return (
    <dialog ref={dialog} className={className} aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="section-heading">
        <h2 id="editor-title" tabIndex={-1}>{sample && <span className="sample-label">Sample data</span>}{title}</h2>
        <button aria-label="Close" title="Close" className="icon-button" disabled={busy} onClick={onClose}><X size={20} /></button>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={busy || stale}>{children}</fieldset>
        {errors.form && <p className="error" role="alert" tabIndex={-1}>{errors.form}</p>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={onBack ?? onClose}>
            {onBack ? 'Back' : 'Cancel'}
          </button>
          {action && <button type="submit" className={danger ? 'danger' : 'primary'} disabled={busy || stale || disableSubmit}>
            {busy ? busyLabel ?? 'Saving…' : action}
          </button>}
          {!action && busy && <span role="status">{busyLabel}</span>}
        </div>
      </form>
    </dialog>
  )
}
