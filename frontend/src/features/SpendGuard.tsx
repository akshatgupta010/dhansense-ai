import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, CircleAlert, CircleCheck, ShieldCheck } from 'lucide-react'
import { parseRupees } from '../domain/money'
import { calculatePlanningBase } from '../domain/planning'
import type { PlanningSnapshot } from '../domain/records'
import { checkPurchase } from '../domain/spendGuard'
import type { PurchasePlan } from '../domain/spendGuard'
import { displayDate, displayTime, money } from './format'
import './SpendGuard.css'

interface Props {
  snapshot: PlanningSnapshot
  today: string
  demo: boolean
  refreshSnapshot: () => Promise<void>
  openProfile: () => void
}

function PlanSummary({ plan }: { plan: PurchasePlan }) {
  const short = plan.shortfallPaise > 0
  const exact = plan.unallocatedAfterPaise === 0
  return (
    <>
      <h3 className={short ? 'decision over' : 'decision fits'}>
        {short ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
        {short ? `Exceeds planned funds by ${money(plan.shortfallPaise)}`
          : exact ? 'Fits your plan exactly' : 'Fits your plan'}
      </h3>
      <dl className="purchase-numbers">
        <div><dt>Unallocated before</dt><dd>{money(plan.unallocatedBeforePaise)}</dd></div>
        <div><dt>Unallocated after</dt><dd>{money(plan.unallocatedAfterPaise)}</dd></div>
        <div><dt>Daily flexibility after</dt><dd>{money(plan.dailyFlexibilityPaise)}/day</dd></div>
      </dl>
      <div className="plan-basis">
        <strong>{plan.days} {plan.days === 1 ? 'day' : 'days'} until next income on {displayDate(plan.nextIncomeDate)}</strong>
        <p>Unpaid bills: {money(plan.billsPaise)} · Savings reserve: {money(plan.reservePaise)} ·
          Essentials: {money(plan.dailyEssentialPaise)}/day × {plan.days} = {money(plan.essentialsPaise)}</p>
      </div>
    </>
  )
}

export function SpendGuard({ snapshot, today, refreshSnapshot, openProfile, demo }: Props) {
  const [price, setPrice] = useState('')
  const [checkedPaise, setCheckedPaise] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const result = useMemo(
    () => checkedPaise === null ? null : checkPurchase(snapshot, today, checkedPaise),
    [checkedPaise, snapshot, today],
  )
  const plan = useMemo(
    () => checkedPaise === null ? calculatePlanningBase(snapshot, today) : null,
    [checkedPaise, snapshot, today],
  )
  const lastChange = snapshot.profile?.ledgerUpdatedAt

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setCheckedPaise(null)
    const parsed = parseRupees(price)
    if (parsed.status !== 'valid' || parsed.paise === 0) {
      setError(parsed.status === 'invalid' && parsed.reason === 'range'
        ? 'Purchase amount is too large.'
        : 'Enter a positive rupee amount with up to two decimal places.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await refreshSnapshot()
      setCheckedPaise(parsed.paise)
    } catch {
      setError('Could not read your local records. Check browser storage and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel insight spend-guard" aria-labelledby="spendguard-heading">
      <div className="purchase-header">
        <h2 id="spendguard-heading"><i><ShieldCheck size={21} /></i>SpendGuard</h2>
        <p className="insight-caption">Check if a purchase fits your plan without adding an expense.</p>
        <form onSubmit={submit}>
          <label className="field">
            Purchase amount
            <span className="price-input">
              <span aria-hidden="true">₹</span>
              <input id="purchase-price" value={price} inputMode="decimal" placeholder="0.00" disabled={busy}
                aria-invalid={!!error} aria-describedby={error ? 'purchase-error' : undefined}
                onChange={(event) => {
                  setPrice(event.target.value)
                  setError('')
                  setCheckedPaise(null)
                }} />
            </span>
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Checking…' : 'Check purchase'} <ArrowRight size={17} />
          </button>
        </form>
        {demo && plan?.status === 'ready' && <button className="text-button" disabled={busy} onClick={() => {
          setError('')
          setPrice('3000')
          document.getElementById('purchase-price')?.focus()
        }}>Try ₹3,000 as an example</button>}
      </div>
      {error && <p className="error" id="purchase-error" role="alert">{error}</p>}
      {plan?.status === 'ready' && (
        <div className="spending-room">
          <span>Unallocated until {displayDate(plan.horizon.nextIncome)}</span>
          <strong>{money(plan.unallocatedPaise)}</strong>
          {plan.unallocatedPaise < 0
            ? <p className="warning">Your plan is already short before this purchase.</p>
            : <p>{plan.unallocatedPaise === 0 ? 'No extra money remains' : 'What’s left'} after bills, essentials and your savings reserve.</p>}
        </div>
      )}
      <div aria-live="polite">
        {result && (
          <div className="purchase-result">
            {result.cash && (
              <div className="cash-impact">
                <p>Recorded cash: <strong>{money(result.cash.recordedPaise)}</strong></p>
                <p>Cash after purchase: <strong>{money(result.cash.afterPaise)}</strong></p>
                {result.cash.afterPaise < 0 ? (
                  <strong className="decision over"><CircleAlert size={17} />Not enough recorded cash</strong>
                ) : (
                  <strong className="decision fits"><CircleCheck size={17} />Recorded cash covers the price</strong>
                )}
              </div>
            )}
            {result.status === 'ready' && <PlanSummary plan={result.plan} />}
            {result.status === 'incomplete' && (
              <div className="missing-settings">
                <p>{!result.cash && 'Recorded balance unavailable. '}
                  To check your plan, enter {new Intl.ListFormat('en-IN').format(result.missing)}.</p>
                <button className="text-button" onClick={openProfile}>Edit financial profile <ArrowRight size={16} /></button>
              </div>
            )}
            {result.status === 'unavailable' && <p className="error">{result.message}</p>}
            <p className="purchase-note">
              {lastChange && <>Last ledger change: {displayTime(lastChange)}. </>}
              Estimate based on your entries, not a live balance. If records are incomplete, update them and check again.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
