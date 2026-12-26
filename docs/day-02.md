# Day 2 — Local financial data and first SpendGuard decision

**Outcome:** A user can save a profile, manage transactions and bills, check
whether a purchase fits their plan, import a canonical CSV, and recover their
data from a local backup. All of this works in the browser without Express,
Sarvam, a login, or a network request to process financial data.

This plan follows the [backend design](backend-design.md) and the
[PRD acceptance criteria](prd.md#12-acceptance-criteria). Dexie is already
declared in the [frontend package](../frontend/package.json); the schema and
financial workflows still need to be implemented. Keep the UI minimal:
forms, a ledger, a purchase check, and import/restore previews. Full
MoneyRunway, MoneyLeak, voice and text AI integration are later work.

## Build order and review checkpoints

These are timeboxes for a focused solo build, not guarantees. Add tests
alongside each slice. If time slips, cut visual polish and optional UI before
cutting validation, confirmation, or data-integrity checks.

| Order | Deliverable | Timebox | Ready for review when… |
| - | - | - | - |
| 1 | Shared rules and Dexie schema | 1 h | Domain validators and version 1 stores work; personal and demo datasets are separate. |
| 2 | Financial profile, transaction CRUD and recorded balance | 1.5 h | Save a profile and ledger, edit/delete a row, and reload to the correct derived balance. |
| 3 | Obligations and settlement | 1 h | Record or select a matching expense, pay exactly once, and reopen the bill if the linked expense no longer qualifies. |
| 4 | First SpendGuard decision | 45 min | Show cash after purchase and the plan shortfall separately; simulation does not write. |
| 5 | CSV preview, validation and deduplication | 1.5 h | Import the supplied sample locally; re-import adds nothing; lookalike payments are not silently merged. |
| 6 | Local backup and restore | 1 h | Restore a valid export, decline a replacement, and reject a broken backup without losing existing data. |
| 7 | Integration, browser checks and buffer | 1.25 h | The full local workflow works from the app UI; tests, lint, and production build pass. |

## 1. Shared rules and IndexedDB

**Goal:** Establish one browser-side definition of a valid financial record
and a versioned place to store it. Profile forms, manual entry, CSV, and
backup restore will reuse this foundation rather than each defining money,
dates, and transaction types differently. No UI or Express changes in this
section.

## 2. Profile, ledger and recorded balance

- Build a profile form for the opening balance/date, next income date,
  optional expected income amount, savings reserve and daily estimates.
  Allow explicitly entered zero estimates, but do not turn blanks into
  zeros. Preview the effect before replacing an existing opening snapshot.
- Support listing, adding, editing, and deleting confirmed transactions:
  income, expense, refund, and transfer in/out. Use positive amounts with
  direction determined by type. Reject future-dated ledger entries, and
  keep refunds/transfers separate from ordinary income and spending totals.
- Derive recorded balance as opening balance plus signed transactions from
  the opening date through today, inclusive. Keep older transactions visible
  as history. Until there is a valid opening snapshot, display the balance
  as unavailable. Store records, not the computed balance; refresh after
  a successful commit.

**Review fixture (AC-03/04):** With ₹5,000 opening balance on December 20,
ignore a December 18 expense when computing the current balance. Subtract
₹500 on December 20 and ₹200 on December 22 to get ₹4,300. Editing the
₹500 row to ₹300 yields ₹4,500; then deleting it yields ₹4,800.

## 3. Obligations and settlement

- Add/edit/delete one-off bills with a label, positive amount, and due date.
  Allow a user to mark a bill paid by selecting or creating a matching
  confirmed expense. Match amount and expense type; never auto-link on amount.
- Create and link a new expense atomically. An expense can settle only one
  bill. If the expense is deleted, or an edit invalidates a link, reopen
  the bill in the same write. Deleting a bill does not delete the expense.
- Use pending obligations due before next income, including overdue bills,
  for the current planning total. A settled expense affects the ledger
  once and its obligation is no longer reserved.

## 4. First SpendGuard decision

- Read a consistent snapshot of the profile, ledger, and obligations.
  Calculate current cash, cash after purchase, and unallocated funds after
  obligations, essentials, the reserve, and the proposed purchase. Show
  separate current-cash and plan warnings with the assumptions used.
- If required inputs are missing or the next income date is today or past,
  show what needs updating. A missing discretionary estimate does not block
  SpendGuard. The purchase check never modifies the ledger.

**Review fixture (AC-12):** ₹10,000 cash, ₹4,000 in bills, ₹2,000 reserved,
and ₹150/day essentials for 10 days give ₹2,500 unallocated. A ₹3,000
purchase leaves ₹7,000 cash but puts the plan ₹500 short.

## 5. CSV import

1. Parse the [canonical sample format](../data/sample-transactions.csv)
   locally with Papa Parse and reuse the ledger validators. Preview valid,
   invalid, repeated, and overlapping rows before any write. Report errors
   by row number.
2. Use the file digest plus parsed row position for exact repeats. Use a
   source reference only within a known source namespace; a conflicting row
   under that same reference must be resolved, not silently overwritten.
   Treat date/type/amount matches without reliable identity as review
   candidates, not proof of duplication.
3. Confirm and save only the selected valid rows in one transaction. Check
   uniqueness and preview assumptions again at commit; if another tab
   changed the relevant data, refresh the preview.

**Review fixture (AC-05–07):** Import the sample and verify that `TX005`
and `TX006` can both be retained as distinct charges; the second import of
the same file adds none. A similar manual charge is shown for review.

## 6. Backup, restore and clear

- Export a consistent, versioned JSON snapshot with the dataset type and
  import metadata. Warn that the downloaded file contains financial data.
- Validate envelope version, size, dataset, records, unique keys, and
  obligation links before showing a replacement preview. Confirm, then
  replace atomically and derive the balance again. Do not merge in v1.
- Include a separate, explicitly confirmed clear action for the selected
  dataset only. Test that clearing demo data leaves personal data intact.

## 7. Test and hand off

| Layer | What to verify |
| - | - |
| Domain (Vitest) | Exact paise, India date boundaries, ledger signs/date cutoff, missing vs zero, and the SpendGuard fixture. |
| Storage integration (Vitest with an IndexedDB test adapter) | Persistence, competing payment links, reopening a bill, exact re-import, invalid backup rejection, and rollback without a partial write. |
| Real browser | Create profile → add/edit expense → settle bill → check purchase → import twice → export and restore. Reload the same origin to confirm persistence, and check that browser network activity contains no uploaded financial data. |

Add a frontend test command as part of implementation. Run it alongside
`npm run lint` and `npm run build`. Mark Day 2 complete only when the
acceptance fixtures pass and the browser flow works without the gateway.
Carry the same local data operations and fixtures into Day 3.
