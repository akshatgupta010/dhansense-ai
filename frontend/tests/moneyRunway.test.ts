import { describe, expect, it } from 'vitest'
import { calculateMoneyRunway } from '../src/domain/moneyRunway'
import type { FinancialProfile, Obligation, PlanningSnapshot, Transaction } from '../src/domain/records'

const today = '2026-12-26'
const timestamp = '2026-12-26T10:00:00Z'
const profile: FinancialProfile = {
  id: 'profile', updatedAt: timestamp,
  balanceDate: today, openingBalancePaise: 300_000,
  nextIncomeDate: '2027-01-05', expectedIncomePaise: 2_000_000,
  reservePaise: 0, dailyEssentialPaise: 0, dailyDiscretionaryPaise: 40_000,
}
const snapshot: PlanningSnapshot = { profile, transactions: [], obligations: [] }

function bill(dueDate: string, amountPaise: number): Obligation {
  return {
    id: crypto.randomUUID(), label: 'Bill', dueDate, amountPaise,
    createdAt: timestamp, updatedAt: timestamp,
  }
}

describe('MoneyRunway', () => {
  it('keeps expected income out of cash and separates reserve from spending (AC-14)', () => {
    const data = {
      ...snapshot,
      profile: {
        ...profile, openingBalancePaise: 800_000, reservePaise: 100_000,
        dailyEssentialPaise: 10_000, dailyDiscretionaryPaise: 25_000,
      },
      obligations: [bill('2026-12-30', 200_000)],
    }
    const before = structuredClone(data)
    expect(calculateMoneyRunway(data, today)).toMatchObject({
      status: 'ready', days: 10, balancePaise: 800_000,
      horizon: { nextIncome: '2027-01-05', totalPaise: 200_000 },
      dailyAllowancePaise: 40_000, planShortfallPaise: 0, projectedCashPaise: 250_000,
      cashAfterReservePaise: 150_000, projectedCashShortagePaise: 0, firstShortageDate: null,
    })
    expect(data).toEqual(before)
  })

  it('reports the eighth closing day across the year boundary (AC-15)', () => {
    expect(calculateMoneyRunway(snapshot, today)).toMatchObject({
      status: 'ready', projectedCashPaise: -100_000, projectedCashShortagePaise: 100_000,
      planShortfallPaise: 0, firstShortageDate: '2027-01-02',
    })
  })

  it('does not flag an exact zero close, but flags the next day before a later bill', () => {
    const exact = { ...snapshot, profile: { ...profile, dailyDiscretionaryPaise: 30_000 } }
    expect(calculateMoneyRunway(exact, today)).toMatchObject({
      projectedCashPaise: 0, firstShortageDate: null, projectedCashShortagePaise: 0,
    })
    const later = { ...snapshot, obligations: [bill('2027-01-04', 100_000), bill(today, 20_000)] }
    expect(calculateMoneyRunway(later, today)).toMatchObject({
      firstShortageDate: '2027-01-02', projectedCashPaise: -220_000,
    })
  })

  it('shows negative planning room without treating the reserve as a cash shortage', () => {
    const saved = { ...profile, reservePaise: 310_000, dailyDiscretionaryPaise: 0 }
    expect(calculateMoneyRunway({ ...snapshot, profile: saved }, today)).toMatchObject({
      dailyAllowancePaise: 0, planShortfallPaise: 10_000, projectedCashPaise: 300_000,
      cashAfterReservePaise: -10_000, projectedCashShortagePaise: 0, firstShortageDate: null,
    })
  })

  it('includes overdue and same-day bills once, excluding paid and payday-or-later bills (AC-17)', () => {
    const payment: Transaction = {
      id: crypto.randomUUID(), amountPaise: 10_000, type: 'expense', source: 'manual',
      description: 'Paid', date: today, createdAt: timestamp, updatedAt: timestamp,
    }
    const data = {
      profile: { ...profile, dailyDiscretionaryPaise: 0 }, transactions: [payment],
      obligations: [
        bill('2026-12-29', 90_001), bill('2027-01-05', 999_999), bill('2026-12-20', 100_000),
        { ...bill(today, 10_000), paymentTransactionId: payment.id },
        bill('2026-12-29', 100_000), bill('2027-01-06', 999_999),
      ],
    }
    expect(calculateMoneyRunway(data, today)).toMatchObject({
      balancePaise: 290_000, horizon: { totalPaise: 290_001 },
      projectedCashPaise: -1, firstShortageDate: '2026-12-29',
    })
  })

  it('flags today for overdue debt or a negative opening-day ledger balance', () => {
    const overdue = { ...snapshot, obligations: [bill('2026-12-25', 270_000)] }
    expect(calculateMoneyRunway(overdue, today)).toMatchObject({ firstShortageDate: today })
    const expense = {
      id: crypto.randomUUID(), amountPaise: 300_001, type: 'expense', source: 'manual',
      description: 'Books', date: today, createdAt: timestamp, updatedAt: timestamp,
    } as const
    expect(calculateMoneyRunway({ ...snapshot, transactions: [expense] }, today))
      .toMatchObject({ balancePaise: -1, firstShortageDate: today })
  })

  it('agrees with daily closing cash when multiple bills and both estimates affect the shortage date', () => {
    const data = {
      ...snapshot,
      profile: { ...profile, dailyEssentialPaise: 5_000, dailyDiscretionaryPaise: 10_000 },
      obligations: [bill('2027-01-03', 30_000), bill('2026-12-28', 110_000), bill('2026-12-28', 70_000)],
    }
    // Two bills on day 3; cash reaches exactly zero on day 8. The final bill
    // and daily estimates bring the day 9 close below zero.
    const billsByDay = [0, 0, 180_000, 0, 0, 0, 0, 0, 30_000, 0]
    let close = profile.openingBalancePaise!
    const balances = billsByDay.map(bills => {
      close -= 15_000 + bills
      return close
    })
    expect(balances.findIndex(value => value < 0)).toBe(8)
    expect(calculateMoneyRunway(data, today)).toMatchObject({
      projectedCashPaise: close, firstShortageDate: '2027-01-03',
    })
  })

  it('rounds daily allowance down in paise and counts leap day', () => {
    const saved = { ...profile, openingBalancePaise: 101, nextIncomeDate: '2028-03-01', dailyDiscretionaryPaise: 51 }
    expect(calculateMoneyRunway({ ...snapshot, profile: saved }, '2028-02-28')).toMatchObject({
      days: 2, dailyAllowancePaise: 50, firstShortageDate: '2028-02-29', projectedCashPaise: -1,
    })
  })

  it.each([
    { nextIncomeDate: today }, { nextIncomeDate: '2026-12-25' }, { reservePaise: undefined },
    { dailyEssentialPaise: undefined }, { dailyDiscretionaryPaise: undefined },
  ])('keeps known cash but withholds incomplete projections (AC-16): %j', changes => {
    const result = calculateMoneyRunway({ ...snapshot, profile: { ...profile, ...changes } }, today)
    expect(result).toMatchObject({ status: 'incomplete', balancePaise: 300_000 })
    expect(result).not.toHaveProperty('projectedCashPaise')
  })

  it('reports every missing input, not a zero-cash forecast (AC-18)', () => {
    expect(calculateMoneyRunway({ ...snapshot, profile: null }, today)).toEqual({
      status: 'incomplete', balancePaise: null,
      missing: ['opening balance and date', 'a future income date', 'savings reserve', 'daily essentials', 'daily discretionary spending'],
    })
  })

  it('rejects invalid dates, invalid estimates and unsafe products or reserve-adjusted balances', () => {
    expect(calculateMoneyRunway(snapshot, '2026-02-29').status).toBe('unavailable')
    for (const changes of [
      { dailyDiscretionaryPaise: -1 }, { dailyDiscretionaryPaise: 0.5 },
      { dailyDiscretionaryPaise: Number.MAX_SAFE_INTEGER },
      { reservePaise: Number.MAX_SAFE_INTEGER },
    ]) {
      expect(calculateMoneyRunway({ ...snapshot, profile: { ...profile, ...changes } }, today))
        .toMatchObject({ status: 'unavailable', balancePaise: 300_000 })
    }
  })
})
