import { z } from 'zod'
import { isCalendarDate } from './dates'
import { isNonnegativePaise } from './money'

const calendarDate = z.string().refine(isCalendarDate, 'Expected a calendar date (YYYY-MM-DD)')
const timestamp = z.iso.datetime()
const paise = z.number().refine(isNonnegativePaise, 'Expected a nonnegative safe integer in paise')
const positivePaise = paise.refine((value) => value > 0, 'Amount must be positive')
const description = z.string().min(1).max(200)
  .refine((value) => value === value.trim(), 'Expected trimmed text')
const label = z.string().min(1).max(80)
  .refine((value) => value === value.trim(), 'Expected trimmed text')
const key = z.string().refine((value) => value.trim().length > 0, 'Key must not be blank')

export const profileId = 'profile'

export function normalizeMatchText(text?: string) {
  return text?.trim().toLowerCase().replace(/\s+/g, ' ')
}

function throughBusinessDate(today: string) {
  const validatedToday = calendarDate.parse(today)
  return calendarDate.refine((value) => value <= validatedToday, 'Date cannot be in the future')
}

export function financialProfileSchema(today: string) {
  return z.strictObject({
    id: z.literal(profileId),
    openingBalancePaise: paise.optional(),
    balanceDate: throughBusinessDate(today).optional(),
    nextIncomeDate: calendarDate.optional(),
    expectedIncomePaise: paise.optional(),
    reservePaise: paise.optional(),
    dailyEssentialPaise: paise.optional(),
    dailyDiscretionaryPaise: paise.optional(),
    updatedAt: timestamp,
    ledgerUpdatedAt: timestamp.optional(),
  }).refine(
    ({ openingBalancePaise, balanceDate }) =>
      (openingBalancePaise === undefined) === (balanceDate === undefined),
    { message: 'Provide the opening balance and date together', path: ['balanceDate'] },
  )
}

export function transactionFieldsSchema(today: string) {
  return z.strictObject({
    date: throughBusinessDate(today),
    type: z.enum(['income', 'expense', 'refund', 'transfer_in', 'transfer_out']),
    amountPaise: positivePaise,
    description: description.optional(),
    merchant: label.optional(),
    category: label.optional(),
  }).refine(
    (record) => record.description !== undefined || record.category !== undefined,
    { message: 'Provide a description or category', path: ['description'] },
  )
}

export function transactionSchema(today: string) {
  return transactionFieldsSchema(today).safeExtend({
    id: z.uuid(),
    source: z.enum(['manual', 'csv', 'ai_text', 'ai_voice', 'demo']),
    importRowKey: key.optional(),
    sourceRef: key.optional(),
    sourceRefKey: key.optional(),
    originalRowKey: key.optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
  }).refine(
    ({ source, importRowKey, sourceRef, sourceRefKey, originalRowKey }) =>
      source === 'csv' || [importRowKey, sourceRef, sourceRefKey, originalRowKey].every(
        (value) => value === undefined,
      ),
    { message: 'Import provenance belongs only to CSV transactions', path: ['source'] },
  )
}

export const obligationSchema = z.strictObject({
  id: z.uuid(),
  label,
  amountPaise: positivePaise,
  dueDate: calendarDate,
  paymentTransactionId: z.uuid().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
})

export const findingReviewSchema = z.strictObject({
  findingKey: key,
  decision: z.enum(['dismissed', 'avoidable']),
  updatedAt: timestamp,
})

export type FinancialProfile = z.infer<ReturnType<typeof financialProfileSchema>>
export type Transaction = z.infer<ReturnType<typeof transactionSchema>>
export type Obligation = z.infer<typeof obligationSchema>
export type FindingReview = z.infer<typeof findingReviewSchema>

export interface PlanningSnapshot {
  profile: FinancialProfile | null
  transactions: readonly Transaction[]
  obligations: readonly Obligation[]
}
