import { isCalendarDate } from './dates'
import { calculateLedger } from './ledger'
import { isNonnegativePaise } from './money'
import { calculateObligations } from './obligations'
import type { PlanningSnapshot } from './records'

interface CashImpact {
  recordedPaise: number
  afterPaise: number
}

export interface PurchasePlan {
  nextIncomeDate: string
  days: number
  billsPaise: number
  reservePaise: number
  dailyEssentialPaise: number
  essentialsPaise: number
  unallocatedBeforePaise: number
  unallocatedAfterPaise: number
  shortfallPaise: number
  dailyFlexibilityPaise: number
}

export type PurchaseResult =
  | { status: 'ready'; cash: CashImpact; plan: PurchasePlan }
  | { status: 'incomplete'; cash: CashImpact | null; missing: string[] }
  | { status: 'unavailable'; cash: CashImpact | null; message: string }

const rangeMessage = 'These amounts are too large to calculate safely. Review your records and estimates.'

export function checkPurchase(snapshot: PlanningSnapshot, today: string, pricePaise: number): PurchaseResult {
  if (!isNonnegativePaise(pricePaise) || pricePaise === 0) {
    return { status: 'unavailable', cash: null, message: 'Enter a positive purchase amount.' }
  }
  if (!isCalendarDate(today)) {
    return { status: 'unavailable', cash: null, message: 'Check the current date and try again.' }
  }

  const { profile, transactions } = snapshot
  let cash: CashImpact | null = null
  try {
    const { balancePaise } = calculateLedger(profile, transactions, today)
    if (balancePaise !== null) {
      const afterPaise = balancePaise - pricePaise
      if (!Number.isSafeInteger(afterPaise)) {
        return { status: 'unavailable', cash: null, message: rangeMessage }
      }
      cash = { recordedPaise: balancePaise, afterPaise }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { status: 'unavailable', cash: null, message: rangeMessage }
  }

  const { horizon, error } = calculateObligations(snapshot, today)
  if (error) return { status: 'unavailable', cash, message: error }
  const reservePaise = profile?.reservePaise
  const dailyEssentialPaise = profile?.dailyEssentialPaise
  const missing: string[] = []
  if (!cash) missing.push('opening balance and date')
  if (!horizon) missing.push('a future income date')
  if (reservePaise === undefined) missing.push('savings reserve')
  if (dailyEssentialPaise === undefined) missing.push('daily essentials')
  if (!cash || !horizon || reservePaise === undefined || dailyEssentialPaise === undefined) {
    return { status: 'incomplete', cash, missing }
  }
  if (!isNonnegativePaise(reservePaise) || !isNonnegativePaise(dailyEssentialPaise)) {
    return { status: 'unavailable', cash, message: 'Check your savings reserve and daily essentials.' }
  }

  // Both dates are validated India calendar dates. Subtract UTC day boundaries,
  // not local instants, to count today but exclude the income date.
  const days = (Date.parse(horizon.nextIncome) - Date.parse(today)) / 86_400_000
  const essentialsPaise = dailyEssentialPaise * days
  const afterBills = cash.recordedPaise - horizon.totalPaise
  const afterReserve = afterBills - reservePaise
  const unallocatedBeforePaise = afterReserve - essentialsPaise
  const unallocatedAfterPaise = unallocatedBeforePaise - pricePaise
  if (![essentialsPaise, afterBills, afterReserve, unallocatedBeforePaise, unallocatedAfterPaise]
    .every(Number.isSafeInteger)) {
    return { status: 'unavailable', cash, message: rangeMessage }
  }

  return {
    status: 'ready',
    cash,
    plan: {
      nextIncomeDate: horizon.nextIncome,
      days,
      billsPaise: horizon.totalPaise,
      reservePaise,
      dailyEssentialPaise,
      essentialsPaise,
      unallocatedBeforePaise,
      unallocatedAfterPaise,
      shortfallPaise: Math.max(0, -unallocatedAfterPaise),
      dailyFlexibilityPaise: Math.floor(Math.max(0, unallocatedAfterPaise) / days),
    },
  }
}
