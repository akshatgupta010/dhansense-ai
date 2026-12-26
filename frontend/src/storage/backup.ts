import { z } from 'zod'
import { indiaBusinessDate } from '../domain/dates'
import { calculateLedger } from '../domain/ledger'
import { matchesPayment } from '../domain/obligations'
import { financialProfileSchema, findingReviewSchema, obligationSchema, transactionSchema } from '../domain/records'
import type { Dataset, FinancialSnapshot } from './db'

const envelope = z.strictObject({
  format: z.literal('dhansense-backup'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  dataset: z.enum(['personal', 'demo']),
  data: z.unknown(),
})

function checkSize(bytes: number) {
  if (bytes > 10 * 1024 * 1024) throw new RangeError('Backups cannot exceed 10 MiB.')
}

function checkUnique(keys: (string | undefined)[], label: string) {
  const seen = new Set<string>()
  for (const key of keys) {
    if (key === undefined) continue
    if (seen.has(key)) throw new RangeError(`Duplicate ${label} in backup.`)
    seen.add(key)
  }
}

export function validateBackup(input: unknown, dataset: Dataset) {
  const header = envelope.safeParse(input)
  if (!header.success) {
    if (header.error.issues.some(issue => issue.path[0] === 'version')) {
      throw new RangeError('Unsupported backup version. Select a version 1 DhanSense backup.')
    }
    throw new RangeError('Invalid DhanSense backup format.')
  }
  if (header.data.dataset !== dataset) throw new RangeError(`Select a backup for the ${dataset} dataset.`)

  const today = indiaBusinessDate(new Date())
  const records = z.strictObject({
    profile: financialProfileSchema(today).nullable(),
    transactions: z.array(transactionSchema(today)),
    obligations: z.array(obligationSchema),
    reviews: z.array(findingReviewSchema),
  }).safeParse(header.data.data)
  if (!records.success) {
    const path = records.error.issues[0].path.join('.') || 'data'
    throw new RangeError(`Invalid backup record at ${path}.`)
  }
  const { profile, transactions, obligations, reviews } = records.data
  checkUnique(transactions.map(row => row.id), 'transaction ID')
  checkUnique(transactions.map(row => row.importRowKey), 'CSV import key')
  checkUnique(transactions.map(row => row.sourceRefKey), 'scoped reference')
  checkUnique(obligations.map(row => row.id), 'bill ID')
  checkUnique(obligations.map(row => row.paymentTransactionId), 'bill payment')
  checkUnique(reviews.map(row => row.findingKey), 'review key')

  const byId = new Map(transactions.map(row => [row.id, row]))
  for (const bill of obligations) {
    if (!bill.paymentTransactionId) continue
    const payment = byId.get(bill.paymentTransactionId)
    if (!payment || !matchesPayment(bill, payment, today)) {
      throw new RangeError('A paid bill has a missing or mismatched expense.')
    }
  }
  calculateLedger(profile, transactions, today)
  return { ...header.data, data: records.data }
}

export function exportSnapshot(dataset: Dataset, data: FinancialSnapshot) {
  const backup = validateBackup({
    format: 'dhansense-backup', version: 1, exportedAt: new Date().toISOString(), dataset, data,
  }, dataset)
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
  checkSize(blob.size)
  return blob
}

export async function readBackup(file: Blob, dataset: Dataset) {
  checkSize(file.size)
  const bytes = await file.arrayBuffer()
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new RangeError('Select a valid UTF-8 JSON backup.')
  }
  return validateBackup(input, dataset)
}

export function summarize(data: FinancialSnapshot) {
  return {
    profile: data.profile !== null,
    transactions: data.transactions.length,
    bills: data.obligations.length,
    reviews: data.reviews.length,
  }
}
