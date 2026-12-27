# Day 3 · Section 5 — Tests and handoff

**Status:** Plan only; no checks have been run for this section. **Timebox:** 1.5 hours. Follow [Day 3 §5](./day-03.md#5-tests-and-handoff), the [PRD acceptance criteria](./prd.md#12-acceptance-criteria) (AC-12–20, plus storage regressions AC-23/24/26), and the [backend testing strategy](./backend-design.md#14-testing-strategy).

**Sign-off:** Verify that SpendGuard still works and that MoneyRunway and MoneyLeak work end to end using local data only. Verify the implementations from [Section 1](./day-03-section-01-plan.md), [Section 2](./day-03-section-02-plan.md), [Section 3](./day-03-section-03-plan.md), and [Section 4](./day-03-section-04-plan.md) are present before testing. A plan or mocked result does not satisfy the browser gate.

## 1. Run automated acceptance checks

Reuse the existing [frontend suites](../frontend/tests/) and IndexedDB test adapter. Keep fixtures synthetic and use explicit India business dates in domain tests. Add assertions only for gaps in coverage.

| Coverage | Fixture and expected result |
| --- | --- |
| AC-12/13 · SpendGuard | With ₹10,000 cash, ₹4,000 unpaid bills, ₹2,000 reserve, and ₹150/day essentials over 10 days, ₹3,000 leaves ₹7,000 cash and a ₹500 plan shortfall; ₹1,500 leaves ₹8,500 cash and ₹1,000 unallocated. Missing discretionary spend does not block SpendGuard. Neither check writes to the ledger. |
| AC-14 · Positive runway | ₹8,000 cash, ₹2,000 bills, ₹1,000 reserve, ₹100/day essentials and ₹250/day discretionary for 10 days → ₹400/day allowance, ₹2,500 projected cash, ₹1,500 after reserve, no cash shortage. |
| AC-15 · Negative runway | ₹3,000 cash, no bills or reserve, ₹0/day essentials and ₹400/day discretionary for 10 days → −₹1,000 closing cash and first negative close on day 8 (today + 7 days). An exact zero close is not negative; a reserve-only shortfall is not a cash shortage. |
| AC-16–18 · Horizon and missing data | Missing required values and a payday today or past suspend affected results; explicit zero remains valid. Include overdue bills today, exclude paid bills and those due on or after payday, and show that a bill can determine the first shortage date. Verify integer-paise rounding, overflow handling, and the scenario/freshness wording. |
| AC-19 · Evidence | Separate confirmed same-day lookalikes from CSV import repeats. For recurrence, 25- and 35-day gaps qualify; 24 and 36 do not. Same-day payments do not count as extra months, and only the latest qualifying run per group is current. |
| AC-20 · Review and savings | Only a current avoidable monthly finding contributes. ₹499/month annualizes to ₹5,988; dismissal, a changed or deleted supporting record, or a superseding run removes the estimate. Duplicate findings cannot be marked avoidable. Balance and transactions stay unchanged. |
| AC-23/24/26 · Storage | Review decisions survive reopening and a matching backup round trip; stale writes and failed writes do not overwrite current decisions. Clear only the selected dataset. Existing ledger, settlement, CSV, and backup regression suites still pass. |

Run from the repository root:

```powershell
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## 2. Run the local browser walkthrough

Start only the frontend, with Express stopped, in a disposable browser context. Keep the same origin for reloads and inspect Network across the whole run. Set dates relative to the current India business date for UI fixtures (payday ten calendar days ahead).

1. **SpendGuard and runway:** Enter the AC-12/13 profile and unpaid bill and verify both purchase outcomes. Load the AC-14 and AC-15 inputs in turn, verify the allowance, cash, reserve-adjusted cash, and exact first-shortage date. Clear a required estimate, then set it to zero, and check that the panel moves from incomplete to calculated. Settle an eligible bill and verify the new forecast does not reserve its payment twice.
2. **MoneyLeak:** Add or import two distinct same-day expenses and a separate ₹499 merchant pair 30 days apart. Inspect both evidence lists. Mark the monthly finding avoidable and confirm ₹499/month and ₹5,988/year, plus unchanged recorded cash. Reload and confirm the review survives. Dismiss it, confirm savings drop to zero, then mark it avoidable again and edit a supporting transaction so the recurrence no longer qualifies. The saved estimate must disappear.
3. **Restore and clear:** Export a disposable backup with an active reviewed finding. Replace or clear its records, restore the backup, and reload. Verify the review counts only when its restored evidence matches, and no old panel selection carries over. Use storage tests to prove personal/demo isolation if the UI does not expose a dataset switch.
4. **Usability and network:** Check a narrow viewport, keyboard access to review and profile actions, and clear missing-input and no-findings states. Local actions must not upload financial data or require the AI gateway. Normal asset requests are expected; this does not prove offline reload or deployed behavior.

## 3. Record results and hand off to Day 4

- Record the revision and working-tree changes tested, test totals, lint/build status and warnings, browser/origin, gateway state, and expected versus observed fixture results. Mark each result **Pass**, **Fail**, or **Blocked**; include repro steps for gaps and use synthetic data in evidence.
- **Exit gate:** AC-12–20 fixtures, local storage regressions, frontend tests/lint/build, and the end-to-end local browser flow all pass. Leave Day 3 open if a required flow fails or is unverified.
- **Day 4 handoff:** Record the verified domain entry points and result states, including missing inputs, plan versus cash shortage, and first-shortage date. Sense AI should explain verified local results rather than duplicate formulas or hide warnings. Live-provider behavior and deployment checks are outside this sign-off.
