import { calculateLedger } from '../domain/ledger'
import { calculateObligations } from '../domain/obligations'
import type { PlanningSnapshot } from '../domain/records'
import type { PurchaseResult } from '../domain/spendGuard'
import { displayDate, money } from '../features/format'
import type { SenseLanguage } from './client'

export interface LocalExplanation {
  title: string
  summary: string
  facts: { label: string; value: string }[]
  warning?: string
}

export function explainPurchaseResult(result: PurchaseResult, pricePaise: number, language: SenseLanguage): LocalExplanation {
  const hi = language === 'hi'
  if (result.status === 'unavailable') {
    return {
      title: hi ? 'खरीद जांच उपलब्ध नहीं है' : 'Purchase check unavailable',
      summary: result.message,
      facts: [],
    }
  }
  if (result.status === 'incomplete') {
    return {
      title: hi ? 'योजना की जानकारी अधूरी है' : 'Planning details incomplete',
      summary: hi
        ? `इस खरीद (${money(pricePaise)}) को जांचने के लिए प्रोफ़ाइल में ये भरें: ${result.missing.join(', ')}।`
        : `To check ${money(pricePaise)} against your plan, enter: ${result.missing.join(', ')}.`,
      facts: result.cash ? [
        { label: hi ? 'दर्ज बैलेंस' : 'Recorded cash', value: money(result.cash.recordedPaise) },
        { label: hi ? 'खरीद के बाद बैलेंस' : 'Cash after purchase', value: money(result.cash.afterPaise) },
      ] : [],
      warning: result.cash && result.cash.afterPaise < 0
        ? (hi ? 'दर्ज बैलेंस इस कीमत के लिए पर्याप्त नहीं है।' : 'Not enough recorded cash for this price.')
        : undefined,
    }
  }

  const { cash, plan } = result
  const facts = [
    { label: hi ? 'खरीद राशि' : 'Proposed purchase', value: money(pricePaise) },
    { label: hi ? 'खरीद के बाद नकद' : 'Cash after purchase', value: money(cash.afterPaise) },
    { label: hi ? 'बचा हुआ अनअलॉकेटेड फ़ंड' : 'Unallocated after', value: money(plan.unallocatedAfterPaise) },
    { label: hi ? 'दैनिक लचीलापन' : 'Daily flexibility', value: `${money(plan.dailyFlexibilityPaise)}/day` },
  ]
  const lowCash = cash.afterPaise < 0
  if (plan.shortfallPaise > 0) {
    return {
      title: hi ? `योजना से ${money(plan.shortfallPaise)} अधिक` : `Exceeds plan by ${money(plan.shortfallPaise)}`,
      summary: hi
        ? `${money(pricePaise)} खर्च करने पर ${displayDate(plan.nextIncomeDate)} से पहले आपके बिल, ज़रूरी खर्च और बचत रिज़र्व में ${money(plan.shortfallPaise)} की कमी आएगी।`
        : `Spending ${money(pricePaise)} leaves a ${money(plan.shortfallPaise)} shortfall against your bills, essentials, and reserve before ${displayDate(plan.nextIncomeDate)}.`,
      facts,
      warning: lowCash
        ? (hi ? 'दर्ज नकद बैलेंस भी इस खरीद के लिए पर्याप्त नहीं है।' : 'Your recorded balance is also insufficient for this purchase.')
        : undefined,
    }
  }
  const exact = plan.unallocatedAfterPaise === 0
  return {
    title: exact
      ? (hi ? 'योजना के बिल्कुल बराबर' : 'Fits your plan exactly')
      : (hi ? 'योजना में फ़िट है' : 'Fits your plan'),
    summary: exact
      ? (hi
        ? `${money(pricePaise)} के बाद ठीक ₹0 अतिरिक्त बचेगा। कोई नया खर्च जोड़ा नहीं गया है।`
        : `After ${money(pricePaise)}, exactly ₹0 remains unallocated (exact coverage, no extra buffer). No transaction was added.`)
      : (hi
        ? `${money(pricePaise)} के बाद ${plan.days} दिन के लिए ${money(plan.unallocatedAfterPaise)} (${money(plan.dailyFlexibilityPaise)}/दिन) बचेगा। कोई खर्च जोड़ा नहीं गया है।`
        : `After ${money(pricePaise)}, ${money(plan.unallocatedAfterPaise)} (${money(plan.dailyFlexibilityPaise)}/day over ${plan.days} days) remains unallocated. No transaction was added.`),
    facts,
  }
}

