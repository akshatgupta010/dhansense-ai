# Day 3 · Section 4 — Dashboard integration

**Status:** Implementation plan only · **Timebox:** 1.5 hours. This expands [Day 3 §4](./day-03.md#4-dashboard-integration), following the [PRD](./prd.md) (FR-13–17, NFR-13/14/16, AC-12–20) and [backend design](./backend-design.md) (§§7, 8.2, and 8.4).

**Outcome:** Users can open the existing overview, see their runway estimate, and review potential duplicate or recurring charges without opening Sense AI or starting the gateway. This section integrates the outputs from the [MoneyRunway plan](./day-03-section-02-plan.md) and [MoneyLeak plan](./day-03-section-03-plan.md); it does not rewrite their rules.

## 1. Connect both panels to the overview

- Add labelled MoneyRunway and MoneyLeak panels near SpendGuard in [LedgerView.tsx](../frontend/src/features/LedgerView.tsx). Keep SpendGuard, obligations, transaction history, and the existing profile action intact. Reuse the app's panel, status, date, and currency formatting conventions.
- Pass the active dataset's existing snapshot and India business date from [App.tsx](../frontend/src/App.tsx). Render the domain results directly; panels format values but do not calculate financial totals, find patterns, or read Dexie independently.
- Reuse the existing snapshot updates for profile and transaction saves, bill settlement, CSV import, review writes, and other-tab changes. Recompute when the India business date changes; after restore or clear, drop transient selection and stale messaging from the previous data. Keep empty and error states distinct from loading.

## 2. Display MoneyRunway

| Result | Dashboard behavior |
| --- | --- |
| Ready | Show days until payday, daily discretionary allowance, projected cash before payday, and cash after protecting the reserve. Label recorded cash and projected cash separately. Show the forecast assumptions and the first negative closing date when present. |
| Planning or cash shortfall | Keep warnings visible even when other values are positive. Distinguish a plan shortfall, falling below the reserve, and an actual projected cash shortage. A zero allowance or zero closing cash is not by itself a cash shortage. |
| Incomplete | State what to update, such as the opening balance, next income date, or spending estimates. Link to the existing profile editor. Keep known recorded cash visible without presenting it as a forecast. Explicit zero is a valid input. |
| Unavailable | Explain that the projection could not be calculated safely. Do not substitute zero or leave the previous forecast displayed as current. |

Use wording such as “Based on your recorded data and estimates.” Show existing ledger freshness information where relevant; do not imply a live bank balance or expected income already received.

## 3. Display and review MoneyLeak findings

- Separate **Possible duplicates** from **Possible monthly charges**. Show the merchant, exact amount, dates, matching transactions, and why each group was flagged. Use “possible” rather than presenting a match as a proven duplicate or subscription.
- Offer **Dismiss** for either finding type and **Mark avoidable** only for monthly findings. Keep the current decision visible and allow a valid decision to be revised. Show estimated monthly and annual savings from currently confirmed avoidable findings only; note that the annual estimate assumes 12 similar payments at the same price.
- Send the specific finding key and decision through the local review operation from Section 3. Disable repeat actions while saving. Update the display after commit; on a stale review, refresh evidence and ask for a new decision rather than carrying it forward. On a failed write, show a retryable error without implying that the decision or savings were saved.
- Show a useful no-findings state when no eligible pattern exists. Distinguish this from a read or calculation failure. Neither reviewing a finding nor opening a panel may add, delete, or change ledger transactions.

## 4. Verify integration before Section 5

- With the gateway stopped and synthetic data in a disposable browser context, check desktop and narrow layouts, keyboard access to the profile editor and review buttons, and announced save/error feedback. Verify both panels render without financial data requests.
- Run the AC-14 positive forecast and AC-15 shortage fixtures through the UI. Remove a required estimate, enter an explicit zero, and change a bill; verify the panels reflect the new snapshot rather than stale numbers. Recheck the original SpendGuard purchase outcomes.
- Confirm a ₹499 monthly finding and check ₹499/month and ₹5,988/year. Dismiss it or edit its evidence and verify the estimate disappears. Verify possible duplicates have no avoidable action, review decisions survive reload, and restored or cleared data replaces the previous display.
- Run frontend tests, lint, and build. Section 4 is done when both panels are usable directly from the overview, react to local changes, and clearly distinguish incomplete inputs, no findings, and errors. Carry the browser observations into Section 5 for the full Day 3 acceptance run.
