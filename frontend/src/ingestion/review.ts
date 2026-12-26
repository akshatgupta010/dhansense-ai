import { parseRupees } from '../domain/money'
import { transactionFieldsSchema } from '../domain/records'
import type { Transaction } from '../domain/records'
import type { CsvDraft } from './csv'

export type RowStatus = 'ready' | 'invalid' | 'repeat' | 'conflict' | 'overlap'
type Fields = Pick<Transaction, 'date' | 'type' | 'amountPaise' | 'description' | 'category' | 'merchant'>

export interface ReviewedRow {
  draft: CsvDraft
  status: RowStatus
  reason?: string
  fields?: Fields
  evidence?: string
}

export function selectable(row: ReviewedRow) {
  return row.status === 'ready' || row.status === 'overlap'
}

export function transactionMatchKey(row: Pick<Fields, 'date' | 'type' | 'amountPaise'>) {
  return [row.date, row.type, row.amountPaise].join(':')
}

function normalized(text?: string) {
  return text?.trim().toLowerCase().replace(/\s+/g, ' ')
}

function describeMatch(row: Fields, other: Fields, source: string) {
  const merchant = row.merchant && normalized(row.merchant) === normalized(other.merchant)
  const description = row.description && normalized(row.description) === normalized(other.description)
  const extra = merchant ? ' and merchant' : description ? ' and description' : ''
  return `Same date, type, amount${extra} as ${source}: ${other.description || other.category}.`
}

function validate(draft: CsvDraft, schema: ReturnType<typeof transactionFieldsSchema>): ReviewedRow {
  if (draft.formatError) return { draft, status: 'invalid', reason: draft.formatError }
  const { date, type, amount, description, merchant, category } = draft.fields
  const parsed = parseRupees(amount)
  const result = schema.safeParse({
    date: date.trim(),
    type: type.trim().toLowerCase(),
    amountPaise: parsed.status === 'valid' ? parsed.paise : undefined,
    description: description.trim() || undefined,
    merchant: merchant.trim() || undefined,
    category: category.trim() || undefined,
  })
  if (!result.success) {
    const reasons = result.error.issues.map(({ path, message }) => {
      if (path[0] === 'amountPaise') return 'Enter a positive INR amount with up to two decimal places.'
      if (path[0] === 'type') return 'Choose a supported transaction type.'
      return `${String(path[0])}: ${message}`
    })
    return { draft, status: 'invalid', reason: [...new Set(reasons)].join(' ') }
  }
  return { draft, status: 'ready', fields: result.data }
}

export function reviewCsv(drafts: readonly CsvDraft[], ledger: readonly Transaction[], today: string): ReviewedRow[] {
  const schema = transactionFieldsSchema(today)
  const imported = new Set<string>()
  const references = new Map<string, Transaction>()
  const saved = new Map<string, Transaction[]>()
  for (const row of ledger) {
    if (row.importRowKey) imported.add(row.importRowKey)
    if (row.sourceRefKey) references.set(row.sourceRefKey, row)
    const key = transactionMatchKey(row)
    const group = saved.get(key) ?? []
    group.push(row)
    saved.set(key, group)
  }

  const firstByRef = new Map<string, CsvDraft>()
  const conflicts = new Set<string>()
  for (const draft of drafts) {
    const { sourceRefKey, originalRowKey } = draft.provenance
    if (!sourceRefKey) continue
    const first = firstByRef.get(sourceRefKey)
    if (!first) firstByRef.set(sourceRefKey, draft)
    else if (first.provenance.originalRowKey !== originalRowKey) conflicts.add(sourceRefKey)
  }

  const incoming = new Map<string, ReviewedRow[]>()
  const rows = drafts.map((draft): ReviewedRow => {
    const { importRowKey, sourceRefKey, originalRowKey } = draft.provenance
    if (imported.has(importRowKey)) return { draft, status: 'repeat', reason: 'This file row was already imported.' }
    if (sourceRefKey) {
      const existing = references.get(sourceRefKey)
      if (conflicts.has(sourceRefKey) || (existing && existing.originalRowKey !== originalRowKey)) {
        return { draft, status: 'conflict', reason: 'This source reference has different details. Check the source file.' }
      }
      if (existing) return { draft, status: 'repeat', reason: 'Source reference already imported.' }
      const first = firstByRef.get(sourceRefKey)!
      if (first !== draft) return { draft, status: 'repeat', reason: `Same source record as line ${first.line}.` }
    }
    const row = validate(draft, schema)
    if (row.fields) {
      const key = transactionMatchKey(row.fields)
      const group = incoming.get(key) ?? []
      group.push(row)
      incoming.set(key, group)
    }
    return row
  })

  // Compare whole groups in linear time, including files with many identical payments.
  for (const [key, group] of incoming) {
    const matches = saved.get(key) ?? []
    if (matches.length === 0 && group.length === 1) continue
    const evidence = JSON.stringify({
      saved: matches.map(({ id, updatedAt }) => [id, updatedAt]),
      incoming: group.map(({ draft }) => [draft.line, draft.fields]),
    })
    for (const row of group) {
      const other = group[0] === row ? group[1] : group[0]
      const existing = matches[0]
      row.status = 'overlap'
      row.evidence = evidence
      const reasons: string[] = []
      if (existing) {
        const source = existing.source === 'csv' ? 'CSV' : existing.source.replace('_', ' ')
        reasons.push(describeMatch(row.fields!, existing, `a saved ${source} entry`))
      }
      if (other) reasons.push(describeMatch(row.fields!, other.fields!, `line ${other.draft.line}`))
      const additional = Math.max(0, matches.length - 1) + Math.max(0, group.length - 2)
      if (additional) reasons.push(`Additional matches: ${additional}.`)
      row.reason = reasons.join(' ')
    }
  }
  return rows
}
