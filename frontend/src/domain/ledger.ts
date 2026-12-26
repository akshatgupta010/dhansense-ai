import { isCalendarDate } from './dates'
import { isNonnegativePaise } from './money'
import type { FinancialProfile, Transaction } from './records'

type Opening = Pick<FinancialProfile, 'openingBalancePaise' | 'balanceDate'>

export function isInflow(type: Transaction['type']) {
  return type === 'income' || type === 'refund' || type === 'transfer_in'
}

function safeTotal(value: bigint): number {
  const total = Number(value)
  if (!Number.isSafeInteger(total)) {
    throw new RangeError('This change would exceed the supported ledger total.')
  }
  return total
}

export function calculateLedger(
  profile: Opening | null,
  transactions: readonly Transaction[],
  today: string,
) {
  if (!isCalendarDate(today)) throw new RangeError('Invalid business date')
  const opening = profile?.openingBalancePaise
  const start = profile?.balanceDate
  const hasOpening = opening !== undefined && isNonnegativePaise(opening)
    && start !== undefined && isCalendarDate(start) && start <= today
  // Exact accumulation makes the result independent of IndexedDB's row order.
  let balance = hasOpening ? BigInt(opening) : null
  const historicalIds = new Set<string>()
  const totals = { income: 0, expense: 0, refund: 0, transfer_in: 0, transfer_out: 0 }

  for (const row of transactions) {
    if (row.date > today) continue
    const amount = BigInt(row.amountPaise)
    totals[row.type] = safeTotal(BigInt(totals[row.type]) + amount)
    if (!hasOpening || balance === null) continue
    if (row.date < start) {
      historicalIds.add(row.id)
    } else {
      balance += isInflow(row.type) ? amount : -amount
    }
  }

  return { balancePaise: balance === null ? null : safeTotal(balance), totals, historicalIds }
}

export function openingChanged(previous: Opening | null, next: Opening) {
  return previous?.openingBalancePaise !== next.openingBalancePaise
    || previous?.balanceDate !== next.balanceDate
}

export function previewOpening(
  previous: Opening,
  next: Opening,
  transactions: readonly Transaction[],
  today: string,
) {
  const before = calculateLedger(previous, transactions, today)
  const after = calculateLedger(next, transactions, today)
  const moving = transactions.filter(({ id }) =>
    before.historicalIds.has(id) !== after.historicalIds.has(id),
  )
  return {
    before: before.balancePaise,
    after: after.balancePaise,
    moving: moving.map((row) => ({ row, historical: after.historicalIds.has(row.id) })),
  }
}
