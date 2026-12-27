# DhanSense AI — Design system and UX plan

**Status:** Dark-first interface and P0 workflows implemented locally. This document records the design decisions and verification scope, not a full accessibility certification. The reference colors and font identification were estimates.

**Design goal:** On first open, a user should know what DhanSense does, be able to try it without sharing financial information, and understand the difference between their recorded balance and what they can spend before payday.

## 1. Review of the reference

| Reference choice | What works or needs fixing | DhanSense decision |
| --- | --- | --- |
| Near-black canvas and thin neutral borders | Quiet styling works well for dense financial data. Switching between slate and black makes the elevation hierarchy less predictable. | Use one neutral canvas; layer panels, wells and interactive surfaces consistently. Use hairlines for decoration, not as the only cue for a control. |
| White primary buttons | Strong contrast, but several white buttons in one view compete for attention. | Give each active task one primary action. Use outlines for secondary actions and text buttons for low-emphasis actions. |
| Muted text at `#71717A` | It looks understated, but contrast is only **3.67:1** against the proposed input fill `#18181B`. It is too faint for small labels, help or placeholders. | Use `#9595A0` for readable muted text. Keep essential information visible even when inputs are filled; placeholders are examples, not labels. |
| Hairline `#27272A` on `#18181B` | About **1.19:1** contrast. Fine for a decorative divider, weak as the sole boundary of an input or button. | Give controls a distinct border and a visible focus ring. Do not depend on a low-contrast hover state. |
| Mostly monochrome, except destructive red | Calm, but it makes a paid bill, a missing estimate and a shortage too easy to confuse. | Use restrained green, amber and rose tones for status, always with a word or icon. Preserve a subtle lavender focus/link color from DhanSense's existing visual identity. |
| Small uppercase eyebrows and geometric type | Can work for decoration; small captions are hard to scan on mobile, and type inferred from a screenshot is not a requirement. | Keep the existing locally bundled DM Sans and system fallbacks. Test Hindi and rupee glyphs. Use sentence case, visible labels and tabular currency figures. |
| Sidebar, breadcrumbs, login and group cards | Those patterns serve a different product. Copying them would add navigation and account expectations to a local-first, single-pool app. | Keep the DhanSense overview, use a compact header and direct section links as needed, and design the hierarchy around payday, bills and transactions. No login, groups or copied marketing layouts. |
| Icon-only delete | Easy to miss or hit by accident, especially when row actions are close together. | Label icon actions with the target item, use adequate hit areas, and confirm irreversible deletion with the item name and impact. |
| Light toggle and progress bars | A light toggle doubles the states to verify. A filled bar may imply a measured target or bank-verified progress. | Ship dark-first; add a light option only if it can be tested across all states. Prefer amounts and dates for estimates. Use a bar only when its denominator and meaning are clear. |

## 2. DhanSense design tokens

Use semantic CSS variables in [index.css](../frontend/src/index.css) and replace feature-level hard-coded colors incrementally. The current frontend already uses React and CSS; Tailwind and shadcn/ui are not required for this design. Set dark browser controls alongside the theme and verify date pickers, selects, dialogs and autofill in real browsers.

| Token | Default | Use |
| --- | --- | --- |
| `--surface-canvas` / `--surface-panel` | `#09090B` / `#141416` | Page and flat panels |
| `--surface-recessed` / `--surface-control` | `#0C0D0F` / `#18181B` | Inset evidence, inputs and menus |
| `--border-subtle` / `--border-control` | `#27272A` / `#666673` | Decorative divisions; separate visible control boundary |
| `--text-primary` / `--text-secondary` / `--text-muted` | `#FAFAFA` / `#A1A1AA` / `#9595A0` | Headings and figures; body; metadata and placeholder examples |
| `--action-primary` / `--action-on-primary` | `#FFFFFF` / `#09090B` | Primary button fill and label |
| `--focus` / `--link` | `#C4B5FD` | Focus ring and actionable links, not financial states |
| `--status-positive` / `--status-positive-bg` | `#86EFAC` / `#102019` | Paid or confirmed success; don't use for ordinary neutral amounts |
| `--status-caution` / `--status-caution-bg` | `#FCD68C` / `#251C10` | Pending review, outdated data, or plan/reserve shortfall |
| `--status-critical` / `--status-critical-bg` | `#FDA4AF` / `#2A171C` | Destructive action, overdue bill, invalid input, or projected cash shortage |

