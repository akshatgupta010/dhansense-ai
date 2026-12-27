import { describe, expect, it } from 'vitest'
import { calculateLedger, previewOpening } from '../src/domain/ledger'
import type { Transaction } from '../src/domain/records'
import { money, moneyInput } from '../src/features/format'

const today = '2026-12-26'
const opening = { openingBalancePaise: 500000, balanceDate: '2026-12-20' }

function entry(type: Transaction['type'], amountPaise: number, date = today): Transaction {
  return {
    id: crypto.randomUUID(), type, amountPaise, date, source: 'manual', category: 'Other',
    createdAt: '2026-12-26T10:00:00Z', updatedAt: '2026-12-26T10:00:00Z',
  }
}

describe('recorded balance', () => {
  it('includes the opening date and today but keeps earlier rows in history only (AC-03/04)', () => {
    const older = entry('expense', 100000, '2026-12-18')
    const books = entry('expense', 50000, opening.balanceDate)
    const lunch = entry('expense', 20000, '2026-12-22')
    const result = calculateLedger(opening, [older, books, lunch], today)
    expect(result.balancePaise).toBe(430000)
    expect(result.historicalIds).toEqual(new Set([older.id]))
    expect(result.totals.expense).toBe(170000)
    const editedHistory = calculateLedger(opening, [{ ...older, amountPaise: 25000 }, books, lunch], today)
    expect(editedHistory.balancePaise).toBe(430000)
    expect(editedHistory.totals.expense).toBe(95000)
    expect(calculateLedger(opening, [books, lunch], today).balancePaise).toBe(430000)
    expect(calculateLedger(opening, [lunch, { ...books, amountPaise: 30000 }], today).balancePaise).toBe(450000)
    expect(calculateLedger(opening, [lunch], today).balancePaise).toBe(480000)
  })

  it('keeps each direction and summary separate (AC-11)', () => {
    const rows = [entry('refund', 20000), entry('transfer_out', 50000)]
    expect(calculateLedger(opening, rows, today).balancePaise).toBe(470000)
    const result = calculateLedger(opening, [
      ...rows, entry('income', 101), entry('expense', 1), entry('transfer_in', 300),
    ], today)
    expect(result.balancePaise).toBe(470400)
    expect(result.totals).toEqual({
      income: 101, expense: 1, refund: 20000, transfer_in: 300, transfer_out: 50000,
    })
  })

  it('distinguishes unavailable, zero and negative balances and excludes future cash', () => {
    const rows = [entry('expense', 1), entry('income', 10000, '2026-12-27')]
    expect(calculateLedger(null, rows, today).balancePaise).toBeNull()
    expect(calculateLedger({}, rows, today).balancePaise).toBeNull()
    expect(calculateLedger({ ...opening, balanceDate: '2026-02-29' }, rows, today).balancePaise).toBeNull()
    const zero = { ...opening, openingBalancePaise: 0 }
    expect(calculateLedger(zero, [], today).balancePaise).toBe(0)
    expect(calculateLedger(zero, rows, today).balancePaise).toBe(-1)
  })

  it('previews each affected row without altering history or the opening amount', () => {
    const row = entry('expense', 5000, opening.balanceDate)
    const next = { ...opening, balanceDate: today }
    expect(previewOpening(opening, next, [row], today)).toEqual({
      before: 495000, after: 500000, moving: [{ row, historical: true }],
    })
    expect(previewOpening(next, opening, [row], today).moving).toEqual([{ row, historical: false }])
    expect(calculateLedger(opening, [row], today).balancePaise).toBe(495000)
  })

  it('detects overflow and formats paise exactly even at the upper limit', () => {
    const maximum = Number.MAX_SAFE_INTEGER
    expect(() => calculateLedger(opening, [entry('income', maximum)], today)).toThrow(RangeError)
    expect(moneyInput(maximum)).toBe('90071992547409.91')
    expect(money(-1)).toBe('−₹0.01')
    expect(money(123456789)).toBe('₹12,34,567.89')
  })
})
