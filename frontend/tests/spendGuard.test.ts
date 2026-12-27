import { describe, expect, it } from 'vitest'
import type { FinancialProfile, Obligation, PlanningSnapshot, Transaction } from '../src/domain/records'
import { checkPurchase } from '../src/domain/spendGuard'
import { calculatePlanningBase } from '../src/domain/planning'

const today = '2026-12-26'
const timestamp = '2026-12-26T10:00:00Z'
const profile: FinancialProfile = {
  id: 'profile',
  openingBalancePaise: 1_000_000,
  balanceDate: '2026-12-20',
  nextIncomeDate: '2027-01-05',
  expectedIncomePaise: 2_000_000,
  reservePaise: 200_000,
  dailyEssentialPaise: 15_000,
  updatedAt: timestamp,
  ledgerUpdatedAt: timestamp,
}
const rent: Obligation = {
  id: crypto.randomUUID(), label: 'Rent', amountPaise: 400_000, dueDate: '2026-12-28',
  createdAt: timestamp, updatedAt: timestamp,
}
const snapshot: PlanningSnapshot = { profile, transactions: [], obligations: [rent] }

describe('shared planning inputs', () => {
  it('keeps the dated bill schedule and excludes expected income and historical spending from cash', () => {
    const history: Transaction = {
      id: crypto.randomUUID(), date: '2026-12-19', type: 'expense', amountPaise: 50_000,
      description: 'Books', source: 'manual', createdAt: timestamp, updatedAt: timestamp,
    }
    const overdue = { ...rent, id: crypto.randomUUID(), dueDate: '2026-12-24', amountPaise: 10_000 }
    const data = { profile, transactions: [history], obligations: [rent, overdue] }
    const before = structuredClone(data)
    expect(calculatePlanningBase(data, today)).toMatchObject({
      status: 'ready', balancePaise: 1_000_000, days: 10, essentialsPaise: 150_000,
      unallocatedPaise: 240_000,
      horizon: {
        totalPaise: 410_000,
        scheduled: [
          { id: overdue.id, date: today, amountPaise: 10_000 },
          { id: rent.id, date: rent.dueDate, amountPaise: 400_000 },
        ],
      },
    })
    expect(data).toEqual(before)
  })
})

