import Dexie, { liveQuery } from 'dexie'
import type { EntityTable } from 'dexie'
import { indiaBusinessDate } from '../domain/dates'
import { calculateLedger, openingChanged } from '../domain/ledger'
import { calculateMoneyLeak } from '../domain/moneyLeak'
import type { LeakFinding } from '../domain/moneyLeak'
import { matchesPayment } from '../domain/obligations'
import { financialProfileSchema, findingReviewSchema, obligationSchema, profileId, transactionSchema } from '../domain/records'
import type { FinancialProfile, FindingReview, Obligation, Transaction } from '../domain/records'
import { reviewCsv, selectable } from '../ingestion/review'
import type { ReviewedRow } from '../ingestion/review'
import { exportSnapshot, readBackup, summarize, validateBackup } from './backup'
import { sampleBackup } from './sample'

const databaseNames = {
  personal: 'dhansense-personal',
  demo: 'dhansense-demo',
}

export type Dataset = keyof typeof databaseNames

export type ProfileInput = Omit<FinancialProfile, 'id' | 'updatedAt' | 'ledgerUpdatedAt'>
export type ObligationInput = Pick<Obligation, 'label' | 'amountPaise' | 'dueDate'>
export type Settlement =
  | { kind: 'existing'; expense: Transaction }
  | { kind: 'new'; date: string; description: string }
export type TransactionInput = Pick<Transaction,
  'amountPaise' | 'type' | 'date' | 'description' | 'category' | 'merchant'
>

export class StaleRecordError extends Error {
  constructor() {
    super('These records changed in another tab. Close this form and refresh before trying again.')
  }
}

// Ensure two commits in the same millisecond still have distinct versions.
function revision(previous?: string) {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString()
}

export interface FinancialSnapshot {
  profile: FinancialProfile | null
  transactions: Transaction[]
  obligations: Obligation[]
  reviews: FindingReview[]
}

class FinancialDatabase extends Dexie {
  declare profile: EntityTable<FinancialProfile, 'id'>
  declare transactions: EntityTable<Transaction, 'id'>
  declare obligations: EntityTable<Obligation, 'id'>
  declare reviews: EntityTable<FindingReview, 'findingKey'>

  constructor(dataset: Dataset) {
    super(databaseNames[dataset])
    this.version(1).stores({
      profile: 'id',
      transactions: 'id, date, &importRowKey, &sourceRefKey',
      obligations: 'id, dueDate, &paymentTransactionId',
      reviews: 'findingKey',
    })
  }
}