export function explainFinancesLocally(
  snapshot: PlanningSnapshot,
  today: string,
  topic: 'runway' | 'available_funds',
  focus: 'cash_projection' | 'daily_allowance' | 'remaining_headroom' | 'allocation_breakdown' | undefined,
  language: SenseLanguage,
): LocalExplanation {
  const hi = language === 'hi'
  const { profile, transactions } = snapshot
  const { balancePaise } = calculateLedger(profile, transactions, today)
  const { horizon, error } = calculateObligations(snapshot, today)
  if (error) {
    return { title: hi ? 'गणना उपलब्ध नहीं' : 'Calculation unavailable', summary: error, facts: [] }
  }

  const missing: string[] = []
  if (balancePaise === null) missing.push(hi ? 'ओपनिंग बैलेंस' : 'opening balance and date')
  if (!horizon) missing.push(hi ? 'आगामी आय की तिथि' : 'a future income date')
  if (profile?.reservePaise === undefined) missing.push(hi ? 'बचत रिज़र्व' : 'savings reserve')
  if (profile?.dailyEssentialPaise === undefined) missing.push(hi ? 'दैनिक ज़रूरी खर्च' : 'daily essentials')

  if (balancePaise === null || !horizon || profile?.reservePaise === undefined || profile?.dailyEssentialPaise === undefined) {
    return {
      title: hi ? 'जानकारी अधूरी है' : 'More profile details needed',
      summary: hi
        ? `यह जवाब देने के लिए प्रोफ़ाइल में ये जोड़ें: ${missing.join(', ')}।`
        : `Update your financial profile with: ${missing.join(', ')}.`,
      facts: balancePaise !== null ? [{ label: hi ? 'दर्ज बैलेंस' : 'Recorded balance', value: money(balancePaise) }] : [],
    }
  }

  const days = (Date.parse(horizon.nextIncome) - Date.parse(today)) / 86_400_000
  const essentialsPaise = profile.dailyEssentialPaise * days
  const unallocatedPaise = balancePaise - horizon.totalPaise - profile.reservePaise - essentialsPaise
  if (![essentialsPaise, unallocatedPaise].every(Number.isSafeInteger)) {
    return {
      title: hi ? 'गणना उपलब्ध नहीं' : 'Calculation unavailable',
      summary: hi ? 'राशि सुरक्षित सीमा से अधिक है।' : 'Amounts are too large to calculate safely.',
      facts: [],
    }
  }
  const planShortfallPaise = Math.max(0, -unallocatedPaise)
  const dailyAllowancePaise = Math.floor(Math.max(0, unallocatedPaise) / days)

  const facts: { label: string; value: string }[] = [
    { label: hi ? 'दर्ज बैलेंस' : 'Recorded balance', value: money(balancePaise) },
    { label: hi ? 'अदत्त बिल' : 'Unpaid bills', value: money(horizon.totalPaise) },
    { label: hi ? 'बचत रिज़र्व' : 'Savings reserve', value: money(profile.reservePaise) },
    { label: hi ? `ज़रूरी खर्च (${days} दिन)` : `Essentials (${days} days)`, value: money(essentialsPaise) },
    { label: hi ? 'अनअलॉकेटेड फ़ंड' : 'Unallocated funds', value: money(unallocatedPaise) },
    { label: hi ? 'दैनिक छूट सीमा' : 'Daily discretionary allowance', value: `${money(dailyAllowancePaise)}/day` },
  ]

  let warning: string | undefined
  if (planShortfallPaise > 0) {
    warning = hi
      ? `आपकी योजना में ${money(planShortfallPaise)} की कमी है।`
      : `Plan shortfall of ${money(planShortfallPaise)} against bills, essentials, and reserve.`
  }

  if (topic === 'runway' && profile.dailyDiscretionaryPaise !== undefined) {
    const discretionaryTotal = (profile.dailyEssentialPaise + profile.dailyDiscretionaryPaise) * days
    const projectedCashPaise = balancePaise - horizon.totalPaise - discretionaryTotal
    const cashAfterReservePaise = projectedCashPaise - profile.reservePaise
    if (![discretionaryTotal, projectedCashPaise, cashAfterReservePaise].every(Number.isSafeInteger)) {
      return {
        title: hi ? 'गणना उपलब्ध नहीं' : 'Calculation unavailable',
        summary: hi ? 'राशि सुरक्षित सीमा से अधिक है।' : 'Amounts are too large to calculate safely.',
        facts,
        warning,
      }
    }
    facts.push({ label: hi ? 'अनुमानित अंतिम नकद' : 'Projected cash at next income', value: money(projectedCashPaise) })
    facts.push({ label: hi ? 'रिज़र्व के बाद नकद' : 'Cash after reserve', value: money(cashAfterReservePaise) })
    if (projectedCashPaise < 0) {
      warning = hi
        ? `अगली आय से पहले अनुमानित नकद कमी: ${money(-projectedCashPaise)}।`
        : `Projected cash shortage of ${money(-projectedCashPaise)} before ${displayDate(horizon.nextIncome)}.`
    }
    const lead = focus === 'daily_allowance'
      ? (hi
        ? `अगली आय (${displayDate(horizon.nextIncome)}) तक ${days} दिन में आपका दैनिक अतिरिक्त खर्च लगभग ${money(dailyAllowancePaise)}/दिन है।`
        : `You have ${money(dailyAllowancePaise)}/day of discretionary room over ${days} days until ${displayDate(horizon.nextIncome)}.`)
      : (hi
        ? `आपके अनुमानों के आधार पर ${displayDate(horizon.nextIncome)} से पहले अनुमानित नकद ${money(projectedCashPaise)} रहेगा।`
        : `Based on your estimates, projected cash before ${displayDate(horizon.nextIncome)} is ${money(projectedCashPaise)}.`)
    return {
      title: hi ? 'मनी रनवे सारांश' : 'MoneyRunway summary',
      summary: lead,
      facts,
      warning,
    }
  }

  const coverageText = unallocatedPaise === 0
    ? (hi
      ? 'आपके पास ठीक ₹0 अतिरिक्त बचेगा (केवल आवश्यक खर्च पूरे होते हैं)।'
      : 'You have ₹0 unallocated headroom (exact coverage only, no extra funds to spend).')
    : unallocatedPaise > 0
      ? (hi
        ? `बिल, ज़रूरी खर्च और रिज़र्व के बाद ${money(unallocatedPaise)} (${money(dailyAllowancePaise)}/दिन) उपलब्ध है।`
        : `After bills, essentials, and reserve, ${money(unallocatedPaise)} (${money(dailyAllowancePaise)}/day) remains unallocated.`)
      : (hi
        ? `बिल, ज़रूरी खर्च और रिज़र्व के बाद ${money(planShortfallPaise)} कम पड़ रहे हैं।`
        : `Bills, essentials, and reserve exceed your recorded balance by ${money(planShortfallPaise)}.`)

  return {
    title: focus === 'allocation_breakdown'
      ? (hi ? 'उपलब्ध राशि का विवरण' : 'Available funds breakdown')
      : (hi ? 'उपलब्ध राशि' : 'Available funds'),
    summary: coverageText,
    facts,
    warning,
  }
}
