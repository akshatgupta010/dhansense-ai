import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { csvHeader, parseCsv } from '../src/ingestion/csv'
import { reviewCsv } from '../src/ingestion/review'
import type { Transaction } from '../src/domain/records'

const today = '2026-12-26'
const lunch = '2026-12-21,expense,150,Lunch,Canteen,,TX003'
const file = (rows: string) => new Blob([csvHeader, '\n', rows])

describe('local CSV ingestion', () => {
  it('recognizes both sample petrol payments and preserves their separate identities (AC-06)', async () => {
    const sample = await readFile(new URL('../../data/sample-transactions.csv', import.meta.url), 'utf8')
    const drafts = await parseCsv(new Blob([sample]))
    const rows = reviewCsv(drafts, [], today)
    expect(rows.map((row) => row.status)).toEqual(['ready', 'ready', 'ready', 'ready', 'overlap', 'overlap'])
    expect(rows.slice(-2).map((row) => row.draft.provenance.sourceRef)).toEqual(['TX005', 'TX006'])
    expect(new Set(drafts.map((row) => row.provenance.importRowKey)).size).toBe(6)
    expect(drafts[0].provenance.sourceRefKey).toBeUndefined()
  })

  it('handles BOM, quoting, CRLF and multiline descriptions while retaining physical line numbers', async () => {
    const drafts = await parseCsv(new Blob([
      '\uFEFF', csvHeader, '\r\n2026-12-22,refund,10.09,"Trip,\r\nrefund",,,\r\n', lunch, '\r\n',
    ]))
    expect(drafts.map((draft) => draft.line)).toEqual([2, 4])
    expect(drafts[1].provenance.importRowKey).toMatch(/:2$/)
    expect(drafts[1].suggestion).toBe('Food')
    expect(reviewCsv(drafts, [], today)[0].fields).toMatchObject({ amountPaise: 1009, description: 'Trip,\r\nrefund' })
  })

  it('reports individual invalid rows and permits correction without changing provenance (AC-05)', async () => {
    const drafts = await parseCsv(file([
      lunch, '2026-12-27,expense,30,Future,,,', '2026-02-29,income,20,Test,,,',
      '2026-12-20,pending,40,Test,,,', '2026-12-20,expense,0.001,Test,,,',
      '2026-12-20,expense,50,,Shop,,', '2026-12-20,expense,100,Missing column,,',
    ].join('\n')))
    const rows = reviewCsv(drafts, [], today)
    expect(rows.filter((row) => row.status === 'invalid').map((row) => row.draft.line))
      .toEqual([3, 4, 5, 6, 7, 8])
    const fixed = { ...drafts[1], fields: { ...drafts[1].fields, date: today } }
    const [corrected] = reviewCsv([fixed], [], today)
    expect(corrected.status).toBe('ready')
    expect(corrected.draft.provenance).toEqual(drafts[1].provenance)
  })

  it('flags matching manual/voice entries even with different wording (AC-07)', async () => {
    const drafts = await parseCsv(file(lunch))
    const row: Transaction = {
      id: crypto.randomUUID(), source: 'ai_voice', type: 'expense', date: '2026-12-21',
      description: 'Cafe', amountPaise: 15000, createdAt: '2026-12-21T12:00:00Z', updatedAt: '2026-12-21T12:00:00Z',
    }
    expect(reviewCsv(drafts, [row], today)[0].status).toBe('overlap')
    expect(reviewCsv(drafts, [{ ...row, source: 'manual' }], today)[0].status).toBe('overlap')
  })

  it('distinguishes repeated and conflicting source references within one file', async () => {
    const repeats = await parseCsv(file([lunch, lunch.replace('150', '150.00')].join('\n')), 'Wallet')
    expect(reviewCsv(repeats, [], today).map((row) => row.status)).toEqual(['ready', 'repeat'])
    const conflicts = await parseCsv(file([lunch, lunch.replace('150', '200')].join('\n')), 'Wallet')
    expect(reviewCsv(conflicts, [], today).map((row) => row.status)).toEqual(['conflict', 'conflict'])
  })

  it('rejects invalid files before offering a preview', async () => {
    await expect(parseCsv(new Blob(['date,type,amount\n']))).rejects.toThrow(/header/)
    await expect(parseCsv(file(''))).rejects.toThrow(/No transaction/)
    await expect(parseCsv(file('2026-12-20,expense,5,"Unclosed'))).rejects.toThrow(/Line 2/)
    await expect(parseCsv(new Blob([new Uint8Array([0xff, 0xff])]))).rejects.toThrow(/UTF-8/)
    await expect(parseCsv(new Blob(['x'.repeat(2 * 1024 * 1024 + 1)]))).rejects.toThrow(/2 MiB/)
    await expect(parseCsv(file((lunch + '\n').repeat(5001)))).rejects.toThrow(/5,000/)
  })
})
