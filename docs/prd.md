# DhanSense-AI — Product Requirements Document

| Field | Value |
|---|---|
| Version | 1.1 — Hackathon MVP |
| Author | Akshat Gupta |
| Status | Revised draft |
| Track | Resolution 03 — Save More Money |
| Delivery window | Five days, solo development |
| Product principle | Think before you spend; keep financial records local by default. |

This revision supersedes the original draft for the hackathon. P0 = required for release; P1 = optional only after P0 is complete; P2 = future release. Requirements and targets are planned, not implemented or measured. Specific technologies, data schemas, APIs and folder architecture belong in the separate backend-design document.

## 1. Product Overview

DhanSense-AI is a local-first, multilingual personal financial intelligence assistant for college students and young individuals who manage a predictable allowance or salary independently.

It helps users evaluate discretionary purchases before spending, anticipate cash shortages, review recurring and potentially duplicate payments, and protect a planned savings amount. Users can import existing transaction history or record multiple expenses by voice rather than manually entering every payment.

The application operates without account registration or direct banking access. Personal financial records are stored in the browser by default, and external AI services receive only the context needed for an explicitly requested operation.

DhanSense-AI is a budgeting and decision-support tool, not a bank, investment adviser or payment execution service. Forecasts are estimates based on user-provided data, not guarantees.

## 2. Problem Statement

Students and first-time independent money managers may experience the following difficulties:

1. Running out of money before the next allowance or salary.
2. Losing track of frequent small payments and discretionary spending.
3. Overpaying for products because comparing available prices requires time and effort.
4. Struggling to reserve money for savings.
5. Lacking simple budgeting guidance and awareness of upcoming obligations.
6. Recognizing the financial impact of a purchase only after making it.
7. Overlooking recurring payments, subscriptions or potentially duplicate charges.
8. Finding continuous manual expense recording inconvenient.

These problems originate in personal experience and initial brainstorming. Their prevalence and severity among broader users, the willingness to import statements, and differences from competing products are hypotheses requiring validation.

**Product opportunity:** Combine pre-purchase financial analysis, cash-flow forecasting and reviewable expense signals with low-effort multilingual transaction ingestion. Price comparison remains an optional feature, not a core release promise.

## 3. Target Audience

### Primary audience

College students and young adults managing a predictable monthly allowance or salary, with a limited discretionary budget and basic digital payment habits.

### Secondary audience

Young salaried professionals with a predictable next income date, using the product for short-term spending management.

### Future audience

Freelancers with irregular income, households, shared finances and users with complex credit or multiple-account arrangements.

### Initial persona

An illustrative student receives INR 10,000 per month, makes frequent UPI payments, has several upcoming bills, wants to reserve INR 1,000 and prefers simple Hindi, English or Hinglish interactions. This is a design persona, not survey evidence.

## 4. Product Objectives

### Primary objectives (P0)

- Help users understand the financial consequences of an unplanned discretionary purchase before paying.
- Estimate whether recorded funds will last until the next expected income date.
- Surface potentially duplicate or recurring payments for review without declaring them unnecessary automatically.
- Reduce repeated manual expense entry through CSV import and natural-language voice input.
- Protect a user-defined savings reserve while maintaining an understandable view of available funds.
- Provide useful multilingual financial explanations without depending on AI for calculations.

### Secondary objectives (P1)

- Compare prices supplied by the user for comparable products.
- Extract transactions from payment screenshots, receipts and pasted SMS messages.
- Improve budgeting granularity and provide spoken responses.

### Validation hypothesis

A student should be able to import a statement, understand a potential cash shortage, evaluate a purchase and add missing expenses by voice without connecting a bank account or creating a login.

## 5. MVP Features and Business Rules

### 5.1 Financial Profile — P0

- Set one INR-denominated tracked pool of funds (one account/wallet or another clearly defined pool).
- Record the opening balance, balance date, expected next income date and estimated income amount if known.
- Set unpaid financial obligations with amounts and due dates.
- Set a planned savings reserve and estimated daily essential and discretionary spending.
- Update financial information when balances, estimates or expected income dates change.

