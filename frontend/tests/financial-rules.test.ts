import { describe, expect, it } from 'vitest'
import { indiaBusinessDate, isCalendarDate } from '../src/domain/dates'
import { parseRupees } from '../src/domain/money'
import {
  financialProfileSchema,
  findingReviewSchema,
  obligationSchema,
  transactionSchema,
} from '../src/domain/records'

const today = '2026-12-26'
const updatedAt = '2026-12-25T18:30:00.000Z'
const profile = { id: 'profile', updatedAt }
const transaction = {
  id: 'b87a5dad-9e54-4bea-b97a-82227d312422',
  date: today,
  type: 'expense',
  amountPaise: 49950,
  description: 'Books',
  source: 'manual',
  createdAt: updatedAt,
  updatedAt,
}

describe('rupee input', () => {
  it.each([
    [' 499.50 ', 49950],
    ['0', 0],
    ['000.01', 1],
    ['1.2', 120],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('parses %j exactly', (input, paise) => {
    expect(parseRupees(input)).toEqual({ status: 'valid', paise })
  })

  it('distinguishes blank from zero', () => {
    expect(parseRupees(' ')).toEqual({ status: 'missing' })
  })

  it.each(['1.001', '1e2', '-1', '1,000', '1.'])('rejects %j', (input) => {
    expect(parseRupees(input)).toEqual({ status: 'invalid', reason: 'format' })
  })

  it('rejects overflow before converting', () => {
    expect(parseRupees('90071992547409.92')).toEqual({ status: 'invalid', reason: 'range' })
  })
})

describe('business dates', () => {
  it('validates actual calendar dates', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true)
    expect(isCalendarDate('2026-02-29')).toBe(false)
    expect(isCalendarDate('2026-04-31')).toBe(false)
    expect(isCalendarDate('2026-1-01')).toBe(false)
  })

  it('moves to the next day at India midnight, not UTC midnight', () => {
    expect(indiaBusinessDate(new Date('2026-12-25T18:29:59Z'))).toBe('2026-12-25')
    expect(indiaBusinessDate(new Date('2026-12-25T18:30:00Z'))).toBe(today)
  })
})

describe('persisted record validation', () => {
  it('requires paired opening fields and preserves missing and explicit zero estimates', () => {
    const schema = financialProfileSchema(today)
    expect(schema.parse(profile)).not.toHaveProperty('dailyEssentialPaise')
    expect(schema.parse({
      ...profile,
      openingBalancePaise: 0,
      balanceDate: today,
      nextIncomeDate: '2026-12-25',
      dailyEssentialPaise: 0,
    }).dailyEssentialPaise).toBe(0)

    expect(schema.safeParse({ ...profile, openingBalancePaise: 0 }).success).toBe(false)
    expect(schema.safeParse({ ...profile, balanceDate: today }).success).toBe(false)
    expect(schema.safeParse({
      ...profile, openingBalancePaise: 0, balanceDate: '2026-12-27',
    }).success).toBe(false)
  })

  it('validates supported confirmed ledger types and rejects invalid transactions', () => {
    const schema = transactionSchema(today)
    for (const type of ['income', 'expense', 'refund', 'transfer_in', 'transfer_out']) {
      expect(schema.safeParse({ ...transaction, type }).success).toBe(true)
    }

    for (const fields of [
      { date: '2026-12-27' },
      { amountPaise: 0 },
      { amountPaise: -1 },
      { amountPaise: 1.5 },
      { id: 'statement-ref' },
      { type: 'pending' },
      { description: '   ' },
      { description: 'x'.repeat(201) },
      { category: 'x'.repeat(81) },
      { importRowKey: 'file:1' },
    ]) {
      expect(schema.safeParse({ ...transaction, ...fields }).success).toBe(false)
    }
    expect(schema.safeParse({
      ...transaction, description: undefined, category: 'Education',
    }).success).toBe(true)
    expect(schema.safeParse({
      ...transaction, description: undefined,
    }).success).toBe(false)
  })

  it('allows future bills and validates the link and review shapes', () => {
    const bill = {
      id: 'fc04eefb-49a5-430a-a28b-4d1efd568b9b',
      label: 'Rent',
      amountPaise: 400000,
      dueDate: '2026-12-27',
      createdAt: updatedAt,
      updatedAt,
    }
    expect(obligationSchema.parse(bill)).not.toHaveProperty('paymentTransactionId')
    expect(obligationSchema.safeParse({
      ...bill, paymentTransactionId: transaction.id,
    }).success).toBe(true)
    expect(obligationSchema.safeParse({ ...bill, paymentTransactionId: '' }).success).toBe(false)
    expect(findingReviewSchema.safeParse({ findingKey: 'recurring', decision: 'avoidable', updatedAt }).success)
      .toBe(true)
    expect(findingReviewSchema.safeParse({ findingKey: '', decision: 'deleted', updatedAt }).success)
      .toBe(false)
  })
})
