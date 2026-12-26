import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import { ZodError } from 'zod'
import { isCalendarDate } from '../domain/dates'
import { openingChanged, previewOpening } from '../domain/ledger'
import { parseRupees } from '../domain/money'
import type { FinancialProfile, Transaction } from '../domain/records'
import { StaleRecordError } from '../storage/db'
import type { createFinancialStorage, FinancialSnapshot, ProfileInput } from '../storage/db'
import { displayDate, money, moneyInput, typeLabels } from './format'

export type Editor =
  | { kind: 'profile' }
  | { kind: 'transaction'; row?: Transaction }
  | { kind: 'delete'; row: Transaction }

interface Props {
  editor: Editor
  today: string
  snapshot: FinancialSnapshot
  storage: ReturnType<typeof createFinancialStorage>
  onClose: () => void
  onCommitted: (message: string) => Promise<void>
}

type Errors = Record<string, string>
type Preview = ReturnType<typeof previewOpening> & {
  input: ProfileInput & { openingBalancePaise: number; balanceDate: string }
}

interface FieldProps {
  name: string
  label: string
  errors: Errors
  value?: string | number
  kind?: 'money' | 'date' | 'text'
  max?: string
  maxLength?: number
}

function Field({ name, label, errors, value, kind = 'money', max, maxLength }: FieldProps) {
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

function ProfileFields({ profile, today, errors }: {
  profile: FinancialProfile | null
  today: string
  errors: Errors
}) {
  return (
    <>
      <p>Use your balance at the start of the opening date (00:00 IST). Transactions from that day count.</p>
      <div className="form-grid">
        <Field name="openingBalancePaise" label="Opening balance" value={profile?.openingBalancePaise} errors={errors} />
        <Field name="balanceDate" label="Opening date" kind="date" value={profile?.balanceDate ?? today}
          max={today} errors={errors} />
      </div>
      <h3>Planning details <span>Optional</span></h3>
      <p>These don’t change recorded cash. Leave unknown estimates blank.</p>
      <div className="form-grid">
        <Field name="nextIncomeDate" label="Next income date" kind="date" value={profile?.nextIncomeDate} errors={errors} />
        <Field name="expectedIncomePaise" label="Expected income" value={profile?.expectedIncomePaise} errors={errors} />
        <Field name="dailyEssentialPaise" label="Daily essentials" value={profile?.dailyEssentialPaise} errors={errors} />
        <Field name="dailyDiscretionaryPaise" label="Daily discretionary" value={profile?.dailyDiscretionaryPaise} errors={errors} />
        <Field name="reservePaise" label="Savings reserve" value={profile?.reservePaise} errors={errors} />
      </div>
    </>
  )
}

function TransactionFields({ row, today, errors }: {
  row?: Transaction
  today: string
  errors: Errors
}) {
  return (
    <>
      <p>Record completed payments only. Transfers must enter or leave your tracked funds.</p>
      <div className="form-grid">
        <label className="field">Type
          <select name="type" defaultValue={row?.type ?? 'expense'}>
            {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <Field name="amountPaise" label="Amount" value={row?.amountPaise} errors={errors} />
        <Field name="date" label="Transaction date" kind="date" value={row?.date ?? today} max={today} errors={errors} />
        <Field name="merchant" label="Merchant (optional)" kind="text" value={row?.merchant} maxLength={80} errors={errors} />
        <Field name="description" label="Description" kind="text" value={row?.description} maxLength={200} errors={errors} />
        <Field name="category" label="Category" kind="text" value={row?.category} maxLength={80} errors={errors} />
      </div>
      <p>Enter a description, a category, or both.</p>
    </>
  )
}

function OpeningReview({ preview }: { preview: Preview }) {
  return (
    <div className="review" aria-live="polite">
      <p>New opening: <strong>{money(preview.input.openingBalancePaise)} on {displayDate(preview.input.balanceDate)}</strong></p>
      <h3>Recorded balance</h3>
      <strong>{preview.before === null ? 'Unavailable' : money(preview.before)} → {preview.after === null ? 'Unavailable' : money(preview.after)}</strong>
      {preview.moving.length === 0 ? <p>No transactions change status.</p> :
        <ul>{preview.moving.map(({ row, historical }) => (
          <li key={row.id}>
            {row.description || row.category} · {displayDate(row.date)} · {money(row.amountPaise)}
            <strong>{historical ? 'Historical only' : 'Included in balance'}</strong>
          </li>
        ))}</ul>}
      <p>This replaces the opening balance without adding or deleting transactions.</p>
    </div>
  )
}

export function LedgerEditor({ editor, today, snapshot, storage, onClose, onCommitted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const { profile, transactions } = snapshot

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    const invalid = dialog.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
    if (invalid) invalid.focus()
    else if (preview) dialog.current?.scrollTo(0, 0)
  }, [errors, preview])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const issues: Errors = {}
    const text = (name: string) => String(data.get(name) ?? '').trim()
    function amount(name: string, required = false) {
      const parsed = parseRupees(text(name))
      if (parsed.status === 'valid') return parsed.paise
      if (parsed.status === 'invalid') {
        issues[name] = parsed.reason === 'range' ? 'Amount is too large.' : 'Enter rupees with up to two decimal places.'
      } else if (required) issues[name] = 'Enter an amount.'
      return undefined
    }

    setErrors({})
    setBusy(true)
    try {
      if (editor.kind === 'delete') {
        await storage.deleteTransaction(editor.row)
        await onCommitted('Transaction deleted')
      } else if (editor.kind === 'profile') {
        if (preview) {
          await storage.saveProfile(preview.input, profile, transactions)
        } else {
          const input = {
            openingBalancePaise: amount('openingBalancePaise', true),
            balanceDate: text('balanceDate'),
            nextIncomeDate: text('nextIncomeDate') || undefined,
            expectedIncomePaise: amount('expectedIncomePaise'),
            reservePaise: amount('reservePaise'),
            dailyEssentialPaise: amount('dailyEssentialPaise'),
            dailyDiscretionaryPaise: amount('dailyDiscretionaryPaise'),
          }
          if (!isCalendarDate(input.balanceDate) || input.balanceDate > today) {
            issues.balanceDate = 'Choose today or an earlier date.'
          }
          if (input.openingBalancePaise === undefined || Object.keys(issues).length) return setErrors(issues)
          if (profile?.balanceDate && openingChanged(profile, input)) {
            setPreview({
              input: { ...input, openingBalancePaise: input.openingBalancePaise },
              ...previewOpening(profile, input, transactions, today),
            })
            return
          }
          await storage.saveProfile(input, profile)
        }
        await onCommitted('Financial profile saved')
      } else {
        const amountPaise = amount('amountPaise', true)
        const date = text('date')
        const description = text('description') || undefined
        const category = text('category') || undefined
        if (amountPaise === 0) issues.amountPaise = 'Amount must be greater than zero.'
        if (!isCalendarDate(date) || date > today) issues.date = 'Choose today or an earlier date.'
        if (!description && !category) issues.description = 'Add a description or category.'
        if (amountPaise === undefined || Object.keys(issues).length) return setErrors(issues)
        const input = {
          amountPaise, date, description, category,
          type: text('type') as Transaction['type'],
          merchant: text('merchant') || undefined,
        }
        if (editor.row) await storage.editTransaction(editor.row, input)
        else await storage.addTransaction(input)
        await onCommitted(editor.row ? 'Transaction updated' : 'Transaction added')
      }
    } catch (error) {
      if (error instanceof ZodError) {
        setErrors(Object.fromEntries(error.issues.map((issue) => [issue.path[0], issue.message])))
      } else {
        setErrors({ form: error instanceof StaleRecordError || error instanceof RangeError
          ? error.message : 'Could not save to this browser. Check available storage and try again.' })
      }
    } finally {
      setBusy(false)
    }
  }

  let title = 'Financial profile'
  let action = 'Save profile'
  if (preview) {
    title = 'Review opening balance'
    action = 'Confirm replacement'
  } else if (editor.kind === 'transaction') {
    title = editor.row ? 'Edit transaction' : 'Add transaction'
    action = editor.row ? 'Save changes' : 'Save transaction'
  } else if (editor.kind === 'delete') {
    title = 'Delete transaction?'
    action = 'Delete transaction'
  }

  return (
    <dialog ref={dialog} aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="section-heading">
        <h2 id="editor-title">{title}</h2>
        <button aria-label="Close" className="icon-button" disabled={busy} onClick={onClose}><X size={20} /></button>
      </div>
      <form noValidate onSubmit={submit}>
        <fieldset disabled={busy} hidden={!!preview}>
          {editor.kind === 'profile' && <ProfileFields profile={profile} today={today} errors={errors} />}
          {editor.kind === 'transaction' && <TransactionFields row={editor.row} today={today} errors={errors} />}
          {editor.kind === 'delete' && (
            <p>Remove <strong>{editor.row.description || editor.row.category}</strong> for {money(editor.row.amountPaise)}
              {' '}on {displayDate(editor.row.date)} from your records? This cannot be undone.</p>
          )}
        </fieldset>
        {preview && <OpeningReview preview={preview} />}
        {errors.form && <p className="error" role="alert">{errors.form}</p>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={preview ? () => setPreview(null) : onClose}>
            {preview ? 'Back' : 'Cancel'}
          </button>
          <button type="submit" className={editor.kind === 'delete' ? 'danger' : 'primary'} disabled={busy}>
            {busy ? 'Saving…' : action}
          </button>
        </div>
      </form>
    </dialog>
  )
}