Do not promise a live bank balance. Label the calculated value as **recorded balance** and show the last confirmed update.

### 5.2 Intelligent Transaction Ingestion & Management — P0

| Method | Priority | Scope |
|---|---|---|
| Manual entry | P0 | Fallback; add, edit and delete transactions. |
| CSV import | P0 | One documented canonical CSV format and sample; user maps or converts unsupported statements. |
| Batch voice recording | P0 | Short audio recording; extract one or more draft transactions; review before saving. |
| Payment screenshot / receipt | P1 | User-selected file; extraction and confirmation. |
| Pasted SMS | P1 | Selected text only; no inbox permission. |
| Direct OS sharing via PWA | P2 | Only after compatibility and privacy review. |

- Normalize all inputs to one transaction representation.
- Validate records, suggest categories, preview invalid and duplicate candidates, and confirm before importing.
- Keep basic transaction history and income/spending summaries.
- Process CSV files locally; do not upload entire bank statements to AI.
- Ensure re-imports do not unintentionally count the same records twice.
- User correction is available for all extraction and category errors.

### 5.3 SpendGuard — P0

Evaluate an unplanned discretionary purchase using the recorded balance, unpaid obligations, remaining daily essentials and planned savings reserve. Display projected balance after purchase, discretionary funds remaining, budget shortfall (if any) and the assumptions used.

The purchase simulation never changes records. It assesses fit with the plan, not whether an item is objectively worthwhile or necessary.

### 5.4 MoneyRunway — P0

Calculate days until next expected income, estimated daily discretionary allowance, projected cash balance, and possible shortage before the next expected income date.

Use entered daily essential and discretionary estimates plus recorded obligations. Do not require statistical models or a complete historical dataset. Historical spending can be displayed as context; automatically deriving a reliable forecast from it is P1.

### 5.5 MoneyLeak — P0

- Flag potential duplicate **payments** for review, distinct from duplicate import records.
- Flag recurring merchant payments using a simple, documented matching rule.
- Show supporting records and reasons; user can mark a finding avoidable or dismiss it.
- Estimate potential monthly and annual savings for user-confirmed avoidable recurring monthly payments.
- Never automatically delete transactions, cancel subscriptions, or add hypothetical savings to the balance.

Advanced anomaly detection, fee verification, and refund eligibility are not P0.

### 5.6 Sense AI — P0

- Accept text and short voice input for three supported intents: add transactions, evaluate a purchase, explain runway or current available funds.
- Use Sarvam speech recognition for permitted audio and an LLM to extract structured intent and transaction drafts.
- Request clarification for missing information; reject unsupported or invalid actions.
- Use locally calculated financial results for explanations and display exact figures from the financial engine.
- Support English and Hindi, with Hinglish as a tested code-mixed interaction mode if feasible.
- Keep text input and deterministic features available if AI fails.

No autonomous agents, arbitrary tool execution, open-ended investment guidance or unrestricted financial chatbot are required.

### 5.7 Local Data Controls and Demo — P0 (supporting)

- Persist user-approved records locally within the app's browser origin.
- Export and restore a versioned, validated backup; preview replacement and require confirmation.
- Provide clear-all-data with confirmation.
- Provide an isolated synthetic demo profile and example CSV, with no overwrite of real records.
- Explain device/origin storage limits, lack of automatic sync, and backup sensitivity.

### 5.8 Sarvam Capability Mapping

| Capability | Intended product | Priority |
|---|---|---|
| Speech recognition | Saaras | P0 |
| Intent/field extraction and short explanations | Sarvam LLM | P0 |
| Spoken responses | Bulbul | P1 |
| Receipt / screenshot extraction | Sarvam Vision | P1 |
| Additional language translation | Translation API | P1 |

Validate actual product/model access, supported input formats, limits, pricing/credits and target languages on Day 1. Financial calculations and local persistence must not depend on model output. No unverified claim about provider retention or language coverage.

### 5.9 Shared Financial Business Rules — P0

These rules define product behaviour for implementation and tests. They are not a database schema or API design.