- **Contrast targets:** at least 4.5:1 for ordinary text and 3:1 for meaningful control boundaries and focus against adjacent surfaces. Proposed muted text has about 5.98:1 against the input fill; the proposed control border is about 3.13:1 against that fill. Test actual renderings, especially hover, selected, autofill and focus. Do not convey state by color alone.
- **Type:** DM Sans Variable with system fallbacks. Page heading 24–32 px; section heading 17–20 px; body 14–16 px; labels and supporting text 13–14 px; key monetary figure 28–40 px. Keep tabular digits and Indian grouping (for example, ₹1,25,000), preserve minus signs and exact paise, and never truncate a financial figure to fit.
- **Geometry:** spacing steps of 4, 8, 12, 16, 24 and 32 px; 8 px control radius, 12 px panel radius, up to 16 px for prominent containers. Aim for 44 px interactive hit areas, especially on mobile. Use flat surfaces and borders rather than shadows as the default. Respect reduced-motion preferences.

## 3. First-time experience

The [app shell](../frontend/src/App.tsx) opens the personal ledger by default. The header switch remembers the active dataset in the current tab when session storage is available. The [storage layer](../frontend/src/storage/db.ts) creates [sample records](../frontend/src/storage/sample.ts) only when the sample database is first created. Use **Manage sample data → Reset sample data** to preview and confirm a fresh example after editing, clearing, or outgrowing its dates. The initial example has ₹10,000 recorded cash but only ₹2,500 unallocated: a ₹3,000 purchase leaves ₹7,000 cash and exceeds the plan by ₹500.

| State | Experience |
| --- | --- |
| Loading or storage error | Wait for the real snapshot before deciding whether this is a first visit. A read error must not look like an empty ledger; show recovery without offering to overwrite data. |
| Empty personal dataset | Show a compact welcome on the overview: **“See what you can spend before payday.”** Offer **Set up my finances** and **Try with sample data**, plus a quiet **Restore a backup** link to the existing local data controls. No account, microphone prompt or AI consent at launch. |
| Setup | Reuse the [profile editor](../frontend/src/features/LedgerEditor.tsx). Ask for opening amount and start-of-day date together. Clarify that the amount comes from the start of that day in India time, not the current bank balance. Let users add payday, essentials, discretionary estimate and reserve when relevant; unknown stays blank, and zero must be entered explicitly. |
| First useful outcome | Once recorded cash is available, show it and one suggested next action based on the actual missing data. For example: **Add your next payday** or **Check a purchase**. Missing planning inputs don't block manual entries, imports, or settings. Do not require onboarding completion to browse. |
| Sample mode | Seed a separate demo dataset only when selected; use synthetic charges, a future payday relative to initial seed time, a bill, and one example that exposes a planning shortfall. Mark the mode visibly as **Sample data** with **Switch to personal**. Do not repeatedly reseed or overwrite edits. If demo dates go stale, offer an explicit reset scoped to demo. |
| Existing records | Open the overview directly. If profile inputs are incomplete, offer the next step inline without replaying welcome, changing balances or hiding transactions. |

Explain local storage where it affects decisions: **“Your ledger stays in this browser. It isn't synced.”** Explain the separate Sarvam transfer only when the user tries Sense AI. Keep backup restore preview, dataset matching and explicit replacement confirmation; choosing a file never writes data. Bind every editor and storage action to the active dataset. A switch must close or resolve pending edits and reset temporary drafts/reviews/search state so unsaved or late results cannot be applied to the other dataset.

