# Day 4 · Section 5 — Refine the responsive interface

**Status:** Plan only · **Timebox:** 90 minutes. Expands [Day 4 §5](./day-04.md#5-refine-the-responsive-interface--1-h-30-min), following the [PRD](./prd.md) (FR-19, NFR-13–17, AC-05/08/09/12/14/19/21/22) and [backend design](./backend-design.md) (§§7, 9.2, 11.2 and 14). Reuse the [Section 4 findings](./day-04-section-04-plan.md). Prioritize issues that block a workflow over visual polish; don't redesign the app or change financial formulas.

## 1. Walk through the existing interface — 20 min

Use a fresh browser context with synthetic records. Start with a desktop viewport and a narrow mobile viewport (for example, 1366 px and 360 px). Run the critical path by keyboard as well as pointer. If peer testers are available, use the PRD's 3–5 person target; otherwise document structured self-testing. Time onboarding against the two-minute target and record actual results.

| Workflow | What to observe |
| --- | --- |
| Profile setup | A new user can find the [profile editor](../frontend/src/features/LedgerEditor.tsx), enter an opening balance and planning inputs, and fix invalid fields. Labels remain associated with controls, and blank estimates are distinguishable from zero. |
| CSV import | The [CSV preview](../frontend/src/features/CsvImport.tsx) keeps invalid rows, repeats and possible overlaps distinguishable. Users can correct rows, select a batch and confirm without losing access to important controls. Nothing imports on preview. |
| Voice and text | In [SensePanel.tsx](../frontend/src/features/SensePanel.tsx), consent is visible before transfer, recording and processing states are clear, and users can review or discard drafts. Verify edited and selected drafts save only on confirmation. Denied permission or gateway failure still leaves typed or manual entry accessible as appropriate. |
| Financial tools | [SpendGuard](../frontend/src/features/SpendGuard.tsx), [MoneyRunway](../frontend/src/features/MoneyRunway.tsx), and [MoneyLeak](../frontend/src/features/MoneyLeak.tsx) remain discoverable with Sense AI unopened. Check a purchase, find a projected shortage, and review a finding. Recorded cash, projected cash and planned allocations stay distinct. |

## 2. Fix workflow and accessibility blockers — 35 min

- Reuse existing styles and the [shared dialog](../frontend/src/features/EditorDialog.tsx). Fix clipping, page-level horizontal overflow, and inaccessible confirmation controls. Let long merchant names, Hindi text, dates and amounts wrap without hiding their labels or warnings.
- Check logical Tab order, visible focus, keyboard activation, dialog dismissal and focus return. Ensure validation messages identify their field, and progress, success and errors are available to assistive technology without repeatedly announcing unchanged content.
- Keep consent next to the action it governs. Make recording, processing, selected count, and explicit confirmation easy to distinguish. Prevent repeat submission while work is pending and offer a clear recovery action on failure. Keep batch review rather than adding one confirmation per item.
- Preserve the non-AI route to all financial tools. Keep missing inputs actionable and shortage warnings visible; status must not depend on color alone. Record remaining cosmetic issues separately instead of expanding scope.

## 3. Check local responsiveness — 15 min

Use 200 synthetic transactions with representative bills, duplicate and recurring charges. Time ready-to-calculate inputs through the local calculations for SpendGuard, MoneyRunway and MoneyLeak in the browser. Exclude file reading, network requests and user review. Run several times and record the device/browser, dataset size and measured times against the PRD target of **under 500 ms for common calculations**. Check that navigating and opening review controls remain usable with the dataset loaded; diagnose any measured slowdown before introducing optimization changes.

## 4. Re-run and hand off — 20 min

- Recheck the affected flows on desktop and mobile, including keyboard-only batch review, visible financial warnings, and a failure followed by recovery. With the gateway stopped, verify manual entry, CSV import and the financial tools still work and do not send records over the network. Label injected and live voice checks separately.
- Run `npm --prefix frontend test`, `npm --prefix frontend run lint`, and `npm --prefix frontend run build`. Record the tested revision, viewport sizes, onboarding and calculation timings, resolved issues, and remaining gaps with reproduction steps.
- **Exit criteria:** Users can reach and confirm or cancel the core workflows on both layouts, find missing-input and failure guidance, and use the local tools without Sense AI. Hand deployment-specific verification and any remaining demo blockers to [Section 6](./day-04.md#6-deploy-test-end-to-end-and-hand-off--1-h-45-min). Do not treat local success as a deployed pass.
