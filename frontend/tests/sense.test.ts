import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { encodePcmWav16kMono } from '../src/sense/audio'
import { explainFinancesLocally, explainPurchaseResult } from '../src/sense/explanations'
import { checkPurchase } from '../src/domain/spendGuard'
import { calculateLedger } from '../src/domain/ledger'
import { createFinancialStorage } from '../src/storage/db'
import type { PlanningSnapshot } from '../src/domain/records'

const today = '2026-12-26'
const timestamp = '2026-12-26T10:00:00Z'
const snapshot: PlanningSnapshot = {
  profile: {
    id: 'profile',
    openingBalancePaise: 1_000_000,
    balanceDate: '2026-12-20',
    nextIncomeDate: '2027-01-05',
    reservePaise: 200_000,
    dailyEssentialPaise: 15_000,
    dailyDiscretionaryPaise: 20_000,
    updatedAt: timestamp,
    ledgerUpdatedAt: timestamp,
  },
  transactions: [],
  obligations: [{
    id: crypto.randomUUID(),
    label: 'Rent',
    amountPaise: 400_000,
    dueDate: '2026-12-28',
    createdAt: timestamp,
    updatedAt: timestamp,
  }],
}

afterEach(async () => {
  await Dexie.delete('dhansense-demo')
})

describe('Sense AI audio and explanations', () => {
  it('encodes valid 16 kHz mono 16-bit PCM WAV headers', async () => {
    const samples = new Float32Array(1600)
    samples[0] = 0.5
    samples[1] = -0.5
    const blob = encodePcmWav16kMono(samples)
    const view = new DataView(await blob.arrayBuffer())
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(44 + 3200)
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16_000)
    expect(view.getUint16(34, true)).toBe(16)
    expect(view.getUint32(40, true)).toBe(3200)
  })

  it('explains verified SpendGuard results without hiding shortfalls (AC-12/21)', () => {
    const result = checkPurchase(snapshot, today, 300_000)
    const en = explainPurchaseResult(result, 300_000, 'en')
    const hi = explainPurchaseResult(result, 300_000, 'hi')
    expect(en.title).toContain('₹500')
    expect(hi.title).toContain('₹500')
    expect(en.facts.some((fact) => fact.value === '₹7,000')).toBe(true)
  })

  it('uses the same pre-purchase funds as SpendGuard and preserves localized missing fields', () => {
    const funds = explainFinancesLocally(snapshot, today, 'available_funds', 'allocation_breakdown', 'en')
    expect(funds.facts).toContainEqual({ label: 'Unallocated funds', value: '₹2,500' })
    const incomplete = { ...snapshot, profile: { ...snapshot.profile!, reservePaise: undefined } }
    const result = explainFinancesLocally(incomplete, today, 'available_funds', undefined, 'hi')
    expect(result.summary).toContain('बचत रिज़र्व')
    expect(result.facts).toEqual([{ label: 'दर्ज बैलेंस', value: '₹10,000' }])
  })

  it('never hides a shortage when focus is daily_allowance and describes exact zero coverage', () => {
    const shortSnapshot: PlanningSnapshot = {
      ...snapshot,
      profile: { ...snapshot.profile!, openingBalancePaise: 300_000, dailyDiscretionaryPaise: 50_000 },
      obligations: [],
    }
    const runway = explainFinancesLocally(shortSnapshot, today, 'runway', 'daily_allowance', 'en')
    expect(runway.warning).toBeTruthy()

    const exactSnapshot: PlanningSnapshot = {
      ...snapshot,
      profile: { ...snapshot.profile!, openingBalancePaise: 750_000 },
    }
    const avail = explainFinancesLocally(exactSnapshot, today, 'available_funds', 'remaining_headroom', 'en')
    expect(avail.summary).toContain('exact coverage')
  })

  it('saves confirmed AI drafts atomically with explicit ai_voice/ai_text source', async () => {
    const storage = createFinancialStorage('demo')
    try {
      await storage.saveProfile({ openingBalancePaise: 500_000, balanceDate: '2026-12-20' }, null)
      const count = await storage.addAiTransactions([
        { date: today, type: 'expense', amountPaise: 20_000, description: 'Petrol', category: 'Transport' },
        { date: today, type: 'expense', amountPaise: 15_000, description: 'Lunch', category: 'Food' },
      ], 'ai_voice')
      expect(count).toBe(2)
      const saved = await storage.readSnapshot()
      expect(saved.transactions.every((row) => row.source === 'ai_voice')).toBe(true)
      expect(calculateLedger(saved.profile, saved.transactions, today).balancePaise).toBe(465_000)

      await expect(storage.addAiTransactions([
        { date: today, type: 'income', amountPaise: Number.MAX_SAFE_INTEGER, description: 'Overflow' },
      ], 'ai_text')).rejects.toThrow(RangeError)
      expect((await storage.readSnapshot()).transactions).toHaveLength(2)
    } finally {
      storage.close()
    }
  })
})
