import { useMemo } from 'react'
import { CalendarClock, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react'
import { calculateObligations } from '../domain/obligations'
import type { FinancialSnapshot } from '../storage/db'
import type { BillAction } from './ObligationEditor'
import { displayDate, money } from './format'

interface Props {
  snapshot: FinancialSnapshot
  today: string
  open: (action: BillAction) => void
}

export function ObligationsPanel({ snapshot, today, open }: Props) {
  const { bills, horizon, error } = useMemo(() => calculateObligations(snapshot, today), [snapshot, today])

  return (
    <section className="panel insight obligations" id="bills" tabIndex={-1} aria-labelledby="obligations-heading">
      <div className="section-heading">
        <h2 id="obligations-heading"><i><CalendarClock size={20} /></i>Bills</h2>
        <button className="secondary" onClick={() => open({ kind: 'obligation', mode: 'save' })}>
          <Plus size={17} /> Add bill
        </button>
      </div>
      {!bills.length ? <p>No bills yet. Add upcoming rent, fees or other payments to your plan.</p> : horizon ? (
        <p><strong>{money(horizon.totalPaise)}</strong> unpaid before {displayDate(horizon.nextIncome)}</p>
      ) : <p>{error ?? 'Set a future income date in your profile to see what’s due before then.'}</p>}
      {bills.length > 0 && (
        <ul className="bill-list">
          {bills.map(({ bill, payment, status }) => (
            <li key={bill.id}>
              <i className={payment ? 'in' : 'bill-icon'}>
                {payment ? <CheckCircle2 size={19} /> : <CalendarClock size={19} />}
              </i>
              <div className="details">
                <strong>{bill.label}</strong>
                <span>Due <time dateTime={bill.dueDate}>{displayDate(bill.dueDate)}</time></span>
                {payment && <span>Paid with {payment.description || payment.category} · {displayDate(payment.date)}</span>}
              </div>
              <strong className="bill-amount">{money(bill.amountPaise)}</strong>
              <span className={`bill-status ${status.toLowerCase()}`}>{status}</span>
              {!payment && (
                <button className="settle" aria-label={`Settle ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'settle', bill })}>
                  Settle
                </button>
              )}
              <div className="row-buttons">
                <button title="Edit bill" aria-label={`Edit bill ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'save', bill })}><Pencil size={16} /></button>
                <button title="Delete bill" aria-label={`Delete bill ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'delete', bill })}><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
