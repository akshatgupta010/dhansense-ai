import { isCalendarDate } from './dates'
import { calculateLedger } from './ledger'
import { isNonnegativePaise } from './money'
import { calculateObligations } from './obligations'
import type { PlanningSnapshot } from './records'

export const rangeMessage = 'These amounts are too large to calculate safely. Review your records and estimates.'

type MissingInput = 'opening balance and date' | 'a future income date' | 'savings reserve' | 'daily essentials'

function unavailable(message: string, balancePaise: number | null = null) {
  return { status: 'unavailable' as const, balancePaise, message }
}

// Before any proposed purchase or discretionary spending. Keep the dated
// schedule alongside its total so projections can use the same eligible bills.
export function calculatePlanningBase(snapshot: PlanningSnapshot, today: string) {
  if (!isCalendarDate(today)) return unavailable('Check the current date and try again.')

  const { profile, transactions } = snapshot
  let balancePaise: number | null
  try {
    balancePaise = calculateLedger(profile, transactions, today).balancePaise
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return unavailable(rangeMessage)
  }

  const { horizon, error } = calculateObligations(snapshot, today)
  if (error) return unavailable(error, balancePaise)
  const reservePaise = profile?.reservePaise
  const dailyEssentialPaise = profile?.dailyEssentialPaise
  if (balancePaise === null || !horizon || reservePaise === undefined || dailyEssentialPaise === undefined) {
    const missing: MissingInput[] = []
    if (balancePaise === null) missing.push('opening balance and date')
    if (!horizon) missing.push('a future income date')
    if (reservePaise === undefined) missing.push('savings reserve')
    if (dailyEssentialPaise === undefined) missing.push('daily essentials')
    return { status: 'incomplete' as const, balancePaise, missing }
  }
  if (!isNonnegativePaise(reservePaise) || !isNonnegativePaise(dailyEssentialPaise)) {
    return unavailable('Check your savings reserve and daily essentials.', balancePaise)
  }

  // Calendar dates are validated and the horizon ends strictly after today.
  const days = (Date.parse(horizon.nextIncome) - Date.parse(today)) / 86_400_000
  const essentialsPaise = dailyEssentialPaise * days
  const afterBills = balancePaise - horizon.totalPaise
  const afterReserve = afterBills - reservePaise
  const unallocatedPaise = afterReserve - essentialsPaise
  if (![essentialsPaise, afterBills, afterReserve, unallocatedPaise].every(Number.isSafeInteger)) {
    return unavailable(rangeMessage, balancePaise)
  }

  return {
    status: 'ready' as const,
    balancePaise, horizon, days, reservePaise, dailyEssentialPaise, essentialsPaise, unallocatedPaise,
    dailyAllowancePaise: Math.floor(Math.max(0, unallocatedPaise) / days),
    planShortfallPaise: Math.max(0, -unallocatedPaise),
  }
}
