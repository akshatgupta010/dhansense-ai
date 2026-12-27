# Day 3 · Section 2 — MoneyRunway

**Status:** Implementation plan only. Expand [Day 3 §2](./day-03.md#2-moneyrunway), following [PRD BR-07](./prd.md#br-07--moneyrunway-calculation), AC-14–18, and [backend design §8.2](./backend-design.md#82-spendguard-and-moneyrunway). **Timebox:** 2 hours.

**Outcome:** A pure browser-domain calculation returns a reproducible, pre-payday cash scenario, including the first projected day with negative closing cash. Dashboard integration belongs to Section 4. No storage changes, AI calls, or transaction writes are needed.

## 1. Define the inputs and result

- Add a MoneyRunway calculation in the domain layer. Accept the existing `PlanningSnapshot` and an explicit India business date. Reuse [recorded cash](../frontend/src/domain/ledger.ts), the [scheduled unpaid bills](../frontend/src/domain/obligations.ts), and the date and integer-paise rules from the [Section 1 plan](./day-03-section-01-plan.md).
- Use recorded cash `C`, total scheduled bills `O`, reserve `R`, daily essentials `E`, daily discretionary estimate `S`, and calendar days `D` from today through the day before payday. Do not add expected income to the forecast. If income was actually received and recorded, it is already reflected in recorded cash.
- Return **ready** with the horizon, assumptions, amounts, and nullable first shortage date; **incomplete** with the specific missing fields or invalid payday to update; or **unavailable** when dates or amounts cannot be calculated safely. Keep known recorded cash available separately when the horizon is incomplete. Accept explicit zeros; never treat unset spending or reserve as zero. An unset discretionary estimate blocks the full MoneyRunway projection, not the existing SpendGuard result.

## 2. Calculate the horizon and first shortage

| Output | Rule |
| --- | --- |
| Unallocated before discretionary spending | `U = C - O - R - E × D` |
| Daily discretionary allowance | `max(0, floor(U / D))` in paise |
| Plan shortfall | `max(0, -U)`; show separately from the allowance |
| Projected cash before payday | `P = C - O - (E + S) × D` |
| Projected cash after protecting reserve | `P - R`; reserve is not an actual cash deduction |
| Projected cash shortage | `max(0, -P)`; distinct from plan or reserve shortfall |

1. Validate the business date and a strictly future payday before dividing or iterating. Count calendar days rather than local elapsed hours.
2. Use the existing bill schedule: combine bills on the same day, charge overdue bills today, and exclude valid paid bills and bills due on or after payday.
3. Starting at `C`, subtract `E + S` and that day's scheduled bills on each day before payday. Capture the first strictly negative **closing** balance. Zero is not a shortage; if today's closing cash is negative, report today. The final closing value must equal `P`. Return the shortage date and summary; the dashboard does not need a persisted daily series.
4. Use exact paise arithmetic with safe-integer checks, including totals, products, and balances. Return an unavailable result instead of a rounded or overflowed value. Keep the function free of writes, network access, and system-clock reads.

## 3. Verify the fixtures

| Case | Expected result |
| --- | --- |
| AC-14 · Positive forecast | ₹8,000 cash, ₹2,000 bills, ₹1,000 reserve, ₹100/day essentials and ₹250/day discretionary for 10 days → ₹400/day allowance, ₹2,500 projected cash, ₹1,500 after reserve, no cash shortage date. |
| AC-15 · Negative forecast | ₹3,000 cash, zero bills/reserve/essentials, ₹400/day discretionary for 10 days → −₹1,000 projected cash, ₹1,000 shortage, first negative close on day 8 (today + 7 calendar days). |
| Zero and reserve boundaries | Exactly ₹0 at close is not negative. Positive cash with negative reserve-adjusted headroom is not a cash shortage. A negative planning room remains visible as a separate shortfall even when allowance clamps to zero. |
| AC-16/18 · Missing or stale data | Missing opening balance, reserve, or estimates and payday today/past produce actionable incomplete results, not invented values. Explicit zero inputs work. Forecasts are conditional on local records, not live balances. |
| AC-17 · Bill timing | An overdue bill affects today's close; two bills due on the same day are each charged once. A valid settled bill is not deducted a second time, and payday/later bills are omitted. Show that a mid-horizon bill can determine the first shortage date. |
| Date and range guards | Use fixed dates, including a month or leap-day boundary, and reject unsafe totals. Verify allowance rounds down to a whole paise and the input snapshot stays unchanged. |

## 4. Handoff to dashboard integration

Add focused deterministic tests, rerun the Section 1 SpendGuard regressions, and run the frontend test, lint, and build checks. Section 2 is done when the fixtures pass and the result is ready for a local dashboard consumer to display horizon, assumptions, allowance, projected cash, reserve headroom, and shortage date without recomputing any figures. The [existing Sense explanation](../frontend/src/sense/explanations.ts) contains local forecast arithmetic; flag it for reuse of the canonical result when Sense is wired to MoneyRunway, rather than extending that parallel calculation here.