#### BR-01 — Tracked funds and opening balance

One tracked pool in INR; no credit card debt or multi-account reconciliation. Use integer paise (or another exact representation). Enter opening balance as of the **start of the selected balance date** (00:00 India time, Asia/Kolkata). All confirmed transactions on or after that date and through today affect the recorded balance. Transactions before that date are available for analysis only. If the starting balance is not known, prompt the user to choose a later reliable start-of-day balance or correct the figure; never pretend to have bank-verified data.

Recorded balance = opening balance + subsequent confirmed inflows - subsequent confirmed outflows.

A new balance snapshot must be an explicit reconciliation with a preview of affected totals. Editing/deleting a historical-only transaction changes historical summaries but not the recorded balance. Editing a qualifying transaction changes the recorded balance by its net effect. Future-dated records are not actual transactions; use obligations instead.

#### BR-02 — Supported transactions

Each transaction has a positive amount, date, direction/type and description or category. Ordinary income and expense affect both balance and applicable summaries. Refunds are separate inflows (not salary; show separately from gross expense totals). Transfers crossing the tracked pool boundary affect the balance but not ordinary income or spending totals; internal movements within the same pool are excluded. Unsupported, pending or failed payments are not silently treated as completed transactions. Ambiguous records require review.

#### BR-03 — Obligations

Support one-off obligations with amount, due date and pending/paid status. A paid obligation must link to a confirmed matching expense (record or select an existing one) so payment leaves cash once and is not reserved again. A paid obligation whose linked transaction is deleted or no longer matches returns to pending until reconciled. One payment per obligation; partial payments are P2. Include unpaid obligations due before the next expected income and overdue obligations; exclude paid items and later obligations from the current horizon.

#### BR-04 — Savings reserve

Use one amount the user wishes to protect within the current tracked pool until the next income date. It is an allocation, not an actual expense, bank transfer or verified goal progress. Any amount already earmarked inside the pool is part of the same reserve, not an additional deduction. Savings already moved outside the tracked pool are excluded from this reserve; actual transfers affect the recorded balance separately. Users may change the reserve manually. Multiple goals and automatic progress tracking are P1/P2.

#### BR-05 — Spending estimates and horizon

The user sets estimated essential spending per remaining day (not covered by separately listed obligations) and estimated discretionary spending per day (not already planned as obligations or essentials). Estimates apply from today to the day before expected income. A zero value must be explicitly confirmed; missing values require clarification. Treat today's remaining expenses as an estimate. Do not count the expected income until actually received and recorded. If the expected income date is today or has passed, ask to update it and suspend horizon-dependent results rather than divide by zero. An overdue unpaid obligation is reserved from today.

Define:
- C = current recorded balance.
- D = calendar days from today to next expected income; D must be positive.
- O = sum of unpaid obligations within the horizon.
- R = planned savings reserve within the pool.
- E = estimated daily essentials.
- S = estimated daily discretionary spending.

Show the last update date and estimates. If the user indicates that records are incomplete or has not confirmed the balance data, label results as conditional and prompt reconciliation rather than implying that the amounts are current.

#### BR-06 — SpendGuard calculation

Unallocated funds = C - O - R - (E × D).

For a proposed discretionary purchase P:
- actual projected cash balance immediately after purchase = C - P;
- remaining unallocated funds = C - O - R - (E × D) - P;
- planned-funds shortfall = max(0, -remaining unallocated funds).

If remaining unallocated funds are negative, report that the proposed purchase exceeds planned funds. Otherwise report that it fits the stated plan; show the remaining daily flexibility and uncertainty. If the actual recorded balance is insufficient, state that separately. Do not deduct the proposed purchase from the transaction ledger or double count a cost already included in obligations or essential estimates. Do not present this as a recommendation to deprive the user of necessities.

#### BR-07 — MoneyRunway calculation

Estimated daily discretionary allowance = max(0, floor((C - O - R - E × D) / D)), rounded down to the nearest paise. Display any planning shortfall separately so a negative number is not hidden by clamping the allowance.

