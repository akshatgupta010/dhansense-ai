# Day 3 · Section 3 — MoneyLeak

**Status:** Implementation plan only · **Timebox:** 2 hours. This expands [Day 3 §3](./day-03.md#3-moneyleak), following the [PRD MoneyLeak requirements](./prd.md#55-moneyleak--p0), BR-08, FR-16/17, AC-19/20, and [backend design §8.4](./backend-design.md#84-moneyleak-review).

**Outcome:** Derive explainable duplicate and monthly recurrence candidates from confirmed local transactions. Store only explicit review decisions. Dashboard integration and browser walkthrough belong to Sections 4 and 5.

## 1. Derive findings from confirmed history

- Add a pure MoneyLeak domain calculation using the [transaction and review types](../frontend/src/domain/records.ts). Use the selected dataset's confirmed expense history, including pre-opening entries. Exclude non-expenses and rows without a usable merchant. Trim, collapse whitespace, and normalize case consistently; do not guess a merchant from the description or use fuzzy matching. Compare exact integer paise and calendar dates.
- **Possible duplicates:** Group expenses by normalized merchant, date, and amount. Emit one finding per group with at least two distinct transaction IDs. Include the matching records and reason. This is not CSV import replay detection; there is no automatic merge, suppression, or deletion of confirmed payments.
- **Possible monthly recurrence:** Group by normalized merchant and amount, sort distinct calendar dates, and find consecutive gaps of **25–35 days inclusive**. A gap outside the window breaks the run. Keep the latest qualifying run (at least two distinct dates) and emit at most one monthly finding per group. Same-day charges do not make extra months. Show the supporting records, dates, and observed intervals; do not claim the pattern proves a subscription.
- Return findings in a deterministic order. Derive a stable key from the rule/version, group fields, and canonically sorted evidence (transaction IDs and revisions). Input order and unrelated transactions must not change the key. A changed or superseded evidence set must not silently inherit an earlier decision.

## 2. Save decisions without changing the ledger

| Decision | Possible duplicate | Monthly recurrence |
| --- | --- | --- |
| Dismissed | Allowed; no savings | Allowed; no savings |
| Avoidable | Not allowed | Allowed; counts only while the evidence is current |
| Unreviewed or superseded | No savings | No savings |

- Reuse the existing reviews table and `findingReviewSchema` in [records.ts](../frontend/src/domain/records.ts). Add a review operation to the selected [Dexie storage instance](../frontend/src/storage/db.ts). Persist only `findingKey`, `decision`, and `updatedAt`; do not store computed findings or add a schema migration.
- Within one read/write transaction covering transactions and reviews, rederive the current finding from stored evidence and verify the submitted key and allowed decision before writing. If the evidence was edited, deleted, or superseded since preview, reject the save and let the caller refresh. If the same finding was reviewed elsewhere after preview, require the caller to refresh rather than silently overwriting the newer decision.
- Read reviews from the same snapshot as transactions. Ignore reviews whose keys no longer match current findings, including on restore. Let existing backup and clear flows carry or remove reviews with their dataset. Do not write to transactions, obligations, or profile as part of a review.

## 3. Calculate potential savings

Add one amount per **current monthly finding** explicitly marked avoidable. Annualize as monthly total × 12, assuming unchanged prices and 12 similar months. Use exact paise and flag unsafe totals rather than displaying an overflowed estimate. Duplicate, dismissed, unreviewed, and superseded findings contribute zero. Estimates do not change recorded cash, balance forecasts, or any actual payment.

## 4. Verify and hand off

| Case | Expected result |
| --- | --- |
| AC-19 · Duplicate evidence | Two distinct same-day payments with the same amount and merchant after normalization yield a duplicate candidate; the same ID cannot count twice. Different dates, amounts, or merchants do not qualify for that duplicate group. |
| AC-19 · Recurrence boundaries | Gaps of 25, 30, and 35 days qualify; 24 and 36 do not. Same-day entries do not count as additional months. With multiple qualifying runs, only the latest is used. |
| AC-20 · Savings | An avoidable ₹499 monthly candidate yields ₹499/month and ₹5,988/year. Dismissal removes those estimates. A duplicate cannot be marked avoidable, and the balance does not change. |
| Evidence and concurrency | Reordering the same records preserves identity. An evidence edit, deletion, or later run invalidates the prior decision. A stale review attempt leaves the newer data untouched. |
| Persistence and isolation | A valid decision survives reload and a matching backup round trip. Clearing demo data does not remove personal decisions. No review mutates financial records. |

Run focused domain and IndexedDB tests, then the frontend test, lint, and build checks. Hand off the finding types, evidence, current review state, and savings result to Section 4 so the UI can display them without recomputing the rules. Label all findings as possible matches and all savings as estimates; do not require Sense AI or a gateway.
