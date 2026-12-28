import { z } from 'zod'
import { isCalendarDate } from '../domain/dates'

import type { SenseLanguage } from './languages'
export type { SenseLanguage } from './languages'

const transactionTypeSchema = z.enum(['income', 'expense', 'refund', 'transfer_in', 'transfer_out'])
export const transactionTypes = transactionTypeSchema.options

export const senseDraftSchema = z.strictObject({
  date: z.string().refine(isCalendarDate, 'Expected YYYY-MM-DD'),
  type: transactionTypeSchema,
  amountPaise: z.number().int().positive().refine(Number.isSafeInteger),
  description: z.string().trim().min(1).max(200).optional(),
  merchant: z.string().trim().min(1).max(80).optional(),
  category: z.string().trim().min(1).max(80).optional(),
}).refine((draft) => draft.description !== undefined || draft.category !== undefined)

const addTransactionsSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('add_transactions'),
  drafts: z.array(senseDraftSchema).min(1).max(10),
  transcript: z.string().trim().min(1).max(2000).optional(),
})

const evaluatePurchaseSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('evaluate_purchase'),
  amountPaise: z.number().int().positive().refine(Number.isSafeInteger),
  transcript: z.string().trim().min(1).max(2000).optional(),
})

const explainFinancesSchema = z.strictObject({
  status: z.literal('recognized'),
  intent: z.literal('explain_finances'),
  topic: z.enum(['runway', 'available_funds']),
  focus: z.enum(['cash_projection', 'daily_allowance', 'remaining_headroom', 'allocation_breakdown']).optional(),
  transcript: z.string().trim().min(1).max(2000).optional(),
}).refine(({ topic, focus }) => !focus || (topic === 'runway'
  ? focus === 'cash_projection' || focus === 'daily_allowance'
  : focus === 'remaining_headroom' || focus === 'allocation_breakdown'))

const needsClarificationSchema = z.strictObject({
  status: z.literal('needs_clarification'),
  missingFields: z.array(z.enum(['amount', 'date', 'type', 'description_or_category', 'topic'])).min(1).max(5),
  transcript: z.string().trim().min(1).max(2000).optional(),
})

const unsupportedSchema = z.strictObject({
  status: z.literal('unsupported'),
  transcript: z.string().trim().min(1).max(2000).optional(),
})

const senseResponseSchema = z.strictObject({
  data: z.union([
    addTransactionsSchema,
    evaluatePurchaseSchema,
    explainFinancesSchema,
    needsClarificationSchema,
    unsupportedSchema,
  ]),
  requestId: z.string().min(1),
})

const senseErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    fields: z.array(z.object({ path: z.string(), code: z.string() })).optional(),
  }),
  requestId: z.string().optional(),
})

export type SenseDraft = z.infer<typeof senseDraftSchema>
export type SenseResult = z.infer<typeof senseResponseSchema>['data']

export class SenseApiError extends Error {
  code: string
  requestId?: string
  constructor(code: string, message: string, requestId?: string) {
    super(message)
    this.code = code
    this.requestId = requestId
  }
}

function apiBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim()
  if (import.meta.env.PROD && !configured) {
    throw new SenseApiError('AI_DISABLED', 'Sense AI is disabled.')
  }
  return (configured || 'http://localhost:5000').replace(/\/+$/, '')
}

async function parseResponse(response: Response): Promise<SenseResult> {
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new SenseApiError('AI_INVALID_RESPONSE', 'Received an unreadable response from the AI gateway.')
  }

  if (!response.ok) {
    const parsedError = senseErrorSchema.safeParse(payload)
    if (parsedError.success) {
      throw new SenseApiError(
        parsedError.data.error.code,
        parsedError.data.error.message,
        parsedError.data.requestId,
      )
    }
    throw new SenseApiError('AI_UNAVAILABLE', 'Sense AI is unavailable right now. Use manual entry or local tools.')
  }

  const parsed = senseResponseSchema.safeParse(payload)
  if (!parsed.success) {
    throw new SenseApiError('AI_INVALID_RESPONSE', 'AI response failed local safety validation.')
  }
  return parsed.data.data
}

export async function submitSenseText(text: string, language: SenseLanguage): Promise<SenseResult> {
  const base = apiBaseUrl()
  let response: Response
  try {
    response = await fetch(`${base}/api/v1/sense/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.trim(), language, consent: true }),
    })
  } catch {
    throw new SenseApiError('AI_UNAVAILABLE', 'Could not reach the backend gateway. Check that the server is running.')
  }
  return parseResponse(response)
}

export async function submitSenseVoice(wavBlob: Blob, language: SenseLanguage, spokenLanguage?: SenseLanguage): Promise<SenseResult> {
  const base = apiBaseUrl()
  const form = new FormData()
  form.append('audio', wavBlob, 'recording.wav')
  form.append('language', language)
  if (spokenLanguage) form.append('spokenLanguage', spokenLanguage)
  form.append('consent', 'true')

  let response: Response
  try {
    response = await fetch(`${base}/api/v1/sense/voice`, {
      method: 'POST',
      body: form,
    })
  } catch {
    throw new SenseApiError('AI_UNAVAILABLE', 'Could not reach the backend gateway. Check that the server is running.')
  }
  return parseResponse(response)
}