Projected actual cash at the end of the horizon = C - O - ((E + S) × D). The savings reserve remains in cash if not actually transferred; show headroom after R separately. For a daily projection, subtract the entered recurring daily estimates and each unpaid obligation once on its applicable day (overdue items on today). Flag the first projected date with a negative cash balance, if any. This is a scenario, not a prediction of real future bank balances.

If the required estimates or horizon are missing, show an incomplete result instead of inventing spending values.

#### BR-08 — Import duplicate control versus MoneyLeak

Duplicate import control prevents the same source record from being stored twice. Use available stable source references and deterministic repeat-import identity; exact repeated canonical-file imports must be idempotent. Overlapping imports and manual/voice matches without reliable IDs are review candidates, not automatically deleted or merged. Distinct payments may share merchant, amount and date.

MoneyLeak flags distinct confirmed transactions with matching patterns as possible duplicate payments. Use a simple rule such as same normalized merchant, amount, date and expense direction. For potential monthly recurring payments, require at least two merchant/amount matches in a documented approximate monthly interval (for example, 25–35 days). Show the evidence rather than claim a subscription is proven. Only confirmed avoidable monthly items contribute to estimated monthly savings; annualized savings assume 12 similar months and no price changes.

#### BR-09 — AI trust boundary

Treat transcription, imported text and LLM results as untrusted input. Validate supported intent and required fields; request clarification rather than invent missing values. A financial record can be changed only through an explicitly confirmed user action. Numbers shown to users come from verified local calculation outputs, not model arithmetic. Prefer displayed calculation results plus short narrative; if the narrative contradicts numbers, omit it or use a deterministic fallback.

## 6. Functional Requirements

All FRs below are P0 unless tagged P1. IDs in this revision supersede the original draft IDs.

| ID | Requirement |
|---|---|
| FR-01 | Open without registration; restore saved local profile and records. |
| FR-02 | Create/update profile, balance snapshot, next income date and spending estimates. |
| FR-03 | Create, edit, delete and reconcile paid/unpaid obligations with matching confirmed expenses. |
| FR-04 | Set and update one savings reserve. |
| FR-05 | Add, edit, delete and view dated transactions using supported types. |
| FR-06 | Import documented CSV format locally; preview valid and invalid rows and candidate duplicates. |
| FR-07 | Suggest categories, validate records and permit correction before saving. |
| FR-08 | Block unintended exact repeat imports; present uncertain matches for review. |
| FR-09 | Compute recorded balance and simple income/expense/refund/transfer summaries according to BR-01/02. |
| FR-10 | Recalculate dependent outputs after confirmed relevant changes. |
| FR-11 | Extract one or multiple transaction drafts from text or permitted audio. |
| FR-12 | Request missing information and explicit confirmation before saving drafts. |
| FR-13 | Evaluate a proposed unplanned purchase according to BR-06 without changing financial records. |
| FR-14 | Calculate horizon, allowance, projected actual cash and shortage warnings according to BR-07. |
| FR-15 | Display incomplete/outdated data and invalid horizon limitations. |
| FR-16 | Detect potential duplicate payments and recurring monthly patterns with evidence. |
| FR-17 | Allow review/dismissal of findings and estimate savings only for confirmed avoidable recurring items. |
| FR-18 | Handle the three supported assistant intents and return contextual results. |
| FR-19 | Display verified numeric output and supported-language explanation; provide non-AI fallback on failure. |
| FR-20 | Before an external AI operation, explain the data required and allow the user to decline. |
| FR-21 | Export versioned local backup, validate and preview restoration before replacing data. |
| FR-22 | Clear local app data only after explicit confirmation. |
| FR-23 | Provide isolated synthetic demo data and a sample CSV. |
| FR-24 | (P1) Support receipt/screenshot and pasted SMS ingestion through the same transaction pipeline. |
| FR-25 | (P1) Compare an identical user-supplied product's available prices and fees; do not fetch live prices. |
| FR-26 | (P1) Generate spoken answers, additional tested languages, or history-based spending estimates. |
| FR-27 | (P1) Provide category limits and multiple savings goals. |

