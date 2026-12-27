import { isNonnegativePaise } from './money'
import { calculatePlanningBase, rangeMessage } from './planning'
import type { PlanningSnapshot } from './records'

const dayMs = 86_400_000

// Called only for a negative final projection. Between bill dates the daily
// deduction is constant, so we can skip whole spans without storing a daily series.
function firstShortageDate(
  today: string,
  balancePaise: number,
  dailyPaise: number,
  scheduled: readonly { date: string; amountPaise: number }[],
) {
  if (balancePaise < 0) return today
  const start = Date.parse(today)
  let cashAfterBills = balancePaise
  for (const bill of scheduled) {
    const daysBeforeBill = (Date.parse(bill.date) - start) / dayMs
    if (cashAfterBills < dailyPaise * daysBeforeBill) break
    cashAfterBills -= bill.amountPaise
    if (cashAfterBills < dailyPaise * (daysBeforeBill + 1)) return bill.date
  }

  // With zero daily spending, only a bill can cause a shortage, handled above.
  if (dailyPaise === 0) return null
  // An exact zero close is still covered; the next day's close is negative.
  const coveredDays = Math.floor(cashAfterBills / dailyPaise)
  return new Date(start + coveredDays * dayMs).toISOString().slice(0, 10)
}

export function calculateMoneyRunway(snapshot: PlanningSnapshot, today: string) {
  const base = calculatePlanningBase(snapshot, today)
  if (base.status === 'unavailable') return base

  const { balancePaise } = base
  const dailyDiscretionaryPaise = snapshot.profile?.dailyDiscretionaryPaise
  if (base.status === 'incomplete' || dailyDiscretionaryPaise === undefined) {
    const missing: string[] = base.status === 'incomplete' ? [...base.missing] : []
    if (dailyDiscretionaryPaise === undefined) missing.push('daily discretionary spending')
    return { status: 'incomplete' as const, balancePaise, missing }
  }
  if (!isNonnegativePaise(dailyDiscretionaryPaise)) {
    return { status: 'unavailable' as const, balancePaise, message: 'Check your daily discretionary spending.' }
  }

  const { horizon, days, dailyEssentialPaise, reservePaise, unallocatedPaise } = base
  const dailyPaise = dailyEssentialPaise + dailyDiscretionaryPaise
  const spendingPaise = dailyPaise * days
  const projectedCashPaise = base.balancePaise - horizon.totalPaise - spendingPaise
  const cashAfterReservePaise = projectedCashPaise - reservePaise
  if (![dailyPaise, spendingPaise, projectedCashPaise, cashAfterReservePaise].every(Number.isSafeInteger)) {
    return { status: 'unavailable' as const, balancePaise, message: rangeMessage }
  }

  return {
    ...base,
    dailyDiscretionaryPaise,
    dailyAllowancePaise: Math.floor(Math.max(0, unallocatedPaise) / days),
    planShortfallPaise: Math.max(0, -unallocatedPaise),
    projectedCashPaise,
    cashAfterReservePaise,
    projectedCashShortagePaise: Math.max(0, -projectedCashPaise),
    firstShortageDate: projectedCashPaise < 0
      ? firstShortageDate(today, base.balancePaise, dailyPaise, horizon.scheduled)
      : null,
  }
}
