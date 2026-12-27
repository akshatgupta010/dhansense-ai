import { isCalendarDate } from './dates'
import { normalizeMatchText } from './records'
import type { FindingReview, Transaction } from './records'

interface History {
  transactions: readonly Transaction[]
  reviews: readonly FindingReview[]
}

export interface LeakFinding {
  findingKey: string
  kind: 'duplicate' | 'monthly'
  merchant: string
  amountPaise: number
  reason: string
  transactions: readonly Transaction[]
  intervals: readonly number[]
  decision: FindingReview['decision'] | null
  reviewUpdatedAt: string | null
}

// Walk backwards over distinct dates. Ignore isolated recent payments, then
// stop at the first break in the latest qualifying run.
function latestRun(dates: string[]) {
  const intervals: number[] = []
  let end = dates.length
  for (let i = dates.length - 1; i > 0; i--) {
    const gap = (Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 86_400_000
    if (gap >= 25 && gap <= 35) {
      intervals.push(gap)
    } else if (intervals.length) {
      break
    } else {
      end = i
    }
  }
  return { dates: dates.slice(end - intervals.length - 1, end), intervals: intervals.reverse() }
}

export function calculateMoneyLeak(history: History, today: string) {
  if (!isCalendarDate(today)) throw new RangeError('Invalid business date')
  const reviews = new Map(history.reviews.map(review => [review.findingKey, review]))
  const seen = new Set<string>()
  const groups = new Map<string, Map<string, Transaction[]>>()
  for (const row of history.transactions) {
    if (row.type !== 'expense' || row.date > today || seen.has(row.id)) continue
    const merchant = normalizeMatchText(row.merchant)
    if (!merchant) continue
    seen.add(row.id)
    const group = JSON.stringify([merchant, row.amountPaise])
    const byDate = groups.get(group) ?? new Map<string, Transaction[]>()
    const payments = byDate.get(row.date) ?? []
    payments.push(row)
    byDate.set(row.date, payments)
    groups.set(group, byDate)
  }

  const findings: LeakFinding[] = []
  function addFinding(kind: LeakFinding['kind'], payments: Transaction[], intervals: number[]) {
    const { merchant, amountPaise } = payments[0]
    // Include dates as well as revisions so a restored change to a payment's
    // date cannot inherit an old review even if its timestamp was retained.
    const evidence = payments.map(row => [row.date, row.id, row.updatedAt])
    const findingKey = JSON.stringify(['moneyLeak:v1', kind, normalizeMatchText(merchant), amountPaise, evidence])
    const review = reviews.get(findingKey)
    findings.push({
      findingKey, kind, merchant: merchant!, amountPaise, transactions: payments, intervals,
      reason: kind === 'duplicate'
        ? 'Distinct payments to the same merchant for the same amount on one date.'
        : 'Payments to the same merchant for the same amount, 25–35 days apart.',
      decision: kind === 'duplicate' && review?.decision === 'avoidable' ? null : review?.decision ?? null,
      reviewUpdatedAt: review?.updatedAt ?? null,
    })
  }

  for (const key of [...groups.keys()].sort()) {
    const byDate = groups.get(key)!
    const dates = [...byDate.keys()].sort()
    for (const date of dates) {
      const payments = byDate.get(date)!
      if (payments.length > 1) {
        payments.sort((a, b) => a.id.localeCompare(b.id))
        addFinding('duplicate', payments, [])
      }
    }
    const run = latestRun(dates)
    if (run.intervals.length) {
      addFinding('monthly', run.dates.flatMap(date => byDate.get(date)!), run.intervals)
    }
  }

  let monthlyPaise = 0
  for (const finding of findings) {
    if (finding.kind === 'monthly' && finding.decision === 'avoidable') monthlyPaise += finding.amountPaise
  }
  const annualPaise = monthlyPaise * 12
  if (!Number.isSafeInteger(monthlyPaise) || !Number.isSafeInteger(annualPaise)) {
    return { findings, savings: null, error: 'Potential savings are too large to calculate safely.' }
  }
  return { findings, savings: { monthlyPaise, annualPaise } }
}
