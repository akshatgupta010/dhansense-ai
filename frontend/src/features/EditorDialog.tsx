import { useEffect, useRef } from 'react'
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
}

export function Field({ name, label, errors, value, kind = 'money', max, maxLength }: FieldProps) {
  return (
    <label className="field">
      {label}
      <input name={name} type={kind === 'date' ? 'date' : 'text'}
        defaultValue={typeof value === 'number' ? moneyInput(value) : value}
        max={max} maxLength={maxLength} aria-invalid={!!errors[name]}
        inputMode={kind === 'money' ? 'decimal' : undefined}
        placeholder={kind === 'money' ? '₹' : undefined} />
      {errors[name] && <small role="alert">{errors[name]}</small>}
    </label>
  )
}

interface DialogProps {
  title: string
  action: string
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
  title, action, busy, errors, danger, stale, className, disableSubmit, busyLabel, onClose, onBack, onSubmit, children,
}: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const hasBack = !!onBack
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    const invalid = dialog.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (invalid) invalid.focus()
    else if (hasBack) dialog.current?.scrollTo(0, 0)
  }, [errors, hasBack])

  return (
    <dialog ref={dialog} className={className} aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="section-heading">
        <h2 id="editor-title">{title}</h2>
        <button aria-label="Close" className="icon-button" disabled={busy} onClick={onClose}><X size={20} /></button>
      </div>
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={busy || stale}>{children}</fieldset>
        {errors.form && <p className="error" role="alert">{errors.form}</p>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={onBack ?? onClose}>
            {onBack ? 'Back' : 'Cancel'}
          </button>
          <button type="submit" className={danger ? 'danger' : 'primary'} disabled={busy || stale || disableSubmit}>
            {busy ? busyLabel ?? 'Saving…' : action}
          </button>
        </div>
      </form>
    </dialog>
  )
}
