# Day 2 · Section 7 — Test and hand off

**Status:** Plan only; no checks are marked as passed here. Follow [Day 2 §7](./day-02.md#7-test-and-hand-off), the [PRD acceptance criteria](./prd.md), and the [backend testing strategy](./backend-design.md#14-testing-strategy).

## 1. Confirm prerequisites and run the existing checks

- The frontend already has a Vitest test command and an IndexedDB test adapter. Reuse the [existing suites](../frontend/tests/) and [package scripts](../frontend/package.json); don't add another test runner. Check implementation status rather than assuming that a written plan is a shipped feature. In particular, the [Section 6 backup plan](./day-02-section-06-plan.md) is not evidence that export/restore/clear works.
- Run from the repository root:

  ```powershell
  npm --prefix frontend test
  npm --prefix frontend run lint
  npm --prefix frontend run build
  ```

- Record results separately, including the test count and any build warnings. Fill gaps in coverage for the cases below; don't duplicate tests that already assert the expected behavior. Triage failures by layer and rerun the affected suite after a fix, then rerun all three checks before sign-off.

## 2. Verify domain and storage acceptance fixtures

| Fixture | Expected result |
| --- | --- |
| Shared rules and persistence (AC-02) | Exact integer paise with no float rounding, invalid amounts rejected, date boundaries use Asia/Kolkata around midnight, and missing values differ from explicit zero. Close and reopen storage and verify saved records. |
| Ledger signs and opening cutoff (AC-03/04) | ₹5,000 opening on Dec 20; exclude the Dec 18 expense from the balance, include ₹500 on Dec 20 and ₹200 on Dec 22: ₹4,300. Edit the ₹500 to ₹300: ₹4,500; delete it: ₹4,800. Verify income/refund/transfer-in and expense/transfer-out signs; refunds and transfers remain separate from ordinary income/spend totals. |
| Bill settlement (AC-10) | A linked ₹4,000 expense reduces cash once; the paid bill isn't reserved again. Competing settlement attempts cannot link one expense twice. Deleting or changing the linked expense so it no longer qualifies reopens the bill; merely deleting the obligation does not delete its expense. |
| SpendGuard (AC-12/13) | ₹10,000 cash, ₹4,000 pending bills, ₹2,000 reserve and ₹150/day essentials for 10 days leave ₹2,500 unallocated. A ₹3,000 purchase leaves ₹7,000 cash and a ₹500 plan shortfall; a ₹1,500 purchase leaves ₹8,500 cash and ₹1,000 unallocated. Neither check changes the ledger. Check overdue/unpaid versus settled bills and missing inputs versus zero. |
| CSV and provenance (AC-05–07) | Show invalid rows without writing them; confirm only selected valid rows. Import the [canonical sample](../data/sample-transactions.csv) and retain both TX005 and TX006 as separate payments. Re-importing the same file adds zero records. A matching manual or AI-origin entry is a review candidate, not an automatic merge. Reject stale approvals and scoped reference conflicts without overwriting records. Use a stored synthetic AI-origin fixture; no provider call is needed. |
| Backup, rollback and isolation (AC-23/24/26) | Round-trip profile, reviews, records, CSV keys and bill links. Cancel or reject invalid/wrong-version/wrong-dataset input without touching records. Simulate failure during a batch or replacement and verify no partial writes or misleading success. Confirm clearing demo leaves personal intact. |

Use explicit business dates in automated fixtures. For browser runs, choose valid dates relative to the current India business date (keep the payday ten days ahead for the SpendGuard fixture). If the canonical CSV dates are in the future in the test environment, use a date-shifted disposable copy that preserves the two distinct source references, then re-import that exact same copy.

## 3. Run the real-browser flow with the gateway stopped

Use a separate browser profile or disposable test origin with synthetic records. Keep the exact host and port for reload tests. Start only the frontend:

```powershell
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5205 --strictPort
```

1. Open DevTools Network and enable **Preserve log**. Save a profile, add and edit an expense, and confirm the recorded balance. Reload on the same origin and confirm persistence.
2. Create a pending bill and check a purchase with the SpendGuard fixture before settlement. Then settle the bill with a matching expense and verify the balance changes once, the bill stops being reserved, and the next purchase check uses the updated inputs.
3. Import the sample twice, verify the preview and exact-repeat result, and confirm the count doesn't increase on the second import.
4. Export a backup, change a visible record, preview the backup and cancel once. Repeat and confirm replacement, then reload and verify the original data and balance. Try an invalid backup and confirm nothing changed. Exercise cancel and confirmed clear only on disposable data; verify two-dataset isolation in storage tests if the UI doesn't expose switching.
5. Inspect the network log. Normal dev-server asset requests are expected; none of the tested local actions should send financial data, CSV, or backup contents to Express, Sarvam, or any external endpoint. The check proves independence from the gateway, not offline reload with the frontend server stopped.

## 4. Record evidence and hand off to Day 3

- Record the revision and any working-tree changes under test, test/lint/build outcomes, browser and origin, gateway state, and expected versus observed fixture results. Mark each check **Pass**, **Fail**, or **Blocked**; for gaps include the repro and next action. Use only synthetic data in any captured evidence.
- **Day 2 exit gate:** Domain and storage acceptance fixtures pass, frontend test/lint/build pass, and the full real-browser flow passes without the gateway. Missing Section 6 behavior or an unverified browser step leaves the gate open.
- **Day 3 input:** Reuse the same profile, ledger, and obligations snapshot, shared paise/date rules, CSV sample, and the signed-cash and settlement fixtures. Carry forward the SpendGuard assertions when adding MoneyRunway and MoneyLeak; don't create a second ledger or persist derived balances. Keep expanded AI coverage and deployed smoke tests separate from Day 2 sign-off.
