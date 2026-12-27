import { isNonnegativePaise } from './money'
import { calculatePlanningBase, rangeMessage } from './planning'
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

export function checkPurchase(snapshot: PlanningSnapshot, today: string, pricePaise: number): PurchaseResult {
  if (!isNonnegativePaise(pricePaise) || pricePaise === 0) {
    return { status: 'unavailable', cash: null, message: 'Enter a positive purchase amount.' }
  }

  const base = calculatePlanningBase(snapshot, today)
  const cash = base.balancePaise === null ? null : {
    recordedPaise: base.balancePaise,
    afterPaise: base.balancePaise - pricePaise,
  }
  if (cash && !Number.isSafeInteger(cash.afterPaise)) {
    return { status: 'unavailable', cash: null, message: rangeMessage }
  }
  if (base.status === 'unavailable') return { status: 'unavailable', cash, message: base.message }
  if (base.status === 'incomplete') return { status: 'incomplete', cash, missing: base.missing }

  const { horizon, days, reservePaise, dailyEssentialPaise, essentialsPaise } = base
  const unallocatedBeforePaise = base.unallocatedPaise
  const unallocatedAfterPaise = unallocatedBeforePaise - pricePaise
  if (!cash || !Number.isSafeInteger(unallocatedAfterPaise)) {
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
