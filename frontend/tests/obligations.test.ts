import { describe, expect, it } from 'vitest'
import { calculateObligations, eligibleExpenses } from '../src/domain/obligations'
import type { Obligation, Transaction } from '../src/domain/records'
import type { FinancialSnapshot } from '../src/storage/db'

const today = '2026-12-26'
const timestamp = '2026-12-26T10:00:00Z'
const rent: Obligation = {
  id: crypto.randomUUID(), label: 'Rent', amountPaise: 400000, dueDate: '2026-12-25',
  createdAt: timestamp, updatedAt: timestamp,
}
const payment: Transaction = {
  id: crypto.randomUUID(), type: 'expense', amountPaise: 400000, date: today, source: 'manual',
  description: 'December rent', createdAt: timestamp, updatedAt: timestamp,
}
const snapshot: FinancialSnapshot = {
  profile: { id: 'profile', nextIncomeDate: '2027-01-01', updatedAt: timestamp },
  obligations: [rent], transactions: [payment], reviews: [],
}

describe('obligation rules', () => {
  it('includes overdue bills once today and excludes paid bills and the income date onwards (AC-17)', () => {
    const paid = { ...rent, id: crypto.randomUUID(), paymentTransactionId: payment.id }
    const otherBills = [today, '2026-12-31', '2027-01-01', '2027-01-02'].map((dueDate) => ({
      ...rent, id: crypto.randomUUID(), amountPaise: 101, dueDate,
    }))
    const { bills, horizon } = calculateObligations({
      ...snapshot, obligations: [paid, ...otherBills, rent],
    }, today)
    expect(bills.map(({ status }) => status)).toEqual(['Overdue', 'Pending', 'Pending', 'Pending', 'Pending', 'Paid'])
    expect(bills.at(-1)?.payment).toEqual(payment)
    expect(horizon?.totalPaise).toBe(400202)
    expect(horizon?.scheduled.map(({ date }) => date)).toEqual([today, today, '2026-12-31'])
    expect(rent.dueDate).toBe('2026-12-25')
  })

  it('distinguishes an unavailable horizon from zero due', () => {
    expect(calculateObligations({ ...snapshot, profile: null }, today).horizon).toBeNull()
    for (const nextIncomeDate of [undefined, '2026-12-25', today, '2026-02-29']) {
      const profile = { id: 'profile', nextIncomeDate, updatedAt: timestamp } as const
      expect(calculateObligations({ ...snapshot, profile }, today).horizon).toBeNull()
    }
    expect(calculateObligations({ ...snapshot, obligations: [] }, today).horizon?.totalPaise).toBe(0)
  })

  it('ignores broken links rather than treating an unpaid bill as settled', () => {
    const linked = { ...rent, paymentTransactionId: payment.id }
    for (const transactions of [[], [{ ...payment, amountPaise: 1 }]]) {
      const result = calculateObligations({ ...snapshot, obligations: [linked], transactions }, today)
      expect(result.bills[0].status).toBe('Overdue')
      expect(result.horizon?.totalPaise).toBe(rent.amountPaise)
    }
  })

  it('keeps the bill list available if the combined amount overflows', () => {
    const large = { ...rent, id: crypto.randomUUID(), amountPaise: Number.MAX_SAFE_INTEGER }
    const result = calculateObligations({ ...snapshot, obligations: [large, rent] }, today)
    expect(result.bills).toHaveLength(2)
    expect(result.horizon).toBeNull()
    expect(result.error).toBeTruthy()
  })

  it('offers only unused matching expenses, including historical or late payments', () => {
    const early = { ...payment, id: crypto.randomUUID(), date: '2026-11-22' }
    const used = { ...payment, id: crypto.randomUUID() }
    const candidates = eligibleExpenses(rent, {
      ...snapshot,
      obligations: [rent, { ...rent, id: crypto.randomUUID(), paymentTransactionId: used.id }],
      transactions: [
        early, used, payment,
        { ...payment, id: crypto.randomUUID(), type: 'transfer_out' },
        { ...payment, id: crypto.randomUUID(), date: '2026-12-27' },
        { ...payment, id: crypto.randomUUID(), amountPaise: 399999 },
      ],
    }, today)
    expect(candidates).toEqual([payment, early])
  })
})
