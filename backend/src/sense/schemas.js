import { z } from 'zod'

const indiaDateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    return false
  }
  const instant = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(instant.getTime()) && instant.toISOString().startsWith(value)
}

export function indiaBusinessDate(instant = new Date()) {
  const parts = Object.fromEntries(
    indiaDateFormat.formatToParts(instant).map(({ type, value }) => [type, value]),
  )
  const date = `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`
  if (!isCalendarDate(date)) throw new RangeError('Invalid India business date')
  return date
}

export const responseLanguages = {
  en: 'English', hi: 'Hindi', mr: 'Marathi', ta: 'Tamil', bn: 'Bengali',
  te: 'Telugu', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi', od: 'Odia',
}
const responseLanguage = z.enum(Object.keys(responseLanguages))

export const textRequestSchema = z.strictObject({
  text: z.string().trim().min(1).max(2000),
  language: responseLanguage,
  consent: z.literal(true),
})

export const voiceFieldsSchema = z.strictObject({
  language: responseLanguage,
  consent: z.literal('true'),
})

export const transactionTypes = ['income', 'expense', 'refund', 'transfer_in', 'transfer_out']
export const missingFieldKeys = ['amount', 'date', 'type', 'description_or_category', 'topic']
export const explanationTopics = {
  runway: ['cash_projection', 'daily_allowance'],
  available_funds: ['remaining_headroom', 'allocation_breakdown'],
}

const optionalTrimmed = (max) => z.string().trim().min(1).max(max).optional()

export const transactionDraftSchema = z.strictObject({
  date: z.string().refine(isCalendarDate, 'Expected YYYY-MM-DD calendar date'),
  type: z.enum(transactionTypes),
  amountPaise: z.number().int().positive().refine(Number.isSafeInteger, 'Unsafe amount'),
  description: optionalTrimmed(200),
  merchant: optionalTrimmed(80),
  category: optionalTrimmed(80),
}).refine(
  (draft) => draft.description !== undefined || draft.category !== undefined,
  { message: 'Provide a description or category', path: ['description'] },
)

const addTransactionsSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('add_transactions'),
  drafts: z.array(transactionDraftSchema).min(1).max(10),
})

const evaluatePurchaseSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('evaluate_purchase'),
  amountPaise: z.number().int().positive().refine(Number.isSafeInteger, 'Unsafe amount'),
})

const explainFinancesSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('explain_finances'),
  topic: z.enum(['runway', 'available_funds']),
  focus: z.enum(['cash_projection', 'daily_allowance', 'remaining_headroom', 'allocation_breakdown']).optional(),
}).refine(
  ({ topic, focus }) => focus === undefined || explanationTopics[topic].includes(focus),
  { message: 'Invalid focus for topic', path: ['focus'] },
)

const needsClarificationSchema = z.strictObject({
  status: z.literal('needs_clarification'),
  missingFields: z.array(z.enum(missingFieldKeys)).min(1).max(5),
})

const unsupportedSchema = z.strictObject({
  status: z.literal('unsupported'),
})

export const senseResultSchema = z.union([
  addTransactionsSchema,
  evaluatePurchaseSchema,
  explainFinancesSchema,
  needsClarificationSchema,
  unsupportedSchema,
])

// Remove null placeholders produced by strict JSON Schema output before Zod validation.
export function normalizeModelResult(raw, today) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  if (raw.status !== 'recognized') {
    if (raw.status === 'needs_clarification') {
      const fields = Array.isArray(raw.missingFields) ? [...new Set(raw.missingFields)] : raw.missingFields
      return { status: 'needs_clarification', missingFields: fields }
    }
    return { status: raw.status }
  }

  if (raw.intent === 'add_transactions') {
    const drafts = Array.isArray(raw.drafts)
      ? raw.drafts.map((draft) => {
          if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return draft
          const date = typeof draft.date === 'string' && draft.date.trim().toLowerCase() === 'today'
            ? today
            : draft.date
          const clean = { date, type: draft.type, amountPaise: draft.amountPaise }
          if (draft.description !== null && draft.description !== undefined && String(draft.description).trim() !== '') {
            clean.description = String(draft.description).trim()
          }
          if (draft.merchant !== null && draft.merchant !== undefined && String(draft.merchant).trim() !== '') {
            clean.merchant = String(draft.merchant).trim()
          }
          if (draft.category !== null && draft.category !== undefined && String(draft.category).trim() !== '') {
            clean.category = String(draft.category).trim()
          }
          return clean
        })
      : raw.drafts
    return { status: 'recognized', intent: 'add_transactions', drafts }
  }

  if (raw.intent === 'evaluate_purchase') {
    return { status: 'recognized', intent: 'evaluate_purchase', amountPaise: raw.amountPaise }
  }

  if (raw.intent === 'explain_finances') {
    const clean = { status: 'recognized', intent: 'explain_finances', topic: raw.topic }
    if (raw.focus !== null && raw.focus !== undefined && raw.focus !== '') {
      clean.focus = raw.focus
    }
    return clean
  }

  return raw
}

// Flat JSON schema accepted by Sarvam Chat Completions v2 structured output.
export const sarvamResponseJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'intent', 'drafts', 'amountPaise', 'topic', 'focus', 'missingFields'],
  properties: {
    status: {
      type: 'string',
      enum: ['recognized', 'needs_clarification', 'unsupported'],
    },
    intent: {
      type: ['string', 'null'],
      enum: ['add_transactions', 'evaluate_purchase', 'explain_finances', null],
    },
    drafts: {
      type: ['array', 'null'],
      maxItems: 10,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'type', 'amountPaise', 'description', 'merchant', 'category'],
        properties: {
          date: { type: 'string' },
          type: { type: 'string', enum: transactionTypes },
          amountPaise: { type: 'integer', minimum: 1 },
          description: { type: ['string', 'null'] },
          merchant: { type: ['string', 'null'] },
          category: { type: ['string', 'null'] },
        },
      },
    },
    amountPaise: { type: ['integer', 'null'], minimum: 1 },
    topic: { type: ['string', 'null'], enum: ['runway', 'available_funds', null] },
    focus: {
      type: ['string', 'null'],
      enum: ['cash_projection', 'daily_allowance', 'remaining_headroom', 'allocation_breakdown', null],
    },
    missingFields: {
      type: ['array', 'null'],
      items: { type: 'string', enum: missingFieldKeys },
    },
  },
}