## 7. Non-Functional Requirements

### Security and privacy

- NFR-01: Validate file sizes, supported formats, imported data, backup contents and AI inputs/outputs before use or rendering.
- NFR-02: Protect against script injection; safely render untrusted text and avoid executing instructions from imported data. Establish an appropriate Content Security Policy.
- NFR-03: Keep AI credentials server-side, never in client code or the public repository. Use HTTPS for deployed network communication.
- NFR-04: Bound anonymous AI requests through per-client rate limits, input/output and audio duration limits, and a global usage budget or kill switch. Check provider limits on Day 1; rate limiting alone is not a spending ceiling.
- NFR-05: No centralized persistent financial profiles or transaction histories; no banking credentials, automatic SMS access or broad mailbox permissions. Microphone permission is requested only when the user initiates voice recording.
- NFR-06: Parse CSV and run financial analysis locally by default. Transfer only the minimum data needed for authorized AI operations; remove unnecessary identifiers where feasible. Do not upload full transaction history for generic queries.
- NFR-07: Explain third-party processing and known retention policies before transfer; do not promise deletion or zero retention at a third party without verification. Avoid application-side retention of raw audio/documents after processing and prevent sensitive content in logs.
- NFR-08: Inform users that local data is not necessarily encrypted or protected against device/profile access, may be cleared or evicted, and is not synchronized. Exported backups may contain sensitive information; local deletion does not delete downloaded copies or third-party data.

### Reliability and accuracy

- NFR-09: Deterministic calculations must follow the shared business rules using exact monetary representation.
- NFR-10: Failed imports or saves must not silently lose data or produce false success messages. Exact repeat import must not duplicate records.
- NFR-11: Non-AI workflows remain available after an external AI failure once the application is loaded.
- NFR-12: Validate backup integrity and version before replacement. Do not modify existing data on invalid restore or rejected confirmation.
- NFR-13: Show assumptions, data freshness, incomplete inputs and distinction between recorded balance, projected balance and planned allocations.

### Usability and maintenance

- NFR-14: Responsive desktop/mobile layout with keyboard-accessible primary operations and a text alternative to voice; financial numbers and input errors are clearly labelled.
- NFR-15: Make CSV and voice ingestion reviewable in batches rather than forcing individual manual confirmations.
- NFR-16: Keep reusable financial business logic independent of UI and external AI services, with tests for core formulas.
- NFR-17: Core operations should be responsive on the reference dataset; external requests display progress, handle timeouts and offer recovery.
- NFR-18: Log only operational metadata necessary for debugging and credit tracking; document limitations, supported formats, data boundaries and public deployment configuration.

## 8. User Stories

| ID | As a user... | Benefit |
|---|---|---|
| US-01 | I want to start without registration and control my own data. | Low onboarding friction and local control. |
| US-02 | I want to enter my balance, next allowance, bills and savings reserve. | A usable short-term financial plan. |
| US-03 | I want to import a statement in one batch and fix errors. | Avoid repeated manual data entry. |
| US-04 | I want to speak multiple expenses naturally. | Quickly capture missing transactions. |
| US-05 | I want to edit, delete and categorize records. | Keep the recorded balance accurate. |
| US-06 | I want to check a purchase before paying. | Understand its effect on my plan. |
| US-07 | I want to know how much discretionary money remains each day. | Anticipate a possible shortage. |
| US-08 | I want to see recurring or possibly duplicate payments. | Investigate avoidable expenses. |
| US-09 | I want to use simple Hindi or English with understandable explanations. | Reduce language and budgeting friction. |
| US-10 | I want to decline external AI processing or use manual alternatives. | Retain control and continue without AI. |
| US-11 | I want to export, restore or clear my records. | Manage local persistence safely. |
| US-12 | I want to test the app with sample data. | Understand the product without exposing my own finances. |

P1 stories: compare user-supplied prices, upload receipts/screenshots, paste selected transaction messages, hear spoken answers, and manage richer budgets or savings goals.

## 9. User Workflows

