import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createFinancialStorage } from '../src/storage/db'
import type { Dataset } from '../src/storage/db'

const databases: Record<Dataset, string> = {
  personal: 'dhansense-personal',
  demo: 'dhansense-demo',
}
const closeConnections: (() => void)[] = []
const updatedAt = '2026-12-25T18:30:00.000Z'
const transaction = {
  id: 'b87a5dad-9e54-4bea-b97a-82227d312422',
  date: '2026-12-26',
  type: 'expense',
  amountPaise: 49950,
  description: 'Books',
  source: 'demo',
  createdAt: updatedAt,
  updatedAt,
}
const bill = {
  id: 'fc04eefb-49a5-430a-a28b-4d1efd568b9b',
  label: 'Books',
  amountPaise: transaction.amountPaise,
  dueDate: '2026-12-27',
  createdAt: updatedAt,
  updatedAt,
}
const anotherId = 'c599c399-d843-4c85-8bfd-ebe34b5d0de1'

function openStorage(dataset: Dataset) {
  const storage = createFinancialStorage(dataset)
  closeConnections.push(storage.close)
  return storage
}

async function openFixtureWriter(dataset: Dataset) {
  // Open the schema created by the production storage, not a copy in the tests.
  const db = new Dexie(databases[dataset])
  closeConnections.push(() => db.close())
  return db.open()
}

afterEach(async () => {
  for (const close of closeConnections.splice(0)) close()
  await Promise.all(Object.values(databases).map((name) => Dexie.delete(name)))
})

describe('financial storage v1', () => {
  it('opens an empty dataset, persists all four record types, and isolates demo from personal', async () => {
    const demo = openStorage('demo')
    const empty = { profile: null, transactions: [], obligations: [], reviews: [] }
    expect(await demo.readSnapshot()).toEqual(empty)
    const writer = await openFixtureWriter('demo')

    const profile = { id: 'profile', balanceDate: transaction.date, openingBalancePaise: 100000, updatedAt }
    const review = { findingKey: 'monthly-books', decision: 'avoidable', updatedAt }
    await writer.table('profile').add(profile)
    await writer.table('transactions').add(transaction)
    await writer.table('obligations').add(bill)
    await writer.table('reviews').add(review)
    writer.close()
    demo.close()

    expect(await openStorage('demo').readSnapshot()).toEqual({
      profile, transactions: [transaction], obligations: [bill], reviews: [review],
    })
    expect(await openStorage('personal').readSnapshot()).toEqual(empty)
  })

  it('allows repeated missing keys and distinct ledger payments with the same details', async () => {
    const demo = openStorage('demo')
    await demo.readSnapshot()
    const writer = await openFixtureWriter('demo')
    await writer.table('transactions').bulkAdd([transaction, { ...transaction, id: anotherId }])
    await writer.table('obligations').bulkAdd([bill, { ...bill, id: anotherId }])

    const snapshot = await demo.readSnapshot()
    expect(snapshot.transactions).toHaveLength(2)
    expect(snapshot.obligations).toHaveLength(2)
  })

  it.each(['importRowKey', 'sourceRefKey'])('rejects duplicate %s', async (field) => {
    const demo = openStorage('demo')
    await demo.readSnapshot()
    const writer = await openFixtureWriter('demo')
    const imported = { ...transaction, source: 'csv', [field]: 'known-identity' }
    await writer.table('transactions').add(imported)
    await expect(writer.table('transactions').add({ ...imported, id: anotherId }))
      .rejects.toMatchObject({ name: 'ConstraintError' })
    expect((await demo.readSnapshot()).transactions).toEqual([imported])
  })

  it('rejects assigning one expense to two bills', async () => {
    const demo = openStorage('demo')
    await demo.readSnapshot()
    const writer = await openFixtureWriter('demo')
    await writer.table('transactions').add(transaction)
    const paid = { ...bill, paymentTransactionId: transaction.id }
    await writer.table('obligations').add(paid)
    await expect(writer.table('obligations').add({ ...paid, id: anotherId }))
      .rejects.toMatchObject({ name: 'ConstraintError' })
    expect((await demo.readSnapshot()).obligations).toEqual([paid])
  })

  it('rejects a read on a closed connection rather than returning an empty dataset', async () => {
    const storage = openStorage('personal')
    await storage.readSnapshot()
    storage.close()

    await expect(storage.readSnapshot()).rejects.toMatchObject({ name: 'DatabaseClosedError' })
  })
})