## 4. Dashboard and component patterns

### Overview hierarchy

1. **Header:** DhanSense wordmark, visible dataset switch, profile and local data. A keyboard-accessible skip link goes to the overview. No new sidebar or multi-page routing for the MVP.
2. **Money at a glance:** Lead with **Recorded balance**, its opening date and last ledger change. Guide the first useful action with setup when required, otherwise keep **Add transaction** easy to find. The last edit is not proof the records are current.
3. **Plan until payday:** Put SpendGuard and MoneyRunway near each other, with obligations close by. On desktop use two fluid columns where content fits; on mobile stack in reading order. Use MoneyLeak as a review panel, not as part of cash totals.
4. **Transactions and Sense AI:** Keep transaction history, search and CSV import visible; Sense AI is an optional entry point for typing or speaking, not a prerequisite for basic planning. Its form should not dominate the first-use viewport.

| Component | Behavior |
| --- | --- |
| Buttons and controls | One white CTA per task; secondary outline for cancel, upload or alternate paths. Use native keyboard-operable controls. Give icon-only buttons a programmatic name and a visible label or tooltip when their meaning isn't obvious. Pending operations prevent duplicate saves; do not make an unavailable action look like work is underway. |
| Cards and amounts | Pair every number with its unit and meaning: **₹7,000 cash after purchase**, **₹500 over plan**, **₹400/day allowance**. Use a restrained panel hierarchy, not four similar KPI cards just to fill space. |
| Forms and dialogs | Persistent labels, associated help/errors, examples that don't disappear on focus, and clear required/optional states. Keep submit reachable in a scrollable mobile dialog. Tab order, Escape behavior and focus return should follow task order; don't dismiss a write in flight. |
| Rows and batch previews | Keep date, amount, direction and selection visible. Stack supporting details on narrow screens without hiding edits or totals. CSV repeats are not the same as potential duplicate payments. Use explicit status labels and a **Save selected (n)** or **Import selected (n)** action. |
| Alerts and status feedback | Keep important warnings near the result, not only in a toast. Expose asynchronous errors and confirmations to assistive technology without announcing every timer tick. Use stable placement so errors don't send the user hunting for the next action. |
| Destructive and replacement actions | Use a separate, labelled confirmation stating the affected dataset, item or number of records. Keep cancel prominent; never put deletion next to a primary confirmation without separation. Preserve the existing atomic backup, restore and clear behavior. |

### Financial state language

| State | Label and next step |
| --- | --- |
| Missing opening amount or estimate | **Not set**, not ₹0. Say what is missing and offer the relevant editor. |
| Old or nonfuture payday | **Update next payday**; withhold horizon-dependent figures while keeping known recorded cash visible. |
| Cash covers a purchase, plan doesn't | Show both: **₹7,000 cash after purchase** and **₹500 over plan**. Do not show “You can afford it” in isolation. |
| Below reserve vs. negative closing cash | **Below savings reserve** is a planning warning. **Projected cash shortage** is separate and should include the first projected negative closing date. An exact zero closing balance is not negative. |
| Possible duplicate or recurrence | Show evidence and explain why it matched. Use **Possible duplicate** or **Possible monthly charge**, not “duplicate confirmed” or “subscription detected.” Only reviewed, avoidable monthly charges contribute to **Potential savings**; don't add them to cash. |
| Sense preview and fallback | Before sending, say which selected input goes to Sarvam. During capture, show state and a stop control. Afterward, separate transcript, editable drafts and confirmation. On failure, offer typing, manual entry or the relevant local calculator. Do not hide a financial warning in an AI answer. |

## 5. Implementation order

