import Dexie from 'dexie'
import type { EntityTable } from 'dexie'
import { profileId } from '../domain/records'
import type { FinancialProfile, FindingReview, Obligation, Transaction } from '../domain/records'

const databaseNames = {
  personal: 'dhansense-personal',
  demo: 'dhansense-demo',
}

export type Dataset = keyof typeof databaseNames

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

  return {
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