### 9.1 Onboarding / demo

Open app → restore existing local profile or choose new profile/demo → enter opening balance date, income date, reserve, obligations and daily estimates → validate → save locally → dashboard. Demo records are separate from personal data.

### 9.2 Transaction ingestion

- CSV: choose supported file → local parsing and normalization → identify invalid rows and repeat/candidate duplicates → review/correct → batch confirm → persist → recalculate. Unsupported formats get an explicit error or canonical sample; no silent row drops.
- Voice/text: select input → disclose and authorize external processing if needed → transcribe/extract structured draft → validate or clarify → review → confirm → persist → recalculate. If declined or failed, offer manual input.
- Manual: enter details → validate → save. Edits/deletions recalculate relevant summaries and obligation links.

### 9.3 Obligation payment and financial profile update

Select pending obligation → enter payment or link matching confirmed expense → confirm → mark paid and exclude from future obligations. Editing/deleting the linked record reopens unmatched obligations. Updating a balance snapshot previews which transactions are historical-only.

### 9.4 SpendGuard

Enter discretionary purchase cost → retrieve local profile and balance → validate horizon and estimates → calculate BR-06 → show cash after purchase, unallocated amount, shortfall and assumptions. No record mutation.

### 9.5 MoneyRunway

Open forecast → validate next income date/estimates → compute BR-07 → show daily allowance, projected cash, shortfall and next-income horizon → update when relevant records change.

### 9.6 MoneyLeak

Analyze confirmed transaction history → flag possible duplicate payments or recurring patterns → display supporting records → user confirms avoidable monthly expense or dismisses → show estimated potential savings. No automated cancellation or balance changes.

### 9.7 Sense AI

User selects text/voice and language → authorize required external processing → classify supported intent → clarify missing input → perform appropriate local operation or prepare transaction draft → display verified figures and contextual explanation → confirm any record mutation. Unsupported intent, provider error or usage limit produces a clear fallback.

### 9.8 Local data management

Export → warn about sensitive backup data → download. Restore → validate version and contents → preview replacement → confirm → save atomically and recalculate. Clear data → warn → confirm → clear only app-local records.

### 9.9 Optional P1 workflows

User supplies comparable product prices, screenshot/receipt or pasted SMS → validate and authorize external processing if required → extract/compare → review → save only confirmed transaction records. Prices are user-provided, not live marketplace quotations.

## 10. Out of Scope

### P1 — only if core MVP is complete

- Text-to-speech responses, additional tested languages.
- Receipt and payment screenshot extraction, pasted SMS extraction.
- User-supplied price comparison; no live fetching.
- History-based forecasting enhancements or unusual-spending detection.
- Category limits and richer savings goals.

### P2 / out of the hackathon release

- Registration, login, password reset, central financial database and cross-device sync.
- Live bank or Account Aggregator access, UPI or payment execution, automatic bank/SMS/email ingestion.
- Multiple accounts, shared family finances, credit/debt accounting and complex irregular-income planning.
- Partial obligation settlement, investment recommendations, tax advice, credit scoring, verified fraud/fee/refund discovery.
- Automatic subscription cancellation, refund filing or movement of funds.
- Native mobile apps, PWA share targets, background notification listeners.
- E-commerce scraping, live price tracking, automatic purchases.
- Autonomous multi-tool agents, custom model training, microservices and enterprise infrastructure.

P1 features must not delay deployment, documentation or testing of P0. Any new requirement requires removing or postponing equivalent work.

## 11. Success Metrics and Five-Day Plan

### 11.1 Proposed release metrics