describe('SpendGuard', () => {
  it('distinguishes a plan shortfall from insufficient cash without writing (AC-12)', () => {
    const before = structuredClone(snapshot)
    expect(checkPurchase(snapshot, today, 300_000)).toEqual({
      status: 'ready',
      cash: { recordedPaise: 1_000_000, afterPaise: 700_000 },
      plan: {
        nextIncomeDate: '2027-01-05', days: 10,
        billsPaise: 400_000, reservePaise: 200_000, dailyEssentialPaise: 15_000,
        essentialsPaise: 150_000, unallocatedBeforePaise: 250_000,
        unallocatedAfterPaise: -50_000, shortfallPaise: 50_000, dailyFlexibilityPaise: 0,
      },
    })
    expect(snapshot).toEqual(before)
  })

  it('reports remaining daily flexibility and treats exact coverage as a fit (AC-13)', () => {
    expect(checkPurchase(snapshot, today, 150_000)).toMatchObject({
      status: 'ready', cash: { afterPaise: 850_000 },
      plan: { unallocatedAfterPaise: 100_000, shortfallPaise: 0, dailyFlexibilityPaise: 10_000 },
    })
    expect(checkPurchase(snapshot, today, 250_000)).toMatchObject({
      status: 'ready', plan: { unallocatedAfterPaise: 0, dailyFlexibilityPaise: 0, shortfallPaise: 0 },
    })
  })

  it('reports both negative cash and a larger planning deficit', () => {
    expect(checkPurchase(snapshot, today, 1_100_000)).toMatchObject({
      status: 'ready', cash: { afterPaise: -100_000 }, plan: { shortfallPaise: 850_000 },
    })
  })

  it.each([0, -1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid paise: %s', (price) => {
    expect(checkPurchase(snapshot, today, price)).toMatchObject({ status: 'unavailable', cash: null })
  })

  it.each([
    { nextIncomeDate: today },
    { nextIncomeDate: '2026-12-25' },
    { nextIncomeDate: '2027-02-29' },
    { nextIncomeDate: undefined },
    { dailyEssentialPaise: undefined },
    { reservePaise: undefined },
  ])('still shows cash but withholds a verdict for incomplete planning inputs (AC-16): %j', (changes) => {
    const result = checkPurchase({ ...snapshot, profile: { ...profile, ...changes } }, today, 300_000)
    expect(result).toMatchObject({ status: 'incomplete', cash: { afterPaise: 700_000 } })
    expect(result).not.toHaveProperty('plan')
  })

  it('accepts explicit zeros, skips discretionary estimates and rounds down to whole paise', () => {
    const saved = { ...profile, reservePaise: 0, dailyEssentialPaise: 0, dailyDiscretionaryPaise: 999_999 }
    const result = checkPurchase({ ...snapshot, profile: saved, obligations: [] }, today, 1)
    expect(result).toMatchObject({
      status: 'ready', plan: { billsPaise: 0, unallocatedAfterPaise: 999_999, dailyFlexibilityPaise: 99_999 },
    })
  })

  it('uses calendar days across a leap day and updates at the income-date boundary', () => {
    const saved = { ...profile, nextIncomeDate: '2028-03-01' }
    const data = { ...snapshot, profile: saved }
    expect(checkPurchase(data, '2028-02-28', 100)).toMatchObject({ plan: { days: 2, essentialsPaise: 30_000 } })
    expect(checkPurchase(data, '2028-02-29', 100)).toMatchObject({ plan: { days: 1, essentialsPaise: 15_000 } })
    expect(checkPurchase(data, '2028-03-01', 100).status).toBe('incomplete')
  })

  it('counts a bill once before and after settlement and excludes bills due on income day (AC-17)', () => {
    const overdue = { ...rent, dueDate: '2026-12-24' }
    const later = { ...rent, id: crypto.randomUUID(), dueDate: '2027-01-05' }
    const payment: Transaction = {
      id: crypto.randomUUID(), type: 'expense', amountPaise: rent.amountPaise, description: 'Rent',
      date: today, source: 'manual', createdAt: timestamp, updatedAt: timestamp,
    }
    expect(checkPurchase({ ...snapshot, obligations: [overdue, later] }, today, 150_000)).toMatchObject({
      plan: { billsPaise: 400_000, unallocatedAfterPaise: 100_000 },
    })
    const paid = { ...overdue, paymentTransactionId: payment.id }
    expect(checkPurchase({ profile, transactions: [payment], obligations: [paid, later] }, today, 150_000))
      .toMatchObject({ cash: { recordedPaise: 600_000 }, plan: { billsPaise: 0, unallocatedAfterPaise: 100_000 } })
  })

  it('never substitutes zero for an unknown balance (AC-18)', () => {
    const result = checkPurchase({ ...snapshot, profile: null }, today, 100)
    expect(result).toMatchObject({ status: 'incomplete', cash: null })
    expect(result).not.toHaveProperty('plan')
    expect(checkPurchase({ ...snapshot, profile: { ...profile, openingBalancePaise: 0 } }, today, 100))
      .toMatchObject({ cash: { recordedPaise: 0, afterPaise: -100 } })
  })

  it('withholds unsafe calculations without losing a valid immediate cash result', () => {
    const large = Number.MAX_SAFE_INTEGER
    const hugeEstimate = { ...profile, dailyEssentialPaise: large }
    expect(checkPurchase({ ...snapshot, profile: hugeEstimate }, today, 1))
      .toMatchObject({ status: 'unavailable', cash: { afterPaise: 999_999 } })
    const hugeBills = [rent, { ...rent, id: crypto.randomUUID(), amountPaise: large }]
    expect(checkPurchase({ ...snapshot, obligations: hugeBills }, today, 1).status).toBe('unavailable')
    const lowCash = { ...profile, openingBalancePaise: 0, reservePaise: large }
    expect(checkPurchase({ ...snapshot, profile: lowCash }, today, 1).status).toBe('unavailable')
  })
})
