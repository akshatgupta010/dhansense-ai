import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFinancialStorage, StaleRecordError } from '../src/storage/db'
import { exportSnapshot } from '../src/storage/backup'
import { calculateLedger } from '../src/domain/ledger'
import { calculateMoneyLeak } from '../src/domain/moneyLeak'
import { checkPurchase } from '../src/domain/spendGuard'
import { indiaBusinessDate } from '../src/domain/dates'
import { calculateObligations } from '../src/domain/obligations'
import { csvHeader, parseCsv } from '../src/ingestion/csv'
import { reviewCsv } from '../src/ingestion/review'
import type { ReviewedRow } from '../src/ingestion/review'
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

function openStorage(dataset: Dataset, seedDemo = false) {
  const storage = createFinancialStorage(dataset, { seedDemo })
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

describe('first-use sample ledger', () => {
  it('seeds only the demo database, once, even with two simultaneous readers', async () => {
    const personal = openStorage('personal', true)
    const empty = await personal.readSnapshot()
    expect(empty).toEqual({ profile: null, transactions: [], obligations: [], reviews: [] })
    await expect(personal.previewSampleReset()).rejects.toThrow(RangeError)
    const demo = openStorage('demo', true)
    const second = openStorage('demo', true)
    const [initial, concurrent] = await Promise.all([demo.readSnapshot(), second.readSnapshot()])
    expect(concurrent).toEqual(initial)
    const today = indiaBusinessDate(new Date())
    expect(checkPurchase(initial, today, 300_000)).toMatchObject({
      status: 'ready', cash: { recordedPaise: 1_000_000, afterPaise: 700_000 },
      plan: { days: 10, billsPaise: 400_000, unallocatedBeforePaise: 250_000, shortfallPaise: 50_000 },
    })
    expect(calculateMoneyLeak(initial, today).findings.map(item => item.kind).sort())
      .toEqual(['duplicate', 'monthly'])
    expect(await personal.readSnapshot()).toEqual(empty)
  })

  it('keeps edits and intentional clears on reopen, and requires a current reset preview', async () => {
    const personal = openStorage('personal')
    await personal.addTransaction(expense)
    const original = await personal.readSnapshot()
    const demo = openStorage('demo', true)
    const initial = await demo.readSnapshot()
    const reset = await demo.previewSampleReset()
    await demo.deleteTransaction(initial.transactions[0])
    await expect(reset.confirm()).rejects.toBeInstanceOf(StaleRecordError)
    const edited = await demo.readSnapshot()
    demo.close()
    const reopened = openStorage('demo', true)
    expect(await reopened.readSnapshot()).toEqual(edited)
    await (await reopened.previewClear()).confirm()
    reopened.close()
    const cleared = openStorage('demo', true)
    expect(await cleared.readSnapshot()).toEqual({ profile: null, transactions: [], obligations: [], reviews: [] })
    const preview = await cleared.previewSampleReset()
    expect((await cleared.readSnapshot()).profile).toBeNull()
    await preview.confirm()
    expect((await cleared.readSnapshot()).transactions).toHaveLength(initial.transactions.length)
    expect(await personal.readSnapshot()).toEqual(original)
  })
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

describe('obligations and settlement', () => {
  const rent = { label: 'Rent', amountPaise: 400000, dueDate: '2025-12-25' }
  const payment = { kind: 'new', date: '2025-12-23', description: 'December rent' } as const
  const today = '2025-12-26'
  const profile = { ...opening, openingBalancePaise: 1000000, nextIncomeDate: '2026-01-01' }

  it('records one payment, persists the link and reopens the bill on expense deletion (AC-10)', async () => {
    const db = openStorage('personal')
    await db.saveProfile(profile, null)
    await db.saveObligation(null, rent)
    const pending = await db.readSnapshot()
    expect(calculateObligations(pending, today).horizon?.totalPaise).toBe(400000)
    await db.settleObligation(pending.obligations[0], payment)
    db.close()
    const reopened = openStorage('personal')
    const paid = await reopened.readSnapshot()
    expect(paid.transactions).toHaveLength(1)
    expect(paid.transactions[0]).toMatchObject({ type: 'expense', amountPaise: 400000, date: payment.date })
    expect(paid.obligations[0].paymentTransactionId).toBe(paid.transactions[0].id)
    expect(calculateLedger(paid.profile, paid.transactions, today).balancePaise).toBe(600000)
    expect(calculateObligations(paid, today).horizon?.totalPaise).toBe(0)
    expect(paid.profile?.ledgerUpdatedAt).not.toBe(pending.profile?.ledgerUpdatedAt)
    await reopened.deleteTransaction(paid.transactions[0])
    const restored = await reopened.readSnapshot()
    expect(calculateLedger(restored.profile, restored.transactions, today).balancePaise).toBe(1000000)
    expect(calculateObligations(restored, today).horizon?.totalPaise).toBe(400000)
  })

  it('links without spending twice, preserves compatible edits, and keeps cash history on bill deletion', async () => {
    const db = openStorage('personal')
    await db.saveProfile(profile, null)
    await db.addTransaction({ ...expense, amountPaise: rent.amountPaise })
    await db.saveObligation(null, rent)
    const before = await db.readSnapshot()
    const link = { kind: 'existing', expense: before.transactions[0] } as const
    await db.settleObligation(before.obligations[0], link)
    const linked = await db.readSnapshot()
    expect(linked.profile).toEqual(before.profile)
    expect(linked.transactions).toEqual(before.transactions)
    expect(calculateLedger(linked.profile, linked.transactions, today).balancePaise).toBe(600000)
    await db.saveObligation(linked.obligations[0], { ...rent, label: 'Hostel', dueDate: today })
    const edited = (await db.readSnapshot()).obligations[0]
    expect(edited.paymentTransactionId).toBe(link.expense.id)
    expect(edited.createdAt).toBe(before.obligations[0].createdAt)
    await db.saveObligation(edited, { ...rent, amountPaise: 350000 })
    const pending = (await db.readSnapshot()).obligations[0]
    expect(pending.paymentTransactionId).toBeUndefined()
    await db.saveObligation(pending, rent)
    await db.settleObligation((await db.readSnapshot()).obligations[0], link)
    await db.deleteObligation((await db.readSnapshot()).obligations[0])
    expect(await db.readSnapshot()).toEqual({ ...before, obligations: [] })
  })

  it('handles missing profile and rejects invalid or stale bill edits and deletes', async () => {
    const db = openStorage('personal')
    await expect(db.saveObligation(null, { ...rent, label: ' ' })).rejects.toThrow()
    await expect(db.saveObligation(null, { ...rent, amountPaise: 0 })).rejects.toThrow()
    await expect(db.saveObligation(null, { ...rent, dueDate: '2025-02-29' })).rejects.toThrow()
    await db.saveObligation(null, { ...rent, dueDate: '2099-01-01' })
    const first = await db.readSnapshot()
    expect(first.profile).toBeNull()
    expect(first.obligations).toHaveLength(1)
    await db.saveObligation(first.obligations[0], rent)
    await expect(db.deleteObligation(first.obligations[0])).rejects.toBeInstanceOf(StaleRecordError)
    await expect(db.saveObligation(first.obligations[0], rent)).rejects.toBeInstanceOf(StaleRecordError)
    const current = (await db.readSnapshot()).obligations[0]
    await db.deleteObligation(current)
    await expect(db.settleObligation(current, payment)).rejects.toBeInstanceOf(StaleRecordError)
    expect((await db.readSnapshot()).transactions).toHaveLength(0)
  })

  it('rejects invalid payments and stale expense selections without partial writes', async () => {
    const db = openStorage('personal')
    await db.saveObligation(null, rent)
    await db.addTransaction(expense)
    await db.addTransaction({ ...expense, type: 'income', amountPaise: rent.amountPaise })
    const before = await db.readSnapshot()
    const due = before.obligations[0]
    for (const row of before.transactions) {
      await expect(db.settleObligation(due, { kind: 'existing', expense: row })).rejects.toThrow(/exact bill/)
    }
    await expect(db.settleObligation(due, { ...payment, date: '9999-12-31' })).rejects.toThrow()
    expect(await db.readSnapshot()).toEqual(before)
    const row = before.transactions[0]
    await db.editTransaction(row, { ...expense, amountPaise: rent.amountPaise })
    await expect(db.settleObligation(due, { kind: 'existing', expense: row })).rejects.toBeInstanceOf(StaleRecordError)
  })

  it('checks the selected dataset and permits historical expenses without deducting them again', async () => {
    const personal = openStorage('personal')
    const demo = openStorage('demo')
    const historical = { ...expense, amountPaise: rent.amountPaise, date: '2025-12-19' }
    await personal.saveProfile(profile, null)
    await personal.saveObligation(null, rent)
    const due = (await personal.readSnapshot()).obligations[0]
    await demo.addTransaction(historical)
    const foreign = (await demo.readSnapshot()).transactions[0]
    await expect(personal.settleObligation(due, { kind: 'existing', expense: foreign }))
      .rejects.toBeInstanceOf(StaleRecordError)
    await personal.addTransaction(historical)
    const local = (await personal.readSnapshot()).transactions[0]
    await personal.settleObligation(due, { kind: 'existing', expense: local })
    const after = await personal.readSnapshot()
    expect(after.obligations[0].paymentTransactionId).toBe(local.id)
    expect(calculateLedger(after.profile, after.transactions, today).balancePaise).toBe(1000000)
  })

  it('can reconcile an old dangling payment reference with a valid expense', async () => {
    const db = openStorage('demo')
    await db.addTransaction(expense)
    const writer = await openFixtureWriter('demo')
    await writer.table('obligations').add({ ...bill, amountPaise: expense.amountPaise, paymentTransactionId: anotherId })
    const before = await db.readSnapshot()
    await db.settleObligation(before.obligations[0], { kind: 'existing', expense: before.transactions[0] })
    const after = await db.readSnapshot()
    expect(after.obligations[0].paymentTransactionId).toBe(before.transactions[0].id)
    expect(after.transactions).toEqual(before.transactions)
  })

  it('serializes concurrent new payments and competing links across two tabs', async () => {
    const first = openStorage('personal')
    const second = openStorage('personal')
    await first.saveObligation(null, rent)
    const due = (await first.readSnapshot()).obligations[0]
    const attempts = await Promise.allSettled([
      first.settleObligation(due, payment), second.settleObligation(due, payment),
    ])
    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const paid = await first.readSnapshot()
    expect(paid.transactions).toHaveLength(1)
    await first.saveObligation(null, { ...rent, label: 'Fees' })
    const fees = (await first.readSnapshot()).obligations.find((item) => item.label === 'Fees')!
    const link = { kind: 'existing', expense: paid.transactions[0] } as const
    await expect(second.settleObligation(fees, link)).rejects.toBeInstanceOf(StaleRecordError)
    await first.deleteObligation(paid.obligations[0])
    await first.saveObligation(null, rent)
    const [one, two] = (await first.readSnapshot()).obligations
    const links = await Promise.allSettled([
      first.settleObligation(one, link), second.settleObligation(two, link),
    ])
    expect(links.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const after = await first.readSnapshot()
    expect(after.obligations.filter((item) => item.paymentTransactionId)).toHaveLength(1)
    expect(after.transactions).toEqual(paid.transactions)
  })

  it('rolls back the expense if ledger validation fails during settlement (AC-24)', async () => {
    const db = openStorage('personal')
    await db.saveProfile(profile, null)
    await db.addTransaction({ ...expense, amountPaise: Number.MAX_SAFE_INTEGER })
    await db.saveObligation(null, rent)
    const before = await db.readSnapshot()
    await expect(db.settleObligation(before.obligations[0], payment)).rejects.toThrow(RangeError)
    expect(await db.readSnapshot()).toEqual(before)
  })
})

describe('MoneyLeak review writes', () => {
  const today = '2025-12-26'
  const charge = { ...expense, merchant: 'Stream Plus', amountPaise: 49_900 }
  async function seed(dataset: Dataset) {
    const db = openStorage(dataset)
    await db.saveProfile(opening, null)
    await db.addTransaction({ ...charge, date: '2025-11-21' })
    await db.addTransaction(charge)
    return db
  }

  it('persists only the review even with pre-opening evidence, including after backup and restore', async () => {
    const db = await seed('personal')
    const before = await db.readSnapshot()
    const [monthly] = calculateMoneyLeak(before, today).findings
    await db.saveFindingReview(monthly, 'avoidable')
    const saved = await db.readSnapshot()
    expect(saved).toEqual({ ...before, reviews: [{
      findingKey: monthly.findingKey, decision: 'avoidable', updatedAt: expect.any(String),
    }] })
    db.close()
    const reopened = openStorage('personal')
    const backup = await reopened.exportBackup()
    const demo = await seed('demo')
    await expect(demo.saveFindingReview(monthly, 'avoidable')).rejects.toBeInstanceOf(StaleRecordError)
    await (await demo.previewClear()).confirm()
    expect(await reopened.readSnapshot()).toEqual(saved)
    await (await reopened.previewClear()).confirm()
    expect((await reopened.readSnapshot()).reviews).toEqual([])
    await (await reopened.previewRestore(backup)).confirm()
    const restored = calculateMoneyLeak(await reopened.readSnapshot(), today)
    expect(restored.savings).toEqual({ monthlyPaise: 49_900, annualPaise: 598_800 })
    await reopened.saveFindingReview(restored.findings[0], 'dismissed')
    const dismissed = await reopened.readSnapshot()
    expect(calculateMoneyLeak(dismissed, today).savings?.monthlyPaise).toBe(0)
    expect(dismissed.transactions).toEqual(before.transactions)
  })

  it('keeps the saved decision if a review update runs out of storage (AC-24)', async () => {
    const db = await seed('personal')
    const [monthly] = calculateMoneyLeak(await db.readSnapshot(), today).findings
    await db.saveFindingReview(monthly, 'avoidable')
    const before = await db.readSnapshot()
    const [reviewed] = calculateMoneyLeak(before, today).findings
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    try {
      await expect(db.saveFindingReview(reviewed, 'dismissed')).rejects.toMatchObject({ name: 'QuotaExceededError' })
    } finally {
      put.mockRestore()
    }
    expect(await db.readSnapshot()).toEqual(before)
    await db.saveFindingReview(reviewed, 'dismissed')
    expect(calculateMoneyLeak(await db.readSnapshot(), today).savings?.monthlyPaise).toBe(0)
  })

  it('does not revive savings on restore when the underlying payments have changed (AC-20/23)', async () => {
    const db = await seed('personal')
    const [monthly] = calculateMoneyLeak(await db.readSnapshot(), today).findings
    await db.saveFindingReview(monthly, 'avoidable')
    await db.editTransaction(monthly.transactions[1], { ...charge, date: '2025-12-22' })
    const backup = await db.exportBackup()
    await (await db.previewClear()).confirm()
    await (await db.previewRestore(backup)).confirm()

    const restored = await db.readSnapshot()
    expect(restored.reviews[0].findingKey).toBe(monthly.findingKey)
    const result = calculateMoneyLeak(restored, today)
    expect(result.findings).toMatchObject([{ kind: 'monthly', intervals: [31], decision: null }])
    expect(result.savings).toEqual({ monthlyPaise: 0, annualPaise: 0 })
  })

  it('rejects avoidable duplicate payments while allowing dismissal', async () => {
    const db = openStorage('personal')
    await db.addTransaction(charge)
    await db.addTransaction(charge)
    const before = await db.readSnapshot()
    const [duplicate] = calculateMoneyLeak(before, today).findings
    await expect(db.saveFindingReview(duplicate, 'avoidable')).rejects.toThrow(RangeError)
    expect(await db.readSnapshot()).toEqual(before)
    await db.saveFindingReview(duplicate, 'dismissed')
    const [dismissed] = calculateMoneyLeak(await db.readSnapshot(), today).findings
    expect(dismissed.decision).toBe('dismissed')
    await expect(db.saveFindingReview(duplicate, null)).rejects.toBeInstanceOf(StaleRecordError)
    await db.saveFindingReview(dismissed, null)
    expect(await db.readSnapshot()).toEqual(before)
  })

  it('serializes competing decisions and rejects stale approvals after evidence changes', async () => {
    const db = await seed('personal')
    const other = openStorage('personal')
    const [monthly] = calculateMoneyLeak(await db.readSnapshot(), today).findings
    const attempts = await Promise.allSettled([
      db.saveFindingReview(monthly, 'avoidable'), other.saveFindingReview(monthly, 'dismissed'),
    ])
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(attempts).toContainEqual({ status: 'rejected', reason: expect.any(StaleRecordError) })
    const saved = await db.readSnapshot()
    const [reviewed] = calculateMoneyLeak(saved, today).findings
    await other.editTransaction(reviewed.transactions[1], { ...charge, description: 'Revised' })
    await expect(db.saveFindingReview(reviewed, 'avoidable')).rejects.toBeInstanceOf(StaleRecordError)
    const changed = await db.readSnapshot()
    expect(changed.reviews).toEqual(saved.reviews)
    const [updated] = calculateMoneyLeak(changed, today).findings
    expect(updated.decision).toBeNull()
    await other.deleteTransaction(updated.transactions[0])
    await expect(db.saveFindingReview(updated, 'dismissed')).rejects.toBeInstanceOf(StaleRecordError)
    expect((await db.readSnapshot()).reviews).toEqual(saved.reviews)
  })
})

describe('local backups', () => {
  const data = {
    profile: { id: 'profile', ...opening, nextIncomeDate: '2025-12-21', updatedAt },
    transactions: [{ ...transaction, date: expense.date }],
    obligations: [{ ...bill, paymentTransactionId: transaction.id }],
    reviews: [{ findingKey: 'subscription', decision: 'dismissed', updatedAt }],
  }
  const envelope = { format: 'dhansense-backup', version: 1, dataset: 'demo', exportedAt: updatedAt, data }
  function file(value: unknown) {
    return new Blob([JSON.stringify(value)])
  }

  it('round-trips all stores, preserves stale planning dates and clears only the chosen dataset', async () => {
    const personal = openStorage('personal')
    await personal.addTransaction(expense)
    const before = await personal.readSnapshot()
    const demo = openStorage('demo')
    const empty = await demo.readSnapshot()
    const preview = await demo.previewRestore(file(envelope))
    expect(preview.incoming).toEqual({ profile: true, transactions: 1, bills: 1, reviews: 1 })
    expect(await demo.readSnapshot()).toEqual(empty)
    await preview.confirm()
    const backup = await demo.exportBackup()
    const clear = await demo.previewClear()
    expect(await demo.readSnapshot()).toEqual(data)
    await clear.confirm()
    expect(await demo.readSnapshot()).toEqual(empty)
    await expect(personal.previewRestore(backup)).rejects.toThrow('personal')
    await expect(demo.previewRestore(await personal.exportBackup())).rejects.toThrow('demo')
    expect(await personal.readSnapshot()).toEqual(before)
    await (await demo.previewRestore(backup)).confirm()
    expect(await openStorage('demo').readSnapshot()).toEqual(data)
  })

  it('rejects malformed, unsupported or inconsistent input before any writes', async () => {
    const db = openStorage('demo')
    await db.addTransaction(expense)
    const before = await db.readSnapshot()
    await expect(db.previewRestore(new Blob(['{']))).rejects.toThrow('JSON')
    await expect(db.previewRestore(file({ ...envelope, version: 2 }))).rejects.toThrow('version')
    await expect(db.previewRestore(file({ ...envelope, format: 'other' }))).rejects.toThrow('format')
    const csv = { ...data.transactions[0], source: 'csv', importRowKey: 'file:1', sourceRefKey: 'wallet:1' }
    const linked = data.obligations[0]
    for (const invalid of [
      { transactions: [] },
      { transactions: [{ ...transaction, type: 'income' }] },
      { transactions: [{ ...transaction, amountPaise: -1 }] },
      { transactions: [{ ...transaction, date: '2099-01-01' }] },
      { transactions: [...data.transactions, ...data.transactions] },
      { transactions: [csv, { ...csv, id: anotherId, sourceRefKey: 'wallet:2' }] },
      { transactions: [csv, { ...csv, id: anotherId, importRowKey: 'file:2' }] },
      { obligations: [{ ...linked, amountPaise: 1 }] },
      { obligations: [linked, { ...linked, id: anotherId }] },
      { obligations: [bill, bill] },
      { reviews: [...data.reviews, ...data.reviews] },
    ]) {
      await expect(db.previewRestore(file({ ...envelope, data: { ...data, ...invalid } }))).rejects.toThrow()
    }
    expect(await db.readSnapshot()).toEqual(before)
  })

  it('bounds both input and output by UTF-8 byte length', async () => {
    const db = openStorage('personal')
    const key = '₹'.repeat(4 * 1024 * 1024)
    await expect(db.previewRestore(new Blob([key]))).rejects.toThrow('10 MiB')
    const empty = await db.readSnapshot()
    expect(() => exportSnapshot('personal', {
      ...empty, reviews: [{ findingKey: key, decision: 'dismissed', updatedAt }],
    })).toThrow('10 MiB')
  })

  it('rejects stale restore and clear approvals even when only a review changed', async () => {
    const db = openStorage('demo')
    await (await db.previewRestore(file(envelope))).confirm()
    const clear = await db.previewClear()
    const restore = await db.previewRestore(file(envelope))
    const other = await openFixtureWriter('demo')
    await other.table('reviews').put({ ...data.reviews[0], decision: 'avoidable' })
    await expect(clear.confirm()).rejects.toBeInstanceOf(StaleRecordError)
    await expect(restore.confirm()).rejects.toBeInstanceOf(StaleRecordError)
    expect((await db.readSnapshot()).reviews[0].decision).toBe('avoidable')
  })

  it('rolls back all stores when a replacement write fails after clearing', async () => {
    const db = openStorage('demo')
    await (await db.previewRestore(file(envelope))).confirm()
    await db.addTransaction(expense)
    const before = await db.readSnapshot()
    const restore = await db.previewRestore(file(envelope))
    const add = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    try {
      await expect(restore.confirm()).rejects.toThrow()
      expect(add).toHaveBeenCalled()
    } finally {
      add.mockRestore()
    }
    expect(await db.readSnapshot()).toEqual(before)
  })
})

describe('CSV batch writes', () => {
  const row = '2025-12-21,expense,500,Books,,,TX01'
  const secondRow = '2025-12-22,refund,50,Refund,,,TX02'
  const today = '2025-12-26'
  const file = (...rows: string[]) => new Blob([[csvHeader, ...rows].join('\n')])
  const keys = (rows: ReviewedRow[]) => new Set(rows.map((item) => item.draft.provenance.importRowKey))

  it('imports selected rows only, preserves profile settings and skips exact repeats after edits', async () => {
    const db = openStorage('demo')
    await db.saveProfile({ ...opening, reservePaise: 7000 }, null)
    const drafts = await parseCsv(file(row, secondRow, row.replace('500', '-1')))
    const preview = reviewCsv(drafts, [], today)
    await expect(db.importCsv(preview, keys(preview))).rejects.toThrow()
    expect((await db.readSnapshot()).transactions).toHaveLength(0)
    expect(await db.importCsv(preview, keys(preview.slice(0, 1)))).toEqual({ saved: 1, skipped: 2 })
    const after = await db.readSnapshot()
    expect(after.profile).toMatchObject({ ...opening, reservePaise: 7000 })
    expect(after.transactions[0]).toMatchObject({ source: 'csv', sourceRef: 'TX01', amountPaise: 50000 })
    await db.editTransaction(after.transactions[0], { ...expense, amountPaise: 45000 })
    const backup = await db.exportBackup()
    await (await db.previewClear()).confirm()
    await (await db.previewRestore(backup)).confirm()
    const current = await db.readSnapshot()
    expect(reviewCsv(drafts, current.transactions, today).map((item) => item.status)).toEqual(['repeat', 'ready', 'invalid'])
    expect((await openStorage('personal').readSnapshot()).transactions).toHaveLength(0)
    await db.deleteTransaction(current.transactions[0])
    expect(reviewCsv(drafts, (await db.readSnapshot()).transactions, today)[0].status).toBe('ready')
  })

  it('keeps a confirmed voice expense when the matching CSV row is left unselected (AC-07)', async () => {
    const db = openStorage('personal')
    await db.addAiTransactions([{ ...expense, description: 'Textbooks' }], 'ai_voice')
    const before = await db.readSnapshot()
    const drafts = await parseCsv(file(row, secondRow))
    const preview = reviewCsv(drafts, before.transactions, today)
    expect(preview.map(item => item.status)).toEqual(['overlap', 'ready'])
    expect(await db.importCsv(preview, keys(preview.slice(1)))).toEqual({ saved: 1, skipped: 1 })
    const after = await db.readSnapshot()
    expect(after.transactions).toHaveLength(2)
    expect(after.transactions).toContainEqual(before.transactions[0])
    expect(reviewCsv(drafts, after.transactions, today).map(item => item.status)).toEqual(['overlap', 'repeat'])
  })

  it('checks scoped references against the original file even after corrections', async () => {
    const db = openStorage('personal')
    const drafts = await parseCsv(file(row), 'Wallet')
    drafts[0].fields.amount = '555'
    const preview = reviewCsv(drafts, [], today)
    await db.importCsv(preview, keys(preview))
    const { transactions } = await db.readSnapshot()
    expect(transactions[0].amountPaise).toBe(55500)
    const overlap = await parseCsv(file(secondRow, row), 'Wallet')
    expect(reviewCsv(overlap, transactions, today)[1].status).toBe('repeat')
    const conflict = await parseCsv(file(row.replace('500', '400')), 'Wallet')
    expect(reviewCsv(conflict, transactions, today)[0].status).toBe('conflict')
    const other = await parseCsv(file(secondRow, row), 'Other')
    expect(reviewCsv(other, transactions, today)[1].status).toBe('ready')
  })

  it('serializes concurrent imports and invalidates previously approved match evidence', async () => {
    const first = openStorage('personal')
    const second = openStorage('personal')
    const drafts = await parseCsv(file(row, secondRow))
    const preview = reviewCsv(drafts, [], today)
    await first.addTransaction(expense)
    await expect(second.importCsv(preview, keys(preview))).rejects.toBeInstanceOf(StaleRecordError)
    const current = await first.readSnapshot()
    const overlap = reviewCsv(drafts, current.transactions, today)
    await first.editTransaction(current.transactions[0], { ...expense, description: 'Changed' })
    await expect(second.importCsv(overlap, keys(overlap))).rejects.toBeInstanceOf(StaleRecordError)
    const refreshed = reviewCsv(drafts, (await second.readSnapshot()).transactions, today)
    const attempts = await Promise.allSettled([first.importCsv(refreshed, keys(refreshed)), second.importCsv(refreshed, keys(refreshed))])
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1)
    expect((await first.readSnapshot()).transactions).toHaveLength(3)
  })

  it('does not leave partial data or advance timestamps on overflow or a unique index failure', async () => {
    const db = openStorage('personal')
    await db.saveProfile(opening, null)
    const before = await db.readSnapshot()
    const huge = await parseCsv(file(row, '2025-12-21,income,90071992547409.91,Too large,,,'))
    const preview = reviewCsv(huge, [], today)
    await expect(db.importCsv(preview, keys(preview))).rejects.toThrow(RangeError)
    const valid = reviewCsv(await parseCsv(file(row, secondRow)), [], today)
    // Force the second insert to fail after the first one has been accepted.
    const ids = vi.spyOn(crypto, 'randomUUID').mockReturnValue(anotherId)
    try {
      await expect(db.importCsv(valid, keys(valid))).rejects.toMatchObject({ name: 'BulkError' })
    } finally {
      ids.mockRestore()
    }
    expect(await db.readSnapshot()).toEqual(before)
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