| Metric | MVP target / evaluation |
|---|---|
| Financial rule accuracy | All defined deterministic acceptance cases pass. |
| CSV ingestion | Every valid row in the documented format is imported or explicitly identified for review; every invalid row is reported. |
| Repeat import | No unintended duplicate records in exact-repeat tests. |
| Voice/text extraction | At least 90% of required fields correct across a small labelled fixture set; every saved record is user-confirmed. |
| AI intent classification | At least 90% correct over 20 representative supported/unsupported queries; incorrect/uncertain results are safely rejected or clarified. |
| Displayed monetary values | All checked displayed amounts match the deterministic result; inconsistent narrative omitted. |
| Language coverage | English and Hindi end-to-end; record Hinglish test results before claiming support. |
| Usability | Complete onboarding, import, purchase check and voice-record workflow with 3–5 peer testers or document structured self-testing if unavailable. Aim for onboarding within 2 minutes. |
| Privacy/security | No exposed credentials, no persistent server financial records, no unconfirmed imports/AI writes in tested paths. |
| Reliability | Valid backup restores successfully; invalid backup leaves data unchanged; core loaded non-AI flows work during provider failure. |
| Responsiveness | Measure typical local operations on 200 synthetic transactions; aim for under 500 ms for common calculations, excluding user review, network and file reading. |
| Release | Public working demo, README, synthetic dataset, test evidence, short demo video and known limitations documented. |

These are test targets, not achieved results. Suggested fixtures: 200 synthetic transactions including overlapping imports and recurring patterns, 15–20 voice clips, 20 assistant queries and the acceptance cases below. Do not claim real-world savings, user retention or prediction accuracy without real-world evaluation.

### 11.2 Development plan — approximately 40 focused hours, including buffer

| Day | Main deliverable | Hours |
|---|---|---:|
| 1 | Freeze rules, choose client/server boundaries, define data model and test fixtures, initialize project; verify Sarvam access with one request | 7 |
| 2 | Local financial profile, transaction management, canonical CSV import, repeat detection and basic backup | 8 |
| 3 | SpendGuard, MoneyRunway, MoneyLeak simple rules; deterministic tests | 8 |
| 4 | Voice/text extraction, intent handling, AI explanation and minimal responsive UI; initial deployed end-to-end path | 8 |
| 5 | Finish integrated UI, demo, security checks, acceptance tests, deployment, README/video; reserve at least 4 hours for fixes | 9 |

These are optimistic planning estimates for a solo developer already comfortable with JavaScript. Keep UI minimal and use one deployable vertical workflow early; do not wait until Day 5 to test hosting. If behind schedule, cut P1, advanced filters, historical forecasts, anomaly detection and optional narration first. If a required AI service is unavailable, preserve manual and deterministic paths, disclose the incomplete integration, and do not claim it works.

## 12. Acceptance Criteria

P0 acceptance tests are expressed as Given/When/Then. All numbers are synthetic examples in INR. P1 checks apply only if a stretch feature ships.

