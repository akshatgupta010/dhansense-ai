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
    <section className="panel obligations" aria-labelledby="obligations-heading">
      <div className="section-heading">
        <div>
          <h2 id="obligations-heading">Obligations</h2>
          {!bills.length ? <p>Track one-off bills like rent or fees.</p> : horizon ? (
            <p><strong>{money(horizon.totalPaise)}</strong> unpaid before {displayDate(horizon.nextIncome)}</p>
          ) : <p>{error ?? 'Set a future income date in your profile to see what’s due before then.'}</p>}
        </div>
        <button className="secondary" onClick={() => open({ kind: 'obligation', mode: 'save' })}>
          <Plus size={17} /> Add bill
        </button>
      </div>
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
              <span className={`bill-status ${status.toLowerCase()}`}>{status}</span>
              <strong className="bill-amount">{money(bill.amountPaise)}</strong>
              {!payment && (
                <button className="settle" aria-label={`Settle ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'settle', bill })}>
                  Settle
                </button>
              )}
              <div className="row-buttons">
                <button aria-label={`Edit bill ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'save', bill })}><Pencil size={16} /></button>
                <button aria-label={`Delete bill ${bill.label}`}
                  onClick={() => open({ kind: 'obligation', mode: 'delete', bill })}><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
