import { describe, expect, it } from 'vitest'
import { calculateMoneyLeak } from '../src/domain/moneyLeak'
import type { FindingReview, Transaction } from '../src/domain/records'

const today = '2026-12-26'
const updatedAt = '2026-12-26T12:00:00Z'

function expense(id: string, date: string, merchant = 'Stream Plus', amountPaise = 49_900): Transaction {
  return {
    id, date, merchant, amountPaise, type: 'expense', source: 'manual',
    description: 'Monthly charge', createdAt: updatedAt, updatedAt,
  }
}

function analyze(transactions: Transaction[], reviews: FindingReview[] = []) {
  return calculateMoneyLeak({ transactions, reviews }, today)
}

const first = expense('a', '2026-11-22')
const second = expense('b', '2026-12-22')
const duplicate = expense('c', second.date, '  STREAM   plus  ')

describe('MoneyLeak evidence (AC-19)', () => {
  it('separates same-day matches from monthly intervals without mutating or reordering history', () => {
    const rows = [duplicate, first, second]
    const before = structuredClone(rows)
    const result = analyze(rows)
    expect(result.findings).toMatchObject([
      { kind: 'duplicate', transactions: [second, duplicate], intervals: [], decision: null },
      { kind: 'monthly', transactions: [first, second, duplicate], intervals: [30], decision: null },
    ])
    expect(result.savings).toEqual({ monthlyPaise: 0, annualPaise: 0 })
    expect(rows).toEqual(before)
    expect(analyze([first, second, duplicate, expense('other', today, 'Other')])).toEqual(result)
  })

  it('ignores repeated IDs, blank merchants, non-expenses, future dates and unmatched payments', () => {
    expect(analyze([
      first, first, { ...first, merchant: undefined, id: 'no-name' },
      expense('blank', first.date, '   '), expense('different', first.date, 'StreamPlus'),
      expense('paise', first.date, first.merchant, first.amountPaise + 1),
      { ...second, type: 'refund' }, { ...duplicate, type: 'transfer_out' },
      expense('future', '2026-12-27'),
    ]).findings).toEqual([])
  })

  it.each([[24, false], [25, true], [30, true], [35, true], [36, false]] as const)(
    'checks a %i-day calendar interval', (gap, qualifies) => {
      const later = new Date(Date.UTC(2024, 1, 10 + gap)).toISOString().slice(0, 10)
      const result = analyze([expense('1', '2024-02-10'), expense('2', later)])
      expect(result.findings).toHaveLength(qualifies ? 1 : 0)
      if (qualifies) expect(result.findings[0].intervals).toEqual([gap])
    },
  )

  it('keeps only the latest run even with a trailing isolated expense', () => {
    const rows = ['2026-01-01', '2026-02-01', '2026-05-01', '2026-05-26', '2026-06-30', '2026-12-01']
      .map(date => expense(date, date))
    expect(analyze(rows).findings).toMatchObject([
      { kind: 'monthly', intervals: [25, 35], transactions: rows.slice(2, 5) },
    ])
  })
})

describe('MoneyLeak savings (AC-20)', () => {
  it('counts one monthly amount, never a duplicate, and excludes dismissals', () => {
    const rows = [first, second, duplicate]
    const decisions = analyze(rows).findings.map(({ findingKey }) => ({
      findingKey, decision: 'avoidable' as const, updatedAt,
    }))
    const reviewed = analyze(rows, decisions)
    expect(reviewed.findings[0].decision).toBeNull()
    expect(reviewed.savings).toEqual({ monthlyPaise: 49_900, annualPaise: 598_800 })
    expect(analyze(rows, [{ ...decisions[1], decision: 'dismissed' }]).savings)
      .toEqual({ monthlyPaise: 0, annualPaise: 0 })
  })

  it('does not transfer a decision to revised, deleted, extended or superseded evidence', () => {
    const { findingKey } = analyze([first, second]).findings[0]
    const review: FindingReview = { findingKey, decision: 'avoidable', updatedAt }
    for (const rows of [
      [first, { ...second, updatedAt: '2026-12-26T12:01:00Z' }],
      [first, { ...second, date: '2026-12-21' }],
      [second],
      [first, second, expense('earlier', '2026-10-22')],
    ]) {
      expect(analyze(rows, [review]).savings?.monthlyPaise).toBe(0)
    }
    const old = [expense('old1', '2026-01-01'), expense('old2', '2026-02-01')]
    const oldReview = { ...review, findingKey: analyze(old).findings[0].findingKey }
    expect(analyze([...old, first, second], [oldReview]).savings?.monthlyPaise).toBe(0)
  })

  it('sums distinct groups and withholds unsafe annual totals without hiding evidence', () => {
    for (const amount of [20_000, 800_000_000_000_000]) {
      const rows = [first, second, expense('x', first.date, 'Gym', amount), expense('y', second.date, 'Gym', amount)]
      const reviews = analyze(rows).findings.map(({ findingKey }) => ({
        findingKey, decision: 'avoidable' as const, updatedAt,
      }))
      const result = analyze(rows, reviews)
      expect(result.findings).toHaveLength(2)
      if (amount === 20_000) expect(result.savings).toEqual({ monthlyPaise: 69_900, annualPaise: 838_800 })
      else expect(result).toMatchObject({ savings: null, error: expect.any(String) })
    }
  })
})