| ID | Given / When | Then |
|---|---|---|
| AC-01 | A first-time user opens the deployed app. | Access profile setup or demo without login. Existing records restore if present. |
| AC-02 | A valid profile is saved and reopened in the same browser origin. | Financial fields and confirmed records persist. Missing/invalid required inputs are identified. |
| AC-03 | Opening balance is 5,000 at the start of Dec 20; expense 1,000 is dated Dec 18; expenses 500 and 200 are dated Dec 20 and Dec 22. | Recorded balance is 4,300. Dec 18 is historical-only. Editing/deleting it does not change recorded balance. |
| AC-04 | A qualifying expense of 500 is edited to 300. | Recorded balance increases by 200. Deleting it restores the remaining 300 effect. |
| AC-05 | A supported CSV contains valid and invalid records. | Valid drafts and invalid rows are displayed; no invalid or unconfirmed record is saved. |
| AC-06 | The same canonical file is imported twice. | No unintended duplicate records. Distinct real payments with identical merchant/amount/date are not automatically deleted. |
| AC-07 | Voice and later CSV import may represent the same charge; no stable ID matches. | Present a candidate for review before adding another record. |
| AC-08 | User says “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye.” | Prepare two dated drafts (200 transport, 150 food) for confirmation; ask for unclear fields. |
| AC-09 | User omits an expense amount or declines saving an AI draft. | Request clarification or discard; no fabricated amount or database write. |
| AC-10 | A 4,000 rent obligation is linked to its matching recorded payment; current balance fell by 4,000. | Obligation is paid and is not reserved again. Deleting the linked expense reopens it and recalculates balance. |
| AC-11 | An actual refund of 200 and a transfer out of 500 are recorded. | Balance changes by -300; refund and transfer are separately classified, not ordinary salary/spending. |
| AC-12 | C=10,000, O=4,000, R=2,000, E=150, D=10, proposed P=3,000. | Unallocated funds before purchase = 2,500, cash after purchase = 7,000, unallocated after purchase = -500, plan shortfall = 500. No balance mutation. |
| AC-13 | Same inputs as AC-12 but proposed P=1,500. | Cash after purchase = 8,500, unallocated after purchase = 1,000, no plan shortfall. Assessment is conditional on inputs. |
| AC-14 | C=8,000, O=2,000, R=1,000, E=100, D=10, S=250. | Daily discretionary allowance = 400, projected actual cash = 2,500, cash after protected reserve = 1,500. |
| AC-15 | C=3,000, O=0, R=0, E=0, D=10, S=400. | Projected cash = -1,000; potential shortage = 1,000. If daily spend starts today, first negative day is the eighth projected day. |
| AC-16 | Next income is today/past, or daily essential estimate is missing. | No division by zero or invented value; ask for updated input and suspend dependent result. Explicit zeros are valid. |
| AC-17 | An obligation is due after the next income date, or is already paid. | Exclude it from the current horizon. Include overdue unpaid items. |
| AC-18 | Records are incomplete or balance freshness cannot be confirmed. | Show a conditional estimate/data limitation or ask for missing essentials; never imply a live verified balance. |
| AC-19 | Two distinct confirmed payments resemble duplicates; two matching monthly merchant payments are 30 days apart. | Flag possible duplicate and recurring patterns with reasons, without deleting records. |
| AC-20 | User confirms an avoidable INR 499 monthly recurring payment assumption. | Estimated monthly savings = 499 and annualized savings = 5,988, without changing actual balance. A dismissed item contributes no savings. |
| AC-21 | A supported Hindi/English query asks for purchase or runway information. | Classify intent, perform local calculation, and display verified figures plus understandable explanation or a safe fallback. |
| AC-22 | User declines data transmission, provider fails, quota is exhausted or extraction is invalid. | No unauthorized request or record change; show retry/manual/locally calculated alternative. |
| AC-23 | User exports and restores a valid backup, attempts invalid restore, and clears data only after confirmation. | Valid records restore; invalid backup leaves existing data unchanged; confirmed deletion clears local app records. |
| AC-24 | Local persistence fails or save is interrupted. | No false success message; previously confirmed data remains consistent or recovery is clearly reported. |
| AC-25 | Deployed client/repository/logs/network are inspected and input abuse is tested. | API secrets not exposed, ordinary CSV/financial calculations are local, sensitive logs avoided, unauthorized AI operations blocked, resource bounds enforced. |
| AC-26 | Demo mode is opened while personal records exist. | Synthetic dataset is separate and does not overwrite personal records. |

P1 acceptance: user-confirmed screenshot/SMS drafts follow identical validation rules; displayed price comparisons use comparable user-provided values and known fees; optional speech plays an approved response; advanced features have their own test cases before claiming release.

### 12.1 Definition of Done

- All six simplified P0 feature workflows and P0 supporting data/demo controls are functional.
- Shared financial rules pass the relevant acceptance cases.
- Data confirmation, error/fallback paths, credential handling and AI processing notice are demonstrated.
- Sarvam integration is meaningfully tested; actual languages and capabilities are documented.
- A working public deployment, repository README, sample data, demo video and known limitations are ready.
- Any omitted or unfinished capability is clearly listed. No promise of bank reconciliation, guaranteed savings or production-grade financial security.

### 12.2 Architectural handoff

The PRD intentionally does not prescribe routes, folder structure, schema fields, ORM or local storage implementation. The next document, backend-design.md, should decide browser/server responsibilities, local storage and data relationships, financial module boundaries, ingestion and AI contracts, resource limits, error paths and tests. Use the business rules and acceptance IDs above as traceability anchors.
