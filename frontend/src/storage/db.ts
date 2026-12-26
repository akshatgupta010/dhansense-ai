import Dexie from 'dexie'
import type { EntityTable } from 'dexie'
import { indiaBusinessDate } from '../domain/dates'
import { calculateLedger, openingChanged } from '../domain/ledger'
import { financialProfileSchema, profileId, transactionSchema } from '../domain/records'
import type { FinancialProfile, FindingReview, Obligation, Transaction } from '../domain/records'

const databaseNames = {
  personal: 'dhansense-personal',
  demo: 'dhansense-demo',
}

export type Dataset = keyof typeof databaseNames

export type ProfileInput = Omit<FinancialProfile, 'id' | 'updatedAt' | 'ledgerUpdatedAt'>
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

export function createFinancialStorage(dataset: Dataset) {
  const db = new FinancialDatabase(dataset)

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

  async function changeTransaction(previous: Transaction | null, input: TransactionInput | null) {
    await db.transaction('rw', db.transactions, db.profile, db.obligations, async () => {
      const today = indiaBusinessDate(new Date())
      const profile = await db.profile.get(profileId)
      const updatedAt = revision(profile?.updatedAt)
      const current = previous ? await db.transactions.get(previous.id) : undefined
      if (previous && current?.updatedAt !== previous.updatedAt) throw new StaleRecordError()

      if (input) {
        const { date, type, amountPaise, description, category, merchant } = input
        const row = transactionSchema(today).parse({
          ...current,
          id: current?.id ?? crypto.randomUUID(),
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
          await db.obligations.update(linked.id, { paymentTransactionId: undefined, updatedAt })
        }
      }

      // Abort the entire transaction, including link repairs, on overflow.
      calculateLedger(profile ?? null, await db.transactions.toArray(), today)
      await db.profile.put({ ...profile, id: profileId, updatedAt, ledgerUpdatedAt: updatedAt })
    })
  }

  return {
    saveProfile,
    addTransaction(input: TransactionInput) {
      return changeTransaction(null, input)
    },
    editTransaction(previous: Transaction, input: TransactionInput) {
      return changeTransaction(previous, input)
    },
    deleteTransaction(previous: Transaction) {
      return changeTransaction(previous, null)
    },
    readSnapshot(): Promise<FinancialSnapshot> {
      return db.transaction('r', [db.profile, db.transactions, db.obligations, db.reviews], async () => {
        const [profile, transactions, obligations, reviews] = await Promise.all([
          db.profile.get(profileId),
          db.transactions.toArray(),
          db.obligations.toArray(),
          db.reviews.toArray(),
        ])

        return { profile: profile ?? null, transactions, obligations, reviews }
      })
    },
    close() {
      db.close()
    },
  }
}