export function createFinancialStorage(dataset: Dataset, options: { seedDemo?: boolean } = {}) {
  const db = new FinancialDatabase(dataset)

  async function insertSnapshot(data: FinancialSnapshot) {
    if (data.profile) await db.profile.add(data.profile)
    await db.transactions.bulkAdd(data.transactions)
    await db.obligations.bulkAdd(data.obligations)
    await db.reviews.bulkAdd(data.reviews)
  }

  if (dataset === 'demo' && options.seedDemo) {
    // Dexie runs populate in the first creation transaction, not after a clear.
    db.on('populate', () => insertSnapshot(sampleBackup().data))
  }

  async function saveProfile(
    input: ProfileInput,
    expected: FinancialProfile | null,
    confirmedSnapshot?: readonly Transaction[],
  ) {
    await db.transaction('rw', db.profile, db.transactions, async () => {
      const current = await db.profile.get(profileId)
      if (current?.updatedAt !== expected?.updatedAt) throw new StaleRecordError()
      const today = indiaBusinessDate(new Date())
      const changed = openingChanged(current ?? null, input)
      const updatedAt = revision(current?.updatedAt)
      const profile = financialProfileSchema(today).parse({
        ...input,
        id: profileId,
        updatedAt,
        ledgerUpdatedAt: changed ? updatedAt : current?.ledgerUpdatedAt,
      })
      if (changed) {
        const rows = await db.transactions.toArray()
        if (current?.balanceDate) {
          if (!confirmedSnapshot || !profile.balanceDate) {
            throw new Error('Confirm the new opening balance and date first.')
          }
          const versions = new Map(confirmedSnapshot.map((row) => [row.id, row.updatedAt]))
          if (versions.size !== rows.length || rows.some((row) => versions.get(row.id) !== row.updatedAt)) {
            throw new StaleRecordError()
          }
        }
        calculateLedger(profile, rows, today)
      }
      await db.profile.put(profile)
    })
  }

  function changeTransaction(previous: Transaction | null, input: TransactionInput | null) {
    return db.transaction('rw', db.transactions, db.profile, db.obligations, async () => {
      const today = indiaBusinessDate(new Date())
      const profile = await db.profile.get(profileId)
      const updatedAt = revision(profile?.updatedAt)
      const current = previous ? await db.transactions.get(previous.id) : undefined
      if (previous && current?.updatedAt !== previous.updatedAt) throw new StaleRecordError()
      const id = current?.id ?? crypto.randomUUID()

      if (input) {
        const { date, type, amountPaise, description, category, merchant } = input
        const row = transactionSchema(today).parse({
          ...current,
          id,
          createdAt: current?.createdAt ?? updatedAt,
          updatedAt,
          source: current?.source ?? 'manual',
          date, type, amountPaise, description, category, merchant,
        })
        if (current) await db.transactions.put(row)
        else await db.transactions.add(row)
      } else if (current) {
        await db.transactions.delete(current.id)
      }

      if (current) {
        const linked = await db.obligations.where('paymentTransactionId').equals(current.id).first()
        if (linked && (input?.type !== 'expense' || input.amountPaise !== linked.amountPaise)) {
          await db.obligations.update(linked.id, {
            paymentTransactionId: undefined,
            updatedAt: revision(linked.updatedAt),
          })
        }
      }

      // Abort the entire transaction, including link repairs, on overflow.
      calculateLedger(profile ?? null, await db.transactions.toArray(), today)
      await db.profile.put({ ...profile, id: profileId, updatedAt, ledgerUpdatedAt: updatedAt })
      return id
    })
  }

  async function importCsv(preview: readonly ReviewedRow[], selected: ReadonlySet<string>) {
    const approved = new Set(selected)
    if (approved.size === 0) throw new Error('Select at least one transaction.')
    return db.transaction('rw', db.profile, db.transactions, async () => {
      const today = indiaBusinessDate(new Date())
      const profile = await db.profile.get(profileId)
      const existing = await db.transactions.toArray()
      const updatedAt = revision(profile?.updatedAt)
      const schema = transactionSchema(today)
      const checked = reviewCsv(preview.map((row) => row.draft), existing, today)
      const batch: Transaction[] = []
      for (const [index, row] of checked.entries()) {
        const { provenance } = row.draft
        if (!approved.has(provenance.importRowKey)) continue
        const previous = preview[index]
        if (!selectable(row) || row.status !== previous.status || row.evidence !== previous.evidence) {
          throw new StaleRecordError()
        }
        batch.push(schema.parse({
          ...row.fields, ...provenance, source: 'csv', id: crypto.randomUUID(),
          createdAt: updatedAt, updatedAt,
        }))
      }
      if (batch.length !== approved.size) throw new StaleRecordError()
      calculateLedger(profile ?? null, [...existing, ...batch], today)
      await db.transactions.bulkAdd(batch)
      await db.profile.put({ ...profile, id: profileId, updatedAt, ledgerUpdatedAt: updatedAt })
      return { saved: batch.length, skipped: preview.length - batch.length }
    })
  }

  async function currentObligation(previous: Obligation) {
    const bill = await db.obligations.get(previous.id)
    if (!bill || bill.updatedAt !== previous.updatedAt) throw new StaleRecordError()
    return bill
  }

  async function hasValidPayment(bill: Obligation) {
    if (!bill.paymentTransactionId) return false
    const expense = await db.transactions.get(bill.paymentTransactionId)
    return expense !== undefined && matchesPayment(bill, expense, indiaBusinessDate(new Date()))
  }

  async function saveObligation(previous: Obligation | null, input: ObligationInput) {
    await db.transaction('rw', db.obligations, db.transactions, async () => {
      const current = previous ? await currentObligation(previous) : null
      const updatedAt = revision(current?.updatedAt)
      const bill = obligationSchema.parse({
        id: current?.id ?? crypto.randomUUID(),
        createdAt: current?.createdAt ?? updatedAt,
        updatedAt,
        label: input.label.trim(),
        amountPaise: input.amountPaise,
        dueDate: input.dueDate,
      })
      if (current && current.amountPaise === bill.amountPaise && await hasValidPayment(current)) {
        bill.paymentTransactionId = current.paymentTransactionId
      }
      if (current) await db.obligations.put(bill)
      else await db.obligations.add(bill)
    })
  }

  async function deleteObligation(previous: Obligation) {
    await db.transaction('rw', db.obligations, async () => {
      const bill = await currentObligation(previous)
      await db.obligations.delete(bill.id)
    })
  }

  async function settleObligation(previous: Obligation, payment: Settlement) {
    await db.transaction('rw', db.obligations, db.transactions, db.profile, async () => {
      const bill = await currentObligation(previous)
      if (await hasValidPayment(bill)) throw new StaleRecordError()

      let paymentTransactionId: string
      if (payment.kind === 'existing') {
        const expense = await db.transactions.get(payment.expense.id)
        if (!expense || expense.updatedAt !== payment.expense.updatedAt) throw new StaleRecordError()
        const today = indiaBusinessDate(new Date())
        if (!matchesPayment(bill, expense, today)) {
          throw new RangeError('Choose a completed expense for the exact bill amount.')
        }
        const linked = await db.obligations.where('paymentTransactionId').equals(expense.id).first()
        if (linked) throw new StaleRecordError()
        paymentTransactionId = expense.id
      } else {
        // Dexie nests this ledger write in the settlement transaction. Both commit or neither does.
        paymentTransactionId = await changeTransaction(null, {
          type: 'expense',
          amountPaise: bill.amountPaise,
          date: payment.date,
          description: payment.description.trim(),
        })
      }
      await db.obligations.update(bill.id, { paymentTransactionId, updatedAt: revision(bill.updatedAt) })
    })
  }

  async function addAiTransactions(drafts: readonly TransactionInput[], source: 'ai_text' | 'ai_voice') {
    if (drafts.length === 0) throw new Error('Select at least one transaction draft.')
    return db.transaction('rw', db.profile, db.transactions, async () => {
      const today = indiaBusinessDate(new Date())
      const profile = await db.profile.get(profileId)
      const existing = await db.transactions.toArray()
      const updatedAt = revision(profile?.updatedAt)
      const schema = transactionSchema(today)
      const batch: Transaction[] = drafts.map((draft) =>
        schema.parse({
          date: draft.date,
          type: draft.type,
          amountPaise: draft.amountPaise,
          description: draft.description,
          category: draft.category,
          merchant: draft.merchant,
          source,
          id: crypto.randomUUID(),
          createdAt: updatedAt,
          updatedAt,
        }),
      )
      calculateLedger(profile ?? null, [...existing, ...batch], today)
      await db.transactions.bulkAdd(batch)
      await db.profile.put({ ...profile, id: profileId, updatedAt, ledgerUpdatedAt: updatedAt })
      return batch.length
    })
  }

  async function saveFindingReview(
    { findingKey, reviewUpdatedAt }: Pick<LeakFinding, 'findingKey' | 'reviewUpdatedAt'>,
    decision: FindingReview['decision'] | null,
  ) {
    await db.transaction('rw', db.transactions, db.reviews, async () => {
      const [transactions, previous] = await Promise.all([
        db.transactions.toArray(),
        db.reviews.get(findingKey),
      ])
      if ((previous?.updatedAt ?? null) !== reviewUpdatedAt) throw new StaleRecordError()
      const history = { transactions, reviews: previous ? [previous] : [] }
      const { findings } = calculateMoneyLeak(history, indiaBusinessDate(new Date()))
      const current = findings.find(item => item.findingKey === findingKey)
      if (!current) throw new StaleRecordError()
      if (decision === null) {
        await db.reviews.delete(findingKey)
        return
      }
      if (decision === 'avoidable' && current.kind !== 'monthly') {
        throw new RangeError('Only possible monthly charges can be marked avoidable.')
      }
      await db.reviews.put(findingReviewSchema.parse({
        findingKey, decision, updatedAt: revision(previous?.updatedAt),
      }))
    })
  }

  const stores = [db.profile, db.transactions, db.obligations, db.reviews]

  async function readStores(): Promise<FinancialSnapshot> {
    const [profile, transactions, obligations, reviews] = await Promise.all([
      db.profile.get(profileId),
      db.transactions.toArray(),
      db.obligations.toArray(),
      db.reviews.toArray(),
    ])
    return { profile: profile ?? null, transactions, obligations, reviews }
  }

  function readSnapshot() {
    return db.transaction('r', stores, readStores)
  }

  // Keep the approved records private; the UI receives counts and a bound confirmation.
  async function prepareChange(backup: Awaited<ReturnType<typeof readBackup>> | null) {
    const current = await readSnapshot()
    // Both snapshots come from primary-key ordered table reads, not UI sorting.
    const expected = JSON.stringify(current)
    return {
      current: summarize(current),
      incoming: backup ? summarize(backup.data) : null,
      exportedAt: backup?.exportedAt,
      async confirm() {
        await db.transaction('rw', stores, async () => {
          if (JSON.stringify(await readStores()) !== expected) throw new StaleRecordError()
          const data = backup && validateBackup(backup, dataset).data
          await Promise.all(stores.map(store => store.clear()))
          if (data) await insertSnapshot(data)
        })
      },
    }
  }

  return {
    dataset,
    async exportBackup() {
      return exportSnapshot(dataset, await readSnapshot())
    },
    async previewRestore(file: Blob) {
      return prepareChange(await readBackup(file, dataset))
    },
    previewClear: () => prepareChange(null),
    async previewSampleReset() {
      if (dataset !== 'demo') throw new RangeError('Sample data cannot replace personal records.')
      return prepareChange(sampleBackup())
    },
    importCsv,
    addAiTransactions,
    readSnapshot,
    snapshots: liveQuery(readSnapshot),
    saveFindingReview,
    saveProfile,
    saveObligation,
    deleteObligation,
    settleObligation,
    async addTransaction(input: TransactionInput) {
      await changeTransaction(null, input)
    },
    async editTransaction(previous: Transaction, input: TransactionInput) {
      await changeTransaction(previous, input)
    },
    async deleteTransaction(previous: Transaction) {
      await changeTransaction(previous, null)
    },
    close() {
      db.close()
    },
  }
}
