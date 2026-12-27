import { useMemo } from 'react'
import { ArrowRight, CalendarRange, CircleAlert } from 'lucide-react'
import { calculateMoneyRunway } from '../domain/moneyRunway'
import type { PlanningSnapshot } from '../domain/records'
import { displayDate, displayTime, money } from './format'

interface Props {
  snapshot: PlanningSnapshot
  today: string
  openProfile: () => void
}

export function MoneyRunway({ snapshot, today, openProfile }: Props) {
  const result = useMemo(() => calculateMoneyRunway(snapshot, today), [snapshot, today])
  const lastChange = snapshot.profile?.ledgerUpdatedAt
  return (
    <section className="panel insight runway" aria-labelledby="runway-title">
      <h2 id="runway-title"><i><CalendarRange size={21} /></i>MoneyRunway</h2>
      <div aria-live="polite">
        {result.status === 'ready' ? (
          <>
            <p className="insight-caption">
              {result.days} {result.days === 1 ? 'day' : 'days'} until expected income on {displayDate(result.horizon.nextIncome)}
            </p>
            <dl className="insight-totals">
              <div><dt>Daily discretionary allowance</dt><dd>{money(result.dailyAllowancePaise)}</dd></div>
              <div><dt>Projected cash before payday</dt><dd>{money(result.projectedCashPaise)}</dd></div>
            </dl>
            {result.firstShortageDate && (
              <p className="runway-alert"><CircleAlert size={17} /> Cash first goes negative on {displayDate(result.firstShortageDate)}.
                {' '}Projected shortage before payday: {money(result.projectedCashShortagePaise)}.</p>
            )}
            {result.planShortfallPaise > 0 && (
              <p className="warning">Bills, essentials and reserve exceed recorded cash by {money(result.planShortfallPaise)}.</p>
            )}
            {result.projectedCashPaise >= 0 && result.cashAfterReservePaise < 0 && (
              <p className="warning">Projected cash falls below your savings reserve.</p>
            )}
            <dl className="runway-details">
              <div><dt>Recorded cash</dt><dd>{money(result.balancePaise)}</dd></div>
              <div><dt>Unpaid bills before payday</dt><dd>{money(result.horizon.totalPaise)}</dd></div>
              <div><dt>Daily essentials</dt><dd>{money(result.dailyEssentialPaise)}</dd></div>
              <div><dt>Daily discretionary estimate</dt><dd>{money(result.dailyDiscretionaryPaise)}</dd></div>
              <div><dt>Savings reserve</dt><dd>{money(result.reservePaise)}</dd></div>
              <div><dt>Projected cash after reserve</dt><dd>{money(result.cashAfterReservePaise)}</dd></div>
            </dl>
            <p className="insight-note">Based on your records and estimates, not a live balance.
              {lastChange && <> Last ledger change: {displayTime(lastChange)}.</>}</p>
          </>
        ) : (
          <>
            {result.balancePaise !== null && <p className="insight-caption">Recorded cash: {money(result.balancePaise)}</p>}
            {result.status === 'incomplete'
              ? <p className="insight-caption">{result.balancePaise === null
                ? 'Set up your balance, payday and spending estimates to see how long your money could last.'
                : <>To project cash until payday, enter {new Intl.ListFormat('en-IN').format(result.missing)}.</>}</p>
              : <p className="error">Forecast unavailable. {result.message}</p>}
          </>
        )}
      </div>
      <button className="text-button" onClick={openProfile}>
        {result.balancePaise === null ? 'Set up forecast' : 'Edit financial profile'} <ArrowRight size={16} />
      </button>
    </section>
  )
}