| Priority | Slice | Review checkpoint |
| --- | --- | --- |
| P0 | **First-use flow and demo isolation.** Extend the existing shell, profile and Local Data entry points before adding routes. Verify every write, restore and clear targets the active dataset. | A new visitor can set up or try sample data without coaching, and a returning visitor skips welcome. Sample workflows never change personal records. |
| P0 | **Theme and shared controls.** Apply semantic tokens in [index.css](../frontend/src/index.css) and [App.css](../frontend/src/App.css); update the shared dialog, buttons, inputs and status treatments first. | Desktop and mobile controls remain visibly interactive, labelled and keyboard accessible. No flash of the old light palette in supported loading states. |
| P0 | **Overview and high-risk states.** Apply the hierarchy to [LedgerView.tsx](../frontend/src/features/LedgerView.tsx) and the financial panels. Keep the Day 3 rules and result objects unchanged. | Recorded, projected and spendable figures cannot be mistaken for each other; exact zero, missing inputs and negative cash read correctly. |
| P0 | **Review and recovery.** Apply the same patterns to [SensePanel.tsx](../frontend/src/features/SensePanel.tsx), [CsvImport.tsx](../frontend/src/features/CsvImport.tsx), and [LocalData.tsx](../frontend/src/features/LocalData.tsx). | Consent, partial selection, confirmation, failure recovery and destructive actions are predictable across flows. |
| Later | Optional light theme, public landing page, richer graphics or navigation. | Add only after the main workflows are verified; none is needed for the first-use test. |

For the current milestone, use the [Day 4 interface plan](./day-04-section-05-plan.md) to prioritize measured usability blockers. Treat the full theme rollout and any navigation restructuring as separate, reviewable changes rather than bundling them into an AI or deployment fix.

## 6. Verification and the Stranger Test

**Local implementation checks:** The synthetic Edge walkthrough covered first-run setup, partial and returning records, keyboard navigation, sample edits and reset, cleared ledgers, backup previews, restore, bill settlement, purchase outcomes, recurring-charge review and CSV selection. A delayed mocked AI response could not cross datasets. Text/voice draft checks used intercepted responses and a synthetic microphone, not live provider validation. Storage failure, stale reset and denied microphone paths were exercised separately.

Responsive checks included widths from 320 to 1440 CSS pixels, a 640 × 400 viewport and 200% CSS zoom. Automated accessibility checks covered welcome, invalid profile, sample dashboard, backup, import and voice states. A 200-record fixture took about 0.9 ms median and 1.6 ms maximum for the three combined local calculations in 20 browser runs, excluding rendering, I/O and network. These results are not evidence of human onboarding time, screen-reader usability or an unaided Stranger Test.

- **First-time test:** Ask a person who hasn't seen DhanSense to try it without instruction; ask before recording. A useful goal is **“Find out whether a ₹1,500 purchase fits the plan until payday.”** Start with a fresh browser and synthetic or sample data. Don't guide clicks. Record first action, completion without help, hesitation, elapsed time and one fix grounded in observation. Aim for onboarding within two minutes, per the [PRD](./prd.md); don't report a result until you observe it. If the new welcome flow isn't built yet, test the current app and record the actual friction rather than claiming the proposed flow works.
- **Responsive and accessible:** Test 360 px, tablet, desktop, and browser zoom at 200%. Verify no page-level horizontal overflow, dialog scroll and focus, keyboard-only batch selection and save, and readable Hindi, INR and long merchant text. Check text/control contrast and meaningful screen-reader feedback.
- **Workflow regressions:** Verify empty, loading, error and returning states. Check missing vs. zero, a reserve-only warning, a projected shortage, pending vs. settled bills, failed or declined AI, cancelled restores and backup round trips. Use the [PRD](./prd.md) (AC-01/05/08/09/12–22/23/26 and NFR-13–17) and [backend design](./backend-design.md) as the authority. Preserve exact financial outputs and the local-only path without Express.
- **Data safety and responsiveness:** Verify demo/personal switching and reload, confirmations and failed writes with disposable data. Test without the gateway, with no financial uploads from local workflows. For common calculations on 200 synthetic transactions, measure against the PRD's under-500-ms target excluding file reads, user review and network. Run frontend tests, lint and build after implementation.
