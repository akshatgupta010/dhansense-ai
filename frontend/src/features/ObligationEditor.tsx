import { useState } from 'react'
import type { FormEvent } from 'react'
import { ZodError } from 'zod'
import { isCalendarDate } from '../domain/dates'
import { parseRupees } from '../domain/money'
import { eligibleExpenses } from '../domain/obligations'
import type { Obligation } from '../domain/records'
import { StaleRecordError } from '../storage/db'
import type { createFinancialStorage, FinancialSnapshot } from '../storage/db'
import { EditorDialog, Field } from './EditorDialog'
import type { Errors } from './EditorDialog'
import { displayDate, money } from './format'

export type BillAction = { kind: 'obligation' } & (
  | { mode: 'save'; bill?: Obligation }
  | { mode: 'delete' | 'settle'; bill: Obligation }
)

interface Props {
  editor: BillAction
  today: string
  snapshot: FinancialSnapshot
  storage: ReturnType<typeof createFinancialStorage>
  onClose: () => void
  onCommitted: (message: string) => Promise<void>
  onConflict: () => Promise<void>
}

export function ObligationEditor({ editor, today, snapshot, storage, onClose, onCommitted, onConflict }: Props) {
  const { bill } = editor
  const candidates = editor.mode === 'settle' ? eligibleExpenses(editor.bill, snapshot, today) : []
  const [linkExisting, setLinkExisting] = useState(candidates.length > 0)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || stale) return
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    setBusy(true)
    setErrors({})
    try {
      if (editor.mode === 'save') {
        const label = text('label')
        const dueDate = text('dueDate')
        const amount = parseRupees(text('amountPaise'))
        const issues: Errors = {}
        if (!label) issues.label = 'Enter a bill name.'
        if (!isCalendarDate(dueDate)) issues.dueDate = 'Choose a valid due date.'
        if (amount.status !== 'valid' || amount.paise === 0) {
          issues.amountPaise = 'Enter a positive rupee amount with up to two decimal places.'
        }
        if (amount.status !== 'valid' || Object.keys(issues).length) return setErrors(issues)
        await storage.saveObligation(bill ?? null, { label, dueDate, amountPaise: amount.paise })
        await onCommitted(bill ? 'Bill updated' : 'Bill added')
      } else if (editor.mode === 'delete') {
        await storage.deleteObligation(editor.bill)
        await onCommitted('Bill deleted')
      } else if (linkExisting) {
        const expense = candidates.find((row) => row.id === text('expense'))
        if (!expense) return setErrors({ expense: 'Select the expense that paid this bill.' })
        await storage.settleObligation(editor.bill, { kind: 'existing', expense })
        await onCommitted('Expense linked. Balance unchanged.')
      } else {
        const description = text('description')
        const date = text('date')
        const issues: Errors = {}
        if (!description) issues.description = 'Enter a payment description.'
        if (!isCalendarDate(date) || date > today) issues.date = 'Choose today or an earlier date.'
        if (Object.keys(issues).length) return setErrors(issues)
        await storage.settleObligation(editor.bill, { kind: 'new', date, description })
        await onCommitted('Payment recorded and bill settled')
      }
    } catch (error) {
      if (error instanceof StaleRecordError) {
        setStale(true)
        setErrors({ form: 'The bill or payment changed. Nothing was saved. Close and review the latest records.' })
        await onConflict()
      } else if (error instanceof ZodError) {
        setErrors(Object.fromEntries(error.issues.map((issue) => [issue.path[0], issue.message])))
      } else {
        setErrors({ form: error instanceof RangeError ? error.message : 'Could not save. Check browser storage and try again.' })
      }
    } finally {
      setBusy(false)
    }
  }

  let title = bill ? 'Edit bill' : 'Add bill'
  let action = bill ? 'Save changes' : 'Save bill'
  if (editor.mode === 'delete') {
    title = 'Delete bill?'
    action = 'Delete bill'
  } else if (editor.mode === 'settle') {
    title = 'Settle bill'
    action = linkExisting ? 'Confirm link' : 'Confirm payment'
  }

  return (
    <EditorDialog title={title} action={action} busy={busy} stale={stale} errors={errors} sample={storage.dataset === 'demo'}
      danger={editor.mode === 'delete'} onClose={onClose} onSubmit={submit}>
      {editor.mode === 'save' && (
        <>
          <p>{bill?.paymentTransactionId
            ? 'Changing the amount reopens this bill. Its original expense stays in the ledger.'
            : 'A bill won’t change your balance until you record an expense.'}</p>
          <div className="form-grid">
            <Field name="label" label="Bill name" kind="text" value={bill?.label} maxLength={80} errors={errors} />
            <Field name="amountPaise" label="Amount" value={bill?.amountPaise} errors={errors} />
            <Field name="dueDate" label="Due date" kind="date" value={bill?.dueDate} errors={errors} />
          </div>
        </>
      )}
      {editor.mode === 'delete' && (
        <p>Remove <strong>{editor.bill.label}</strong> for {money(editor.bill.amountPaise)} due
          {' '}{displayDate(editor.bill.dueDate)}? This cannot be undone.
          {editor.bill.paymentTransactionId && ' The linked expense stays in your ledger.'}</p>
      )}
      {editor.mode === 'settle' && (
        <>
          <p><strong>{editor.bill.label} · {money(editor.bill.amountPaise)}</strong> · Due {displayDate(editor.bill.dueDate)}</p>
          <div className="payment-methods">
            <button type="button" aria-pressed={linkExisting} disabled={!candidates.length}
              onClick={() => { setLinkExisting(true); setErrors({}) }}>Link existing expense</button>
            <button type="button" aria-pressed={!linkExisting}
              onClick={() => { setLinkExisting(false); setErrors({}) }}>Record payment</button>
          </div>
          {linkExisting ? (
            <>
              <p>Link a recorded expense without deducting it again.</p>
              <label className="field payment-select">Matching expense
                <select name="expense" defaultValue="" aria-invalid={!!errors.expense}
                  aria-describedby={errors.expense ? 'expense-error' : undefined}>
                  <option value="" disabled>Select an expense</option>
                  {candidates.map((row) => (
                    <option key={row.id} value={row.id}>
                      {[row.description || row.category, row.merchant, displayDate(row.date), money(row.amountPaise)]
                        .filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
                {errors.expense && <small id="expense-error" role="alert">{errors.expense}</small>}
              </label>
            </>
          ) : (
            <>
              {!candidates.length && <p>No unlinked expense matches this amount.</p>}
              <p>Confirming adds a {money(editor.bill.amountPaise)} expense. It does not send money.</p>
              <div className="form-grid">
                <Field name="description" label="Description" kind="text" value={editor.bill.label} maxLength={200} errors={errors} />
                <Field name="date" label="Payment date" kind="date" value={today} max={today} errors={errors} />
              </div>
            </>
          )}
        </>
      )}
    </EditorDialog>
  )
}
