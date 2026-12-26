import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createFinancialStorage, StaleRecordError } from '../src/storage/db'
import { calculateLedger } from '../src/domain/ledger'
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
const opening = { balanceDate: '2025-12-20', openingBalancePaise: 500000 }
const expense = { type: 'expense', date: '2025-12-21', amountPaise: 50000, description: 'Books' } as const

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

describe('ledger writes', () => {
  it('reopens a saved profile and ledger after add/edit/delete and distinguishes blank from zero', async () => {
    const db = openStorage('personal')
    await db.saveProfile({ ...opening, dailyEssentialPaise: 0 }, null)
    await db.addTransaction(expense)
    const saved = await db.readSnapshot()
    expect(saved.profile?.dailyEssentialPaise).toBe(0)
    expect(saved.profile?.dailyDiscretionaryPaise).toBeUndefined()
    await db.editTransaction(saved.transactions[0], { ...expense, amountPaise: 30000 })
    db.close()

    const reopened = openStorage('personal')
    const edited = await reopened.readSnapshot()
    expect(edited.transactions[0].id).toBe(saved.transactions[0].id)
    expect(edited.transactions[0].createdAt).toBe(saved.transactions[0].createdAt)
    expect(calculateLedger(edited.profile, edited.transactions, expense.date).balancePaise).toBe(470000)
    await reopened.deleteTransaction(edited.transactions[0])
    const after = await reopened.readSnapshot()
    expect(after.transactions).toEqual([])
    expect(after.profile?.ledgerUpdatedAt).not.toBe(edited.profile?.ledgerUpdatedAt)
  })

  it('keeps planning changes separate from ledger freshness and requires reconciliation', async () => {
    const db = openStorage('personal')
    await db.saveProfile(opening, null)
    const first = await db.readSnapshot()
    await db.saveProfile({ ...opening, expectedIncomePaise: 800000, reservePaise: 100000 }, first.profile)
    const second = await db.readSnapshot()
    expect(second.profile?.ledgerUpdatedAt).toBe(first.profile?.ledgerUpdatedAt)
    expect(calculateLedger(second.profile, [], expense.date).balancePaise).toBe(500000)
    const replacement = { ...opening, openingBalancePaise: 0 }
    await expect(db.saveProfile(replacement, second.profile)).rejects.toThrow(/Confirm/)
    expect(await db.readSnapshot()).toEqual(second)
    await db.saveProfile(replacement, second.profile, second.transactions)
    const after = await db.readSnapshot()
    expect(after.profile?.openingBalancePaise).toBe(0)
    expect(after.transactions).toEqual([])
  })

  it('rejects stale previews, stale edits and stale deletes across two connections', async () => {
    const first = openStorage('personal')
    const second = openStorage('personal')
    await first.saveProfile(opening, null)
    await first.addTransaction(expense)
    const preview = await first.readSnapshot()
    await second.editTransaction(preview.transactions[0], { ...expense, amountPaise: 60000 })
    await expect(first.saveProfile({ ...opening, openingBalancePaise: 100 }, preview.profile, preview.transactions))
      .rejects.toBeInstanceOf(StaleRecordError)
    await expect(first.deleteTransaction(preview.transactions[0])).rejects.toBeInstanceOf(StaleRecordError)
    const latest = await first.readSnapshot()
    await second.deleteTransaction(latest.transactions[0])
    await expect(first.editTransaction(latest.transactions[0], expense)).rejects.toBeInstanceOf(StaleRecordError)
    expect((await first.readSnapshot()).transactions).toEqual([])
  })

  it('rejects an invalid entry or profile without changes, and rolls back a write on overflow', async () => {
    const db = openStorage('personal')
    await db.saveProfile(opening, null)
    const before = await db.readSnapshot()
    await expect(db.addTransaction({ ...expense, amountPaise: 0 })).rejects.toThrow()
    await expect(db.addTransaction({ ...expense, date: '9999-12-31' })).rejects.toThrow()
    await expect(db.saveProfile({ balanceDate: opening.balanceDate }, before.profile)).rejects.toThrow()
    await expect(db.addTransaction({ ...expense, type: 'income', amountPaise: Number.MAX_SAFE_INTEGER }))
      .rejects.toThrow(RangeError)
    expect(await db.readSnapshot()).toEqual(before)
  })

  it.each(['amount', 'type', 'delete'])('preserves import identity and reopens the bill on %s change', async (change) => {
    const db = openStorage('demo')
    await db.readSnapshot()
    const writer = await openFixtureWriter('demo')
    const imported = { ...transaction, ...expense, source: 'csv', importRowKey: 'file:1', sourceRefKey: 'bank:123' }
    await writer.table('transactions').add(imported)
    await writer.table('obligations').add({ ...bill, amountPaise: expense.amountPaise, paymentTransactionId: imported.id })
    const previous = (await db.readSnapshot()).transactions[0]
    await db.editTransaction(previous, { ...expense, description: 'Textbooks' })
    const snapshot = await db.readSnapshot()
    expect(snapshot.transactions[0]).toMatchObject({ source: 'csv', importRowKey: 'file:1', sourceRefKey: 'bank:123' })
    expect(snapshot.obligations[0].paymentTransactionId).toBe(imported.id)
    const row = snapshot.transactions[0]
    if (change === 'delete') await db.deleteTransaction(row)
    else if (change === 'type') await db.editTransaction(row, { ...expense, type: 'refund' })
    else await db.editTransaction(row, { ...expense, amountPaise: 1 })
    expect((await db.readSnapshot()).obligations[0].paymentTransactionId).toBeUndefined()
  })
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
