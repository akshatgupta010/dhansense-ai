# Day 3 — MoneyRunway and MoneyLeak

**Outcome:** Users can see whether their recorded cash is projected to last until payday and review possible duplicate or recurring payments. Both features work with local data and without Express or Sarvam. SpendGuard remains the purchase-check tool.

Follow the [PRD](./prd.md) and [backend design](./backend-design.md). Keep forecasts and findings derived, not stored; persist only explicit MoneyLeak review decisions. No automatic transaction deletion, subscription cancellation, or changes to recorded cash. Expanded Sense AI and deployment testing are out of scope for this day.

| Section | Timebox | Ready for review when… |
| --- | --- | --- |
| 1. Shared inputs and SpendGuard regression | 1 h | The new features reuse the existing local snapshot, and SpendGuard still passes both purchase fixtures. |
| 2. MoneyRunway | 2 h | The projection reconciles to its daily deductions and reports the first negative closing day, if any. |
| 3. MoneyLeak | 2 h | Findings show their evidence, and only current, confirmed avoidable monthly findings count toward savings. |
| 4. Dashboard integration | 1.5 h | Both features render, update after local changes, and explain unavailable results without the gateway. |
| 5. Tests and handoff | 1.5 h | Automated checks and the real-browser walkthrough pass, with evidence and known limitations recorded. |

## 1. Shared inputs and SpendGuard regression

- Use the existing Dexie snapshot (profile, confirmed transactions, obligations, and reviews) and the explicit India business date. Reuse paise validators, calendar-day rules, recorded-balance calculation, and the eligible unpaid-obligations horizon. Don't create a second ledger or duplicate the cash/obligation rules.
- Keep missing inputs distinct from explicit zero. Use today's remaining spend estimates, not past transactions as an inferred daily rate. Exclude expected income until it is actually recorded. Preserve the existing freshness wording: recorded cash is not a verified bank balance.
- Run AC-12 and AC-13 before making shared changes and again afterward. With ₹10,000 cash, ₹4,000 in bills, ₹2,000 reserved, ₹150/day essentials and 10 days left, a ₹3,000 purchase leaves ₹7,000 cash and a ₹500 planning shortfall; ₹1,500 leaves ₹8,500 cash and ₹1,000 unallocated. Neither check writes a transaction. Missing discretionary spend must not block SpendGuard.

## 2. MoneyRunway

Implement a pure calculation using PRD BR-07 and backend §8.2. Define `C` as recorded cash, `O` as eligible unpaid obligations, `R` as the savings reserve, `E` and `S` as daily essential and discretionary estimates, and `D` as calendar days from today to the day before payday, inclusive.

| Output | Rule |
| --- | --- |
| Unallocated before discretionary spending | `C - O - R - E × D` |
| Daily discretionary allowance | Nonnegative floor of unallocated funds divided by `D`, in paise |
| Plan shortfall | Negative unallocated funds expressed as a positive amount, otherwise zero |
| Projected cash before payday | `C - O - (E + S) × D` |
| Projected cash after protecting the reserve | Projected cash minus `R`; this is not a transaction |
| Cash shortage | Negative projected cash expressed as a positive amount, otherwise zero |

- For the first shortage date, subtract both daily estimates and each eligible bill once on its due day; charge overdue bills today. Exclude settled bills and those due on payday or later. Report the first **negative closing cash** day, not the day cash reaches zero or falls below the reserve. The last closing balance must match the horizon total.
- Return an incomplete result when required inputs are missing or payday is today or past. Accept explicit zero. Guard against unsafe totals rather than rounding or showing misleading figures.
- **AC-14:** ₹8,000 cash, ₹2,000 bills, ₹1,000 reserve, ₹100/day essentials and ₹250/day discretionary over 10 days → ₹400/day allowance, ₹2,500 projected cash and ₹1,500 after reserve. **AC-15:** ₹3,000 cash and ₹400/day discretionary, with no bills, essentials, or reserve → ₹1,000 cash shortage and first negative closing balance on day 8.

## 3. MoneyLeak

- Analyze confirmed expenses, including ledger history, with a nonempty normalized merchant. For possible duplicates, group by normalized merchant, calendar date, and exact paise; require at least two distinct transaction IDs. This is separate from CSV import replay detection.
- For possible monthly recurrence, group by normalized merchant and amount, sort distinct dates, and use the latest qualifying run with consecutive gaps of **25–35 days inclusive**. Show one finding per merchant/amount group. Same-day charges can support a duplicate finding but do not count as extra months.
- Show the matching transactions and the rule that flagged them. Key review decisions by rule, group, and stable evidence so a finding with superseded evidence cannot silently inherit a savings decision. Reuse the local reviews store; reject stale confirmations if the finding's evidence changed before saving.
- Allow dismissal; only recurring monthly findings can be marked avoidable. Count one monthly amount per current avoidable group, and annualize at 12 unchanged months. Mark these as estimates; reviewing a finding must not change any transaction or balance.
- **AC-19/20:** Show separate evidence for same-day duplicate candidates and matching payments 30 days apart. A confirmed avoidable ₹499 monthly charge contributes ₹499/month and ₹5,988/year; dismissal or invalidated evidence contributes zero.

## 4. Dashboard integration

- Add MoneyRunway and MoneyLeak alongside the existing SpendGuard in the overview. Read the same snapshot and business date. Refresh after local writes, restore, clear, and a business-date change; update findings when their supporting records change.
- In MoneyRunway, show horizon, allowance, projected cash, reserve-adjusted cash, and the shortage date when present. Keep warnings visible alongside positive figures, and offer the profile editor for missing or outdated inputs. Label projections as scenarios based on entered estimates.
- In MoneyLeak, show duplicate and recurrence evidence separately, review choices, and confirmed potential savings. Distinguish no qualifying findings from unavailable data or a failed review save. Do not require the user to open Sense AI.

## 5. Tests and handoff

- **Domain:** Use fixed India dates. Cover AC-12–20, especially explicit zero versus missing, stale payday, overdue and payday boundaries, zero versus negative closing cash, 24/25/35/36-day gaps, same-day duplicate evidence, and findings invalidated by edited or deleted transactions.
- **Storage:** Verify reviews persist after reload, respect dataset isolation and backup/restore, reject superseded evidence, and leave the ledger unchanged. Reuse Day 2 fixtures and extend coverage where necessary.
- **Browser:** Start only the frontend in an isolated context with synthetic data. Save a profile and bills, verify a forecast and a shortage, import or add transactions that produce both finding types, review a ₹499 recurrence, then edit its evidence and verify savings disappear. Reload to check persistence, confirm SpendGuard still works, and verify local actions do not upload financial data.
- Run `npm --prefix frontend test`, `npm --prefix frontend run lint`, and `npm --prefix frontend run build` from the repository root. Record fixture outcomes, browser results, warnings, and any remaining gaps. Mark Day 3 complete only after the deterministic checks and local browser flow pass. Hand off the verified calculation results and limitations to Day 4 without duplicating the financial logic in AI.
