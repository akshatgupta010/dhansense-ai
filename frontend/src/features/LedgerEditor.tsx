import { useState } from 'react'
import type { FormEvent } from 'react'
import { ZodError } from 'zod'
import { isCalendarDate } from '../domain/dates'
import { openingChanged, previewOpening } from '../domain/ledger'
import { parseRupees } from '../domain/money'
import type { FinancialProfile, Transaction } from '../domain/records'
import { StaleRecordError } from '../storage/db'
import type { createFinancialStorage, FinancialSnapshot, ProfileInput } from '../storage/db'
import { displayDate, money, typeLabels } from './format'
import { EditorDialog, Field } from './EditorDialog'
import type { Errors } from './EditorDialog'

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

type Preview = ReturnType<typeof previewOpening> & {
  input: ProfileInput & { openingBalancePaise: number; balanceDate: string }
}

function ProfileFields({ profile, today, errors }: {
  profile: FinancialProfile | null
  today: string
  errors: Errors
}) {
  return (
    <>
      <p>Enter what you had at the start of the opening date (midnight IST), before any transactions that day. Use a date you know, not an estimate of your current balance.</p>
      <div className="form-grid">
        <Field name="openingBalancePaise" label="Opening balance" value={profile?.openingBalancePaise} errors={errors} />
        <Field name="balanceDate" label="Opening date" kind="date" value={profile?.balanceDate ?? today}
          max={today} errors={errors} />
      </div>
      <h3>Planning details <span>Optional</span></h3>
      <p>Use daily estimates excluding bills you list separately. Leave unknown amounts blank. Enter 0 only if you expect no spending.</p>
      <div className="form-grid">
        <Field name="nextIncomeDate" label="Next income date" kind="date" value={profile?.nextIncomeDate} errors={errors} />
        <Field name="expectedIncomePaise" label="Expected income" value={profile?.expectedIncomePaise} errors={errors} />
        <Field name="dailyEssentialPaise" label="Daily essentials" value={profile?.dailyEssentialPaise} errors={errors} />
        <Field name="dailyDiscretionaryPaise" label="Daily discretionary spending" value={profile?.dailyDiscretionaryPaise} errors={errors} />
        <Field name="reservePaise" label="Savings reserve" value={profile?.reservePaise} errors={errors} />
      </div>
      <p>Your reserve is the amount you want to protect until payday. Expected income won’t be counted until recorded.</p>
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
  const [errors, setErrors] = useState<Errors>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const { profile, transactions } = snapshot
  const row = editor.kind === 'profile' ? undefined : editor.row
  const linkedBill = row && snapshot.obligations.find((bill) => bill.paymentTransactionId === row.id)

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
    <EditorDialog title={title} action={action} busy={busy} errors={errors} sample={storage.dataset === 'demo'}
      danger={editor.kind === 'delete'} onClose={onClose} onSubmit={submit}
      onBack={preview ? () => setPreview(null) : undefined}>
      <div hidden={!!preview}>
        {editor.kind === 'profile' && <ProfileFields profile={profile} today={today} errors={errors} />}
        {editor.kind === 'transaction' && <TransactionFields row={editor.row} today={today} errors={errors} />}
        {editor.kind === 'delete' && (
          <p>Remove <strong>{editor.row.description || editor.row.category}</strong> for {money(editor.row.amountPaise)}
            {' '}on {displayDate(editor.row.date)} from your records? This cannot be undone.</p>
        )}
        {linkedBill && (
          <p className="warning">
            {editor.kind === 'delete' ? 'Deleting this expense' : 'Changing the type or amount'} will reopen the bill “{linkedBill.label}”.
          </p>
        )}
      </div>
      {preview && <OpeningReview preview={preview} />}
    </EditorDialog>
  )
}
