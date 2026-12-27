import { calculateMoneyRunway } from '../domain/moneyRunway'
import { calculatePlanningBase } from '../domain/planning'
import type { PlanningSnapshot } from '../domain/records'
import type { PurchaseResult } from '../domain/spendGuard'
import { money } from '../features/format'
import { languageTag, messages } from './languages'
import type { Messages, SenseLanguage } from './languages'

export interface LocalExplanation {
  title: string
  summary: string
  facts: { label: string; value: string }[]
  warning?: string
  needsProfile?: boolean
}

const missingLabels: Record<string, keyof Messages> = {
  'opening balance and date': 'opening',
  'a future income date': 'payday',
  'savings reserve': 'reserve',
  'daily essentials': 'essentials',
  'daily discretionary spending': 'discretionary',
}

function displayDay(date: string, language: SenseLanguage) {
  return new Intl.DateTimeFormat(languageTag(language), {
    timeZone: 'Asia/Kolkata', calendar: 'gregory', numberingSystem: 'latn',
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(date))
}

function incomplete(t: Messages, missing: string[], balance: number | null): LocalExplanation {
  return {
    title: t.updateProfile,
    summary: missing.map(field => t[missingLabels[field]]).join(', '),
    facts: balance === null ? [] : [{ label: t.balance, value: money(balance) }],
    needsProfile: true,
  }
}

export function explainPurchaseResult(result: PurchaseResult, pricePaise: number, language: SenseLanguage): LocalExplanation {
  const t = messages[language]
  const { cash } = result
  const warning = cash && cash.afterPaise < 0 ? t.lowCash : undefined
  const facts = [{ label: t.price, value: money(pricePaise) }]
  if (cash) {
    facts.push({ label: t.balance, value: money(cash.recordedPaise) },
      { label: t.cashAfter, value: money(cash.afterPaise) })
  }
  if (result.status === 'unavailable') return { title: t.unsafe, summary: t.estimate, facts, warning }
  if (result.status === 'incomplete') {
    return { ...incomplete(t, result.missing, cash?.recordedPaise ?? null), facts, warning }
  }

  const { plan } = result
  facts.push(
    { label: t.remaining, value: money(plan.unallocatedAfterPaise) },
    { label: t.allowance, value: money(plan.dailyFlexibilityPaise) },
    { label: t.payday, value: displayDay(plan.nextIncomeDate, language) },
  )
  return {
    title: plan.shortfallPaise > 0 ? `${t.planShort}: ${money(plan.shortfallPaise)}` : t.fits,
    summary: plan.unallocatedAfterPaise === 0 ? t.exact : `${t.remaining}: ${money(plan.unallocatedAfterPaise)}. ${t.estimate}`,
    facts,
    warning,
  }
}

export function explainFinancesLocally(
  snapshot: PlanningSnapshot,
  today: string,
  topic: 'runway' | 'available_funds',
  focus: 'cash_projection' | 'daily_allowance' | 'remaining_headroom' | 'allocation_breakdown' | undefined,
  language: SenseLanguage,
): LocalExplanation {
  const t = messages[language]
  const runway = topic === 'runway' ? calculateMoneyRunway(snapshot, today) : null
  const result = runway ?? calculatePlanningBase(snapshot, today)
  if (result.status === 'unavailable') return { title: t.unsafe, summary: t.updateProfile, facts: [], needsProfile: true }
  if (result.status === 'incomplete') return incomplete(t, result.missing, result.balancePaise)

  const { balancePaise, horizon, days, reservePaise, essentialsPaise, unallocatedPaise } = result
  const facts = [
    { label: t.balance, value: money(balancePaise) },
    { label: t.payday, value: displayDay(horizon.nextIncome, language) },
    { label: t.days, value: String(days) },
    { label: t.bills, value: money(horizon.totalPaise) },
    { label: t.reserve, value: money(reservePaise) },
    { label: `${t.essentials} × ${days}`, value: money(essentialsPaise) },
    { label: t.funds, value: money(unallocatedPaise) },
    { label: t.allowance, value: money(result.dailyAllowancePaise) },
  ]
  const warnings: string[] = []
  if (result.planShortfallPaise > 0) warnings.push(`${t.planShort}: ${money(result.planShortfallPaise)}`)
  let title = focus === 'allocation_breakdown' ? t.breakdown : t.available
  let lead = unallocatedPaise === 0 ? t.exact : `${t.funds}: ${money(unallocatedPaise)}`
  if (runway?.status === 'ready') {
    const projected = money(runway.projectedCashPaise)
    facts.push(
      { label: t.discretionary, value: money(runway.dailyDiscretionaryPaise) },
      { label: t.projected, value: projected },
      { label: t.afterReserve, value: money(runway.cashAfterReservePaise) },
    )
    if (runway.firstShortageDate) {
      warnings.push(`${t.shortage}: ${money(runway.projectedCashShortagePaise)}`,
        `${t.firstShort}: ${displayDay(runway.firstShortageDate, language)}`)
    }
    if (runway.cashAfterReservePaise < 0 && reservePaise > 0) warnings.push(t.lowReserve)
    title = 'MoneyRunway'
    lead = focus === 'daily_allowance'
      ? `${t.allowance}: ${money(result.dailyAllowancePaise)}`
      : `${t.projected}: ${projected}`
    if (unallocatedPaise === 0) warnings.push(t.exact)
  }
  return { title, summary: `${lead} · ${t.estimate}`, facts, warning: warnings.join(' · ') || undefined }
}
