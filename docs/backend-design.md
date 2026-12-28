## 1. Backend Overview

DhanSense-AI follows a local-first architecture with a browser-owned ledger
and an AI gateway that stores no financial state.

The client is responsible for financial data persistence,
transaction management, financial calculations, CSV
processing, and rule-based financial analysis.

The backend acts as a secure integration layer between
the client application and external AI services.

The product goal is **think before you spend**. The main workflow helps a
student see whether a purchase fits before their next allowance or salary
without compromising bills, essentials or their savings reserve. Transaction
history, CSV and voice make that decision easier; they are not the product's
end goal. SpendGuard and MoneyRunway must work without opening Sense AI.

### 1.1 Backend Responsibilities

- External AI service integration
- Speech-to-text processing orchestration
- AI intent classification
- Request and response validation
- API credential protection
- Rate limiting and usage control
- Centralized API error handling

### 1.2 Client Responsibilities

- Local financial data persistence
- Financial profile management
- Transaction management
- CSV parsing and normalization
- Deterministic financial calculations
- SpendGuard analysis
- MoneyRunway forecasting
- MoneyLeak detection
- Data backup and restoration

### 1.3 Architectural Principles

- Local-first data management
- No server-side financial state; only transient operational state
- Separation of concerns
- Deterministic financial calculations
- Privacy by design
- Explicit user confirmation before data modifications
- Graceful degradation during external API failures


## 2. Backend Requirements

The system must support reliable financial data management,
deterministic financial analysis, and secure AI integration
while maintaining a local-first architecture.

### 2.1 Server-Side Functional Requirements

- Accept and validate incoming API requests.
- Integrate with Sarvam AI services.
- Process audio inputs through speech-to-text services.
- Classify natural-language requests into supported intents.
- Extract structured transaction drafts from user inputs.
- Recognize the requested financial topic and explanation focus without
  receiving calculation results.
- Validate AI-generated responses against predefined schemas.
- Handle external API failures, timeouts and usage limits.
- Return standardized API responses and errors.
- Provide a health-check endpoint.

### 2.2 Client-Side Functional Requirements

- Create, update and persist financial profiles.
- Manage financial transactions and obligations.
- Parse and normalize CSV transaction records.
- Detect duplicate import records.
- Validate transactions before persistence.
- Calculate recorded financial balance.
- Explain verified financial results in English and Hindi from local templates.
- Evaluate purchases through SpendGuard.
- Forecast cash flow through MoneyRunway.
- Detect recurring and potentially duplicate payments
  through MoneyLeak.
- Manage a user-defined savings reserve.
- Support local data export, restoration and deletion.
- Recalculate financial results after relevant data changes.

### 2.3 Non-Functional Requirements

#### Security

- Store external API credentials exclusively on the server.
- Validate all incoming requests and external API responses.
- Enforce request size and audio duration limits.
- Implement rate limiting and global AI usage controls.
- Use HTTPS in production.
- Prevent sensitive financial information from appearing
  in application logs.

#### Privacy

- Store financial records locally on the user's device.
- Avoid persistent server-side storage of financial records.
- Transfer only necessary information to external AI services.
- Obtain user consent before external AI processing.
- Require explicit confirmation before saving AI-generated
  transaction drafts.

#### Reliability

- Keep core financial features operational during AI failures.
- Provide meaningful error messages and fallback workflows.
- Prevent unintended duplicate transaction imports.
- Ensure failed operations do not corrupt existing records.
- Handle invalid, missing and incomplete financial information.

#### Performance

- Minimize unnecessary network requests.
- Execute deterministic financial calculations locally.
- Keep common operations responsive for the MVP dataset.
- Apply timeouts to external API requests.

#### Maintainability

- Separate business logic from UI and external integrations.
- Use reusable validation schemas.
- Maintain clear boundaries between application modules.
- Write automated tests for critical financial calculations.
- Document API contracts and architectural decisions.

### 2.4 Technical Constraints

- Five-day solo development timeline.
- INR-only financial calculations.
- Single tracked pool of funds.
- No user authentication or registration.
- No centralized financial database.
- No direct banking or payment integrations.
- Dependency on external AI service availability.
- Browser-specific local data persistence.

### 2.5 Out of Scope

- Microservices architecture.
- Cross-device synchronization.
- Real-time banking integrations.
- Automated financial transactions.
- Custom AI model training.
- Distributed infrastructure.
- Advanced predictive financial modelling.


## 3. Technology Stack

DhanSense-AI uses TypeScript in the browser and the existing JavaScript
Express scaffold on the server. The stack supports local-first financial
processing and secure AI integration without a server language migration.

### 3.1 Core Technologies

| Technology | Purpose |
|------------|---------|
| React | Client-side user interface |
| Vite | Development server and build tool |
| TypeScript | Type-safe browser application development |
| Node.js and JavaScript ES modules | Backend runtime and implementation language |
| Express.js | REST API framework |
| IndexedDB | Local financial data persistence |
| Dexie.js | IndexedDB abstraction layer |
| Zod | Runtime schema validation |
| Papa Parse | Client-side CSV processing |
| MediaRecorder API | Browser-based audio recording |
| Sarvam AI | Speech recognition and LLM integration |
| Fetch API | HTTP communication |

### 3.2 Backend Middleware and Utilities

| Technology | Purpose |
|------------|---------|
| Helmet | HTTP security headers |
| CORS | Cross-origin request policy |
| express-rate-limit | API request rate limiting |
| Multer | Bounded audio upload handling |
| dotenv | Environment variable management |
| Pino | Structured operational logging |

### 3.3 Development and Testing

| Technology | Purpose |
|------------|---------|
| npm | Dependency management |
| Git | Version control |
| GitHub | Source code repository |
| ESLint | Static code analysis |
| Prettier | Code formatting |
| Vitest | Automated testing |
| Supertest | Express API integration testing |
| Postman | Manual API testing |

### 3.4 Deployment

| Component | Platform |
|-----------|----------|
| Frontend | Vercel |
| Backend | Render |
| Financial database | Browser-local IndexedDB |

### 3.5 Technology Selection Principles

- Prefer familiar and lightweight technologies.
- Minimize unnecessary external dependencies.
- Keep financial processing independent of AI services.
- Prioritize privacy and local data persistence.
- Use runtime validation alongside static typing.
- Avoid premature optimization and distributed architecture.
- Maintain clear separation between business logic,
  data management and external integrations.

### 3.6 Technologies Excluded from MVP

- MongoDB
- PostgreSQL
- Redis
- Docker
- Kubernetes
- LangChain
- Message queues
- Authentication frameworks
- Microservices infrastructure

These technologies may be evaluated in future releases
if new product requirements justify their adoption.


## 4. System Architecture

### 4.1 Components and ownership

The MVP has two deployable applications: a React client on Vercel and an Express
API on Render. The browser owns the ledger; Express is a gateway to Sarvam, not
the financial backend of record. The diagram shows the target architecture, not
what is already implemented.

```mermaid
flowchart LR
    subgraph Browser["Browser · local data"]
        UI["React UI"] --> Data["Local data operations"]
        Data <--> Store[("IndexedDB via Dexie")]
        Data --> Engine["Deterministic financial engine"]
        Engine --> UI
    end
    UI <-->|"HTTPS · authorized AI requests only"| API["Express AI gateway"]
    API <-->|"Audio to transcript"| STT["Sarvam Saaras"]
    API <-->|"Text to intent, draft or explanation focus"| LLM["Sarvam LLM"]
```

| Component | Owns | Does not own |
| - | - | - |
| Browser UI | User consent, review and confirmation, rendering verified figures and fallback states | Provider credentials or authority to bypass local validation |
| Local data layer | Profile, transactions, obligations, CSV import, backup/restore and confirmed writes to IndexedDB | Cloud sync or provider calls |
| Financial engine | Recorded balance, SpendGuard, MoneyRunway and MoneyLeak, computed from explicit local inputs | Database writes, UI state or AI calls |
| Express gateway | Input and output validation, resource limits, server-held credentials, Sarvam calls and sanitized errors | Financial persistence, ledger mutations or financial calculations |
| Sarvam | Speech transcription, intent and field extraction, and identifying what the user wants explained | Financial results, authoritative amounts, arithmetic or permission to act |

### 4.2 Request and data flows

1. **Manual entry and CSV import.** Parse and validate locally, check import
   duplicates, then write accepted records to IndexedDB. Recalculate affected
   results after the write succeeds. CSV contents and backups never go through
   Express.
2. **Sense AI input.** Before sending audio or text, explain what will be sent
   and obtain consent. The browser requests microphone access only when the user
   starts recording. Express validates the payload and applies its usage controls
   before provider calls. For voice, Saaras produces a transcript that Express
   checks before passing it to the LLM. Typed input skips transcription.
3. **Act on a validated intent.** Express returns a validated response, not an
   instruction that can write records or invoke arbitrary tools. The browser
   handles the three supported intents:
   - **Add transactions:** Show editable drafts, then validate and save only
     after explicit confirmation.
   - **Evaluate a purchase:** Pass the proposed amount to local SpendGuard.
     A simulation never writes to the ledger.
   - **Explain runway or available funds:** The intent response can identify
     what to emphasize, such as the daily allowance. The browser reads
     verified results from the local engine and renders an English or Hindi
     explanation. It never sends calculation results back to the gateway.

Missing fields lead to clarification rather than guessed values. Unsupported
requests, rejected payloads, empty transcripts, timeouts and exhausted AI limits
do not modify local records. If only voice fails, the user can type instead. If
AI itself fails, manual entry and the standalone financial tools remain usable.

### 4.3 Trust boundaries and failure isolation

- **Browser → Express:** Treat browser payloads as untrusted. Use HTTPS in
  production, an allowlisted frontend origin, and bounded request and audio
  sizes and duration. CORS controls browser access; it is not authentication.
  Apply per-client rate limits plus an independent global AI usage control.
- **Express → Sarvam:** Keep provider credentials server-side. Set timeouts
  and bound provider inputs and outputs. Validate transcripts and generated
  responses before use. Keep request content and credentials out of operational
  logs; do not persist audio or financial content in the gateway. Disclose
  known third-party processing and retention practices without promising zero
  retention.
- **AI response → browser:** Render returned text as text, not HTML. Treat
  extracted fields as suggestions. Only the local data layer can commit a
  validated and confirmed mutation; the gateway has no access to IndexedDB.

### 4.4 MVP trade-offs and implementation status

- **Browser storage instead of a server database:** This keeps routine financial
  work local and avoids accounts and synchronization. The trade-off is that
  records are tied to a browser profile and origin; clearing browser data or
  changing origins can make records unavailable. Versioned backup and restore
  provide a manual recovery path.
- **One gateway instead of queues or microservices:** Short, bounded AI requests
  can be handled synchronously. This avoids worker infrastructure and job state,
  but the user waits for Sarvam. If Sarvam fails or AI is disabled, only the AI
  path is affected. Operational counters do not make the gateway a financial
  system of record.
- **Implemented now:** Express starts with Helmet, CORS and a 100 KB JSON body
  limit. `GET /health` reports that the Express app is running; it does not
  check Sarvam. The README records an initial non-empty Saaras transcript from
  a connectivity check, not an integrated voice workflow.
- **Still planned:** Dexie persistence, the deterministic engine, AI routes,
  provider response validation and production usage controls. Specific schemas,
  endpoints and limit values belong in later design sections.

**PRD anchors:** [AI trust boundary](prd.md#br-09--ai-trust-boundary),
[Sense AI workflow](prd.md#97-sense-ai), and
[non-functional requirements](prd.md#7-non-functional-requirements).

## 5. Data Models and Relationships

### 5.1 Shared conventions

- Store money as safe integer paise; `₹499.50` is `49950`. Parse decimal
  input as text with up to two fractional digits, not through floating-point
  multiplication. Reject out-of-range values and check intermediate sums and
  products for overflow. There is one currency (INR) and one tracked pool.
- Store business dates as validated calendar strings (`YYYY-MM-DD`). Derive
  today from `Asia/Kolkata`, independent of device time zone. Store audit
  timestamps separately as ISO UTC instants.
- Store confirmed transactions only. A draft or a pending/failed payment is
  not a ledger record. Use generated UUIDs for transaction and obligation
  IDs; never reuse a source reference as a primary key.

### 5.2 Persisted records

| Record | Fields and invariants |
| - | - |
| Financial profile | Singleton ID `profile`; `openingBalancePaise` and `balanceDate` set together or both absent until setup; `nextIncomeDate`, optional `expectedIncomePaise`, `reservePaise`, `dailyEssentialPaise`, `dailyDiscretionaryPaise`, `updatedAt`, and optional `ledgerUpdatedAt`. Opening balance is nonnegative and represents the start of the balance date, which cannot be in the future. Missing estimates are absent, not zero. Expected income is informational until a receipt is recorded as a confirmed transaction. |
| Transaction | `id`, `date`, `type`, positive `amountPaise`, at least one of `description` or `category`, optional `merchant`, `source` (`manual`, `csv`, `ai_text`, `ai_voice`, `demo`), and `createdAt`/`updatedAt`. CSV provenance can include `importRowKey`, `sourceRef`, `sourceRefKey`, and `originalRowKey`; users edit transaction fields, not provenance. |
| Obligation | `id`, `label`, positive `amountPaise`, `dueDate`, optional `paymentTransactionId`, and `createdAt`/`updatedAt`. Pending means no linked expense; paid means one valid link. No separate paid flag that can drift out of sync. |
| MoneyLeak review | `findingKey`, `decision` (`dismissed` or `avoidable`), and `updatedAt`. Only monthly recurrence findings can be marked avoidable. The key identifies the rule, group and evidence; decisions for superseded evidence do not affect current estimates. |

| Transaction type | Balance effect | Ordinary income/spending totals |
| - | - | - |
| `income` | Inflow | Income |
| `expense` | Outflow | Spending |
| `refund` | Inflow | Separate refunds total |
| `transfer_in`, `transfer_out` | Inflow, outflow respectively | Separate transfer totals; only transfers crossing the tracked pool boundary |

Within a dataset, the profile describes the whole pool; transactions and
obligations do not need per-row profile IDs. An obligation can link to one
confirmed expense of the same amount, selected by the user as the matching
payment. A transaction can settle at most one obligation. Early or late
payment is valid; due date is not used as an exact match key. Editing an
expense or obligation so the link no longer matches, or deleting the linked
expense, clears the link in the same write. Deleting an obligation does not
delete the payment. Do not infer a link from amount alone.

### 5.3 Transient and derived data

- CSV preview rows and AI drafts hold editable candidate fields and review
  issues in UI state. They do not have authoritative IDs, import receipts
  outside the CSV flow, or permission to write.
- Recorded balance, daily projections, SpendGuard scenarios and MoneyLeak
  findings are derived from current records. Do not persist them as balances
  or as transactions. Store only the user's MoneyLeak review decisions.

## 6. Data Storage Strategy

### 6.1 Local database

Use Dexie over IndexedDB. Open `dhansense-personal` for real records and
`dhansense-demo` for synthetic records. Seed demo data only in the demo
database. No financial database, durable upload directory or user session on
the API server.

Start with schema version 1. Keep indexes small: profile by ID; transactions
by ID and date, with unique `importRowKey` and `sourceRefKey` when present;
obligations by ID and due date, with unique `paymentTransactionId` when
present; reviews by `findingKey`. Omit absent optional index fields. Add
indexes later only for a demonstrated query. On schema changes, increment the
Dexie version and test upgrade from the previous version; do not reset the
database to fix a migration.

Use one read snapshot for related inputs and one read/write transaction for
each confirmed change spanning records (batch import, obligation settlement,
repair on edit/delete, restore). Prepare parsing and any asynchronous
fingerprints before the write transaction. Re-check relevant records and
uniqueness inside it; ask for a fresh preview if changes in another tab
invalidate the user's approval. Refresh affected calculations only after
commit; failed writes leave prior records intact.

### 6.2 Backup, restore and deletion

- **Export:** Read a consistent snapshot into a JSON envelope
  `{ format: "dhansense-backup", version: 1, exportedAt, dataset, data }`.
  `dataset` is `personal` or `demo`; `data` contains the profile (or
  `null`), transactions, obligations and reviews, including import metadata.
  The backup format version is separate from the Dexie version. Tell the
  user the download contains sensitive data and is not encrypted by the app.
  If it exceeds the supported restore size, report the limit rather than
  offering a backup this version cannot restore.
- **Restore:** Validate format/version, record schemas, uniqueness and paid
  links before previewing a full replacement of the matching dataset. An old
  next-income date can be restored as stale data; it does not make a forecast
  valid. Reject invalid or unsupported backups without touching stored data.
  After confirmation, replace atomically and recalculate. Do not merge in v1.
- **Clear:** Confirm the target dataset, then clear only that dataset's
  app-owned stores in one transaction. Do not clear other browser data or
  imply that exported copies or provider data have been deleted.

## 7. Module Design

| Module | Responsibilities and boundaries |
| - | - |
| Browser domain | Pure money/date normalization, ledger calculations, SpendGuard, MoneyRunway and MoneyLeak. Takes an explicit business date for reproducible results. No React, IndexedDB or network imports. |
| Browser storage and services | Open the selected dataset and coordinate validated commits, paid links, deduplication and backups. Expose operations for UI workflows, not unrestricted table writes. |
| Browser ingestion and Sense AI client | Normalize CSV rows; capture/prepare audio; submit only explicitly authorized payloads; validate gateway responses; present drafts and fallback. No implicit write on extraction success. |
| Express app and middleware | Configure health, CORS, request IDs, bounded parsers, limiters and a central error handler. Export the app for tests; keep port binding in the process entry point. |
| Express AI routes and orchestration | Validate one HTTP contract per operation, enforce consent and quota, orchestrate transcription and classification/extraction, and map to a stable response. No client record access. |
| Sarvam adapter | Build fixed provider requests and validate responses with explicit timeouts. Return internal results/errors, never raw upstream payloads. Inject the adapter into tests so no credits are used. |

Use existing JavaScript ES modules for the Express MVP and TypeScript for the
Vite client. Validate wire data with Zod on both sides where it crosses a
trust boundary. Keep matching contract fixtures rather than adding a shared
workspace package or converting the scaffold to TypeScript on the critical path.

## 8. Business Logic and Workflows

### 8.1 Ledger and obligations

Sum only confirmed transactions with `balanceDate <= date <= today` into
the opening snapshot, using the sign defined by type. Historical records
remain available for history and MoneyLeak. Reject future-dated transactions;
record planned expenses as obligations instead. Without a confirmed opening
snapshot, show the recorded balance as unavailable, not zero. Show the
snapshot date separately from the last ledger edit (set `ledgerUpdatedAt`
on confirmed ledger or snapshot changes, including deletes, in the same
commit). A recent edit does not verify that the ledger is complete. If
records are incomplete or the starting balance is uncertain, label results
as conditional and prompt reconciliation. For a new snapshot, preview the
proposed balance and which transactions become historical or current,
then save only on confirmation.

Create a new expense and link it, or link an existing confirmed expense, in
the same settlement transaction. Reopen a paid obligation if the linked row
is deleted or changes to an incompatible amount/type. Do not reserve an
obligation that is still linked to a valid payment.

### 8.2 SpendGuard and MoneyRunway

`C` is recorded balance, `R` the reserve, `E` and `S` the essential and
discretionary daily estimates, and `D` the number of India calendar days
from today to next expected income. `O` includes pending obligations due
strictly before that income date, including overdue items. Overdue items are
scheduled on today for daily projection. Planned income does not increase cash.

Count each cost only once: `E` excludes listed obligations and `S` excludes
both obligations and essentials. SpendGuard's `P` is a separate, unplanned
discretionary purchase, not a bill or an expense already in the plan. Treat
`R` as an allocation inside the tracked pool, not a withdrawal; savings
already transferred out are not part of `R`.

```text
unallocated = C - O - R - E × D

SpendGuard for purchase amount P:
  cashAfterPurchase = C - P
  remainingUnallocated = unallocated - P
  planShortfall = max(0, -remainingUnallocated)
  dailyFlexibility = max(0, floor(remainingUnallocated / D))

MoneyRunway:
  dailyAllowance = max(0, floor(unallocated / D))
  planShortfall = max(0, -unallocated)
  projectedCash = C - O - (E + S) × D
  cashAfterReserve = projectedCash - R
  projectedCashShortage = max(0, -projectedCash)
```

For the shortage date, start today with `C` and subtract `E + S` and
that day's obligations on each calendar day before income. Report the first
day with negative closing cash. Separately report insufficient current cash
for a purchase; a plan shortfall is not the same thing. Pause horizon results
for missing required inputs or `D <= 0`; accept explicit zero spending
estimates. SpendGuard needs `E` but does not need `S`. Recompute on relevant
writes and on a new India business date; no simulation writes to the ledger.

### 8.3 CSV import and repeat detection

Use the [canonical CSV example](../data/sample-transactions.csv): UTF-8 with
header `date,type,amount,description,merchant,category,source_ref`. Require
`date`, `type` and decimal rupee `amount` plus description or category on
each row; blank merchant/source reference is allowed. Accept a UTF-8 BOM
and CSV quoting, normalize supported fields, and report invalid/unsupported
rows with their row numbers. Apply a local limit of 2 MiB and 5,000 data rows.

1. Generate a local SHA-256 digest of the file bytes. Combine it with the
   parsed data-row ordinal for `importRowKey`; identical rows at different
   positions remain distinct. Keep that key after the user edits a saved row.
2. Use `sourceRefKey` only when the user identifies a stable source namespace
   for the reference; a bare reference can be a hint but is not globally
   unique. Compare repeated scoped references against `originalRowKey`, a
   fingerprint of the normalized source fields before user edits. Skip known
   repeats; surface a differing original row under an existing reference as
   a conflict, never as a silent update or second charge. Apply the same
   checks within the batch and at commit.
3. If identity is uncertain (including an overlap with a manual or AI
   transaction), flag matching date, type and amount as a review candidate.
   Highlight matching normalized merchant or description as stronger evidence,
   not as a prerequisite: voice and CSV can describe the same charge
   differently. Do not auto-merge. Preview
   candidates, errors and exact skips, then commit only selected valid rows
   in one transaction. Re-importing identical bytes adds no already
   imported records; an intentionally deleted transaction can be imported
   again after review because its import keys were deleted with it.

### 8.4 MoneyLeak review

Use confirmed expenses with non-empty normalized merchants. Flag potential
duplicate payments when distinct transaction IDs share merchant, date and
amount. For monthly patterns, group by merchant and amount, sort distinct
dates, and find consecutive gaps of 25–35 days. Show one monthly finding per
group using its latest qualifying run; multiple payments on one date are
duplicate evidence, not extra months. Findings show their transactions and
rule; they do not prove duplicates or subscriptions.

Only user-reviewed avoidable monthly findings still backed by their evidence
contribute to potential savings. Count one amount per group per month and
multiply by 12 for the annual scenario at unchanged prices. A dismissed or
superseded finding contributes zero. Never delete a record, cancel an expense
or add estimated savings to recorded cash from this workflow.

## 9. API Design

The browser calls only the AI gateway and health endpoint. There are no
server CRUD, CSV, backup or financial-calculation routes. Health is available
even if no Sarvam key is configured or AI is disabled. All AI routes use
`Cache-Control: no-store`.

| Method and path | Request | Successful result |
| - | - | - |
| `GET /health` | None | Existing response: `{ "status": "ok", "service": "DhanSense-AI" }`. No provider call. |
| `POST /api/v1/sense/text` | JSON: `text`, `language`, `consent: true` | Validated intent result. |
| `POST /api/v1/sense/voice` | Multipart: one `audio` file, `language`, optional `spokenLanguage`, `consent` field equal to the string `true` | Same intent result, plus `transcript` for review on success. |

`language` selects the response UI only. Both language fields accept
`en`, `hi`, `mr`, `ta`, `bn`, `te`, `gu`, `kn`, `ml`, `pa`, or `od`.
Omit `spokenLanguage` for automatic detection (including mixed speech);
an explicit selection sets Saaras `language_code` to the code plus `-IN`.
Hinglish input goes through the same contract;
claim compatibility only after testing. Neither the client nor the
transcript can override the model ID, provider URL or system instructions.

### 9.1 Intent results

| `data.status` | Fields |
| - | - |
| `recognized` | `intent: "add_transactions"` and `drafts` (1–10), or `intent: "evaluate_purchase"` and positive integer `amountPaise`, or `intent: "explain_finances"` with `topic` and optional `focus` (see §9.2). |
| `needs_clarification` | `missingFields`: one or more approved field keys (`amount`, `date`, `type`, `description_or_category`, `topic`); the UI asks a localized follow-up or opens manual entry. No partial ledger write. |
| `unsupported` | No action; the client describes available tasks. |

A transaction draft contains `date`, `type`, `amountPaise` and the
description/category and optional merchant fields from §5. It has no
persistence ID, review status or import metadata. Ambiguous or missing
amounts, dates and transfer directions are clarification cases, not defaults.
Do not interpret an explicitly non-INR amount as rupees or perform a silent
currency conversion. To clarify, let the user correct the full input or open
the relevant local form; the gateway does not retain conversation state.

Example response to “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye,”
on the India business date December 26:

```json
{
  "data": {
    "status": "recognized",
    "intent": "add_transactions",
    "drafts": [
      { "date": "2026-12-26", "type": "expense", "amountPaise": 20000, "description": "Petrol", "category": "Transport" },
      { "date": "2026-12-26", "type": "expense", "amountPaise": 15000, "description": "Lunch", "category": "Food" }
    ]
  },
  "requestId": "req_example"
}
```

### 9.2 Explanation contract

| `topic` | Optional `focus` in the same intent response | Browser result |
| - | - | - |
| `runway` | `cash_projection` or `daily_allowance` | Explain projected cash through next income or daily discretionary room. |
| `available_funds` | `remaining_headroom` or `allocation_breakdown` | Explain what remains after bills, essentials and the reserve, or show how those allocations reduce spendable funds. |

The LLM interprets what the user is asking; it does not choose whether
their finances are on track. The browser checks the topic/focus pairing,
uses the latest local calculation and renders a matching localized
template. A focus changes emphasis only: it never hides an applicable
cash shortage, reserve shortfall, or stale/missing input. Describe zero
headroom as exact coverage, not extra money to spend. If finance inputs
are missing, ask locally instead of estimating. If the user declines AI,
or the gateway fails, the same explanations are available directly in the
financial tools. This preserves contextual explanations without a second
provider call or transmission of calculated balances.

## 10. External Service Integration

| Adapter operation | Planned provider call | Handling |
| - | - | - |
| Transcribe | [Saaras REST](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe): `POST /speech-to-text`, model `saaras:v4`, `mode=transcribe`, automatic language detection | Send a single validated WAV. Trim and check the transcript before LLM extraction. Empty speech is a recoverable input failure; never call the LLM with an empty transcript. |
| Classify and extract | [Sarvam Chat Completions v2](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2): `POST /v2/chat/completions`, candidate `sarvam-105b` | Send bounded text and explicit India business-date context with a fixed prompt and structured output. Return an intent, relevant draft fields or an explanation focus; validate independently and reject truncation and malformed output. |

Use `https://api.sarvam.ai` and send the server key in
`api-subscription-key`. Request JSON Schema output for the chosen model and
verify support with the project's credentials before enabling it. If only
JSON-object mode is available, use the same local schema to reject incorrect
responses. No tool calls, streaming, conversation history or arbitrary URLs.
Resolve clear relative dates such as “today”/“aaj” using the India date
captured for the request; ask for clarification when the date cannot be
resolved confidently. A nice-looking transcript is not proof that quantities
or categories are correct.

Use a 10-second transcription timeout, 12-second chat timeout, and
25-second overall AI request deadline including input handling. Abort on the
deadline or a client disconnect where possible. Do not auto-retry billable
calls; allow a deliberate retry when appropriate. The provider may still
bill work completed after client cancellation.

The documented API shapes and models are implementation targets. An earlier
Saaras connectivity check returned a non-empty transcript; the chosen model,
project key entitlements, JSON Schema mode, transcription quality, provider
limits, pricing/credits and retention still need release verification. Use
synthetic probes and document the input modes that actually work.

## 11. Validation and Error Handling

### 11.1 Boundary checks and initial limits

| Boundary | Policy |
| - | - |
| JSON requests | Preserve the 100 KB parser ceiling and apply strict per-route schemas. Trim text then accept 1–2,000 characters. Reject unknown fields, types, invalid enums and missing consent. |
| Voice upload | Accept one WAV: 16 kHz mono PCM, 16 bits, up to 30 seconds and 1 MiB of file data. The browser stops recording at 30 seconds and normalizes supported recorder output to WAV locally; offer typed/manual input if recording, decoding or conversion is unsupported. Bound parts/fields and memory with Multer after access checks. Check the RIFF/WAVE chunks, format and actual sample count server-side; reject malformed or mismatched containers and never trust a filename, declared MIME or client duration alone. |
| Provider responses | Limit response bytes while reading (64 KiB per call), transcripts to 2,000 characters, output to at most 1,024 chat tokens and 10 drafts. Validate response shape before rendering or returning it. Never silently truncate an utterance or batch. |
| Local forms, imports and backup | Apply shared money/date/type invariants, bound free-text fields (description 200 characters; merchant/category/obligation label 80 each), cap backups at 10 MiB before parsing, and validate records again before local commit. Check relationships and index uniqueness on restore. |

### 11.2 Stable responses and recovery

AI successes use `{ data, requestId }`; errors use
`{ error: { code, message, fields? }, requestId }`. `fields` can contain
safe field paths and issue codes, not rejected values. Clarification and
unsupported intent are successful classifications, not transport errors.

| HTTP | Error code | Client action |
| - | - | - |
| 400 | `INVALID_REQUEST`, `CONSENT_REQUIRED` | Fix input or offer the local workflow. |
| 404 | `NOT_FOUND` | Show a generic unavailable-message for unknown API routes. |
| 413 | `PAYLOAD_TOO_LARGE` | Shorten the text or recording. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Use the supported recording path or type instead. |
| 422 | `INVALID_AUDIO`, `TRANSCRIPT_EMPTY` | Re-record or type instead. |
| 429 | `RATE_LIMITED`, `AI_BUDGET_EXHAUSTED` | Respect `Retry-After` when there is a known reset; otherwise use the local workflow. |
| 502 | `AI_INVALID_RESPONSE` | Offer manual handling; do not use malformed output. |
| 503 | `AI_DISABLED`, `AI_UNAVAILABLE` | Use manual entry or a local explanation. Do not expose provider error or credential details. |
| 504 | `AI_TIMEOUT` | Offer a deliberate retry or manual fallback. |
| 500 | `INTERNAL_ERROR` | Show a generic error with the request ID. |

Map JSON parser, multipart, domain and provider failures in one Express error
handler. Keep local validation and IndexedDB errors in the browser: preserve
unsaved edits where possible, report whether the operation committed, and
never show a success state before the commit completes.

## 12. Security and Privacy

### 12.1 Request lifecycle and usage controls

1. Generate a request ID. Apply Helmet and exact-origin CORS for the
   configured frontend. On AI routes, reject a supplied Origin that does
   not match. Origin checks do not authenticate non-browser clients.
2. Before parsing a body, check `AI_ENABLED`, per-client request rate and
   concurrent capacity; return early when blocked. Apply the bounded
   route-specific parser and require explicit consent in the parsed
   request before forwarding anything to Sarvam. The UI is responsible for
   presenting the disclosure and not submitting on decline; the server
   checks the flag but cannot prove that the disclosure was seen.
3. Start with 10 AI requests per client per 5 minutes and at most 4 in-flight
   AI requests per instance. Use `express-rate-limit` with the actual
   deployment's verified proxy configuration; do not blindly trust forwarded
   client IPs. Document the selected Express `trust proxy` setting when
   verified on Render; keep it off locally. Release capacity on completion,
   parser rejection or cancellation, once request processing has stopped.
4. After validation and before the first provider call, reserve the entire
   request's maximum call count in one step from a shared in-process
   UTC-day budget of 100 units: one for text, two for voice. This avoids
   paying for transcription when no classification capacity remains.
   Do not refund reservations in the MVP; failed or timed-out work still
   counts toward the cap. A restart resets counters, so this is not a
   billing cap. Keep one Render instance and use provider-side credit/spend
   controls where available; leave public AI disabled if its cost exposure
   is unacceptable.

### 12.2 Data handling

- Read `SARVAM_API_KEY` from server-only configuration. Never ship it in a
  frontend bundle, pass it to the browser, or include it in logs. Ignore
  local environment files and use placeholders in committed examples.
- Before transfer, disclose that supplied text, or audio and its
  transcript, go to Sarvam and explain what is known about retention.
  Do not send a complete ledger, bank statement, backup, or app/session
  identifier to Sarvam. Release request audio buffers when processing ends;
  do not persist raw audio or transcripts in the gateway or include them in
  backups.
- Record only necessary operational metadata: request ID, route name,
  status/error code, duration and aggregate usage. Configure Pino to avoid
  printing request bodies, headers, full URLs/query strings, raw upstream
  errors or payloads. Do not persist per-client limiter keys in application
  logs.
- Render model/import strings as plain text. Enforce the frontend Content
  Security Policy at the frontend hosting layer: start with same-origin
  scripts, disallow object sources and framing, and allow connections only
  to the app and configured API. Verify the production build works under
  the policy; API Helmet headers alone do not protect the frontend page.
- IndexedDB is origin-scoped storage, not protection against malicious
  scripts running on that origin or users with access to the browser
  profile. Backups are user-managed sensitive files. Do not claim
  encryption, sync, guaranteed recovery or provider deletion.

## 13. Folder Structure

Keep separate package roots and build commands. This is the target layout;
add files as each workflow lands, not empty placeholders.

```text
backend/
  src/
    server.js                # Process startup and port binding (existing entry point)
    app.js                   # Express composition, exportable for tests
    config.js                # Validate server environment and defaults
    routes/                  # Health and versioned Sense endpoints
    middleware/              # Limits, request IDs and error mapping
    sense/                   # Schemas and AI orchestration
    integrations/sarvam.js   # Provider HTTP adapter
  tests/                     # API integration and provider adapter fixtures
  .env.example
frontend/
  src/
    domain/                  # Money, dates, balance, SpendGuard, MoneyRunway, MoneyLeak
    storage/                 # Dexie schema and transactional data operations
    ingestion/               # CSV preview, normalization and import identities
    sense/                   # Consent-aware client, recording and draft view state
    features/                # Profile, history, dashboard and other UI workflows
  tests/                     # Domain, storage and browser-facing workflows
data/
  sample-transactions.csv
docs/
  prd.md
  backend-design.md
```

## 14. Testing Strategy

Use synthetic data and a fixed India business date in deterministic tests.
Test pure functions with Vitest and Express endpoints with Supertest against
an injected provider adapter. Run browser smoke checks for actual IndexedDB
and microphone behavior; mocked APIs alone cannot confirm those workflows.

| Layer | Required coverage | PRD checks |
| - | - | - |
| Ledger and profile | Opening-day inclusion, historical edits, signed effects, refunds/transfers, exact paise, midnight boundary, freshness, invalid/future dates | AC-02–04, AC-11, AC-18 |
| Local writes | Match/pay/reopen obligations, competing payment links, batch rollback, stale preview, unsupported and valid backup/restore, delete and demo isolation | AC-05–07, AC-10, AC-23–24, AC-26 |
| Financial engine | Both SpendGuard outcomes, positive and negative cash projections, first shortage date, explicit zero vs missing, past income and overdue/paid/horizon boundaries; assert no ledger writes and that explanation focus never hides a shortage | AC-12–18, AC-21 |
| MoneyLeak | Distinct matching payments, duplicate rows vs duplicate payments, 25- and 35-day bounds, review/dismiss, annualization, invalidated evidence | AC-19–20 |
| Gateway | Consent rejection causes zero provider calls; text skips STT; voice sends validated audio first; no second call or calculation payload for explanation; invalid/truncated responses, empty transcripts, unsupported intents, timeout, request and concurrency limits, and provider failure | AC-08–09, AC-21–22, AC-25 |
| Deployed smoke | First-run/demo flow, reload persistence, HTTPS and CORS, keys absent from bundle, no provider traffic for local operations, no sensitive log payloads, budget switch and fallbacks | AC-01, AC-22, AC-25–26 |

Keep a small, explicit live provider check separate from the automated test
suite. Measure Hindi and English on representative clips and queries,
including amounts, multiple transactions, dates and ambiguity. Record
Hinglish accuracy separately before promising support. Run the app with
AI disabled and with a simulated timeout to verify the core flows still work.
See the [PRD acceptance criteria](prd.md#12-acceptance-criteria) for exact
financial test fixtures and the release definition of done.

## 15. Deployment Strategy

### 15.1 Targets and configuration

| Component | Proposed deployment |
| - | - |
| Express gateway | One [Render Node web service](https://render.com/docs/web-services), [root directory](https://render.com/docs/monorepo-support#setting-a-root-directory) `backend`, build `npm ci`, start `npm start`. Bind `0.0.0.0` to Render's `PORT` and use [HTTP health check](https://render.com/docs/health-checks) `/health`. No database or disk. |
| React client | [Vercel Vite project](https://vercel.com/docs/frameworks/frontend/vite), root `frontend`, install `npm ci`, build `npm run build`, publish `dist`. Configure SPA rewrites only if client-side path routing is added. |

Use the same tested Node major locally and on both platforms (target Node 24,
subject to clean builds). Commit lockfiles. Current backend commands run
JavaScript directly, so no backend compilation step is needed.

| Location | Planned environment variables |
| - | - |
| Render | `NODE_ENV=production`, platform-provided `PORT`, `CLIENT_URL` set to the exact production frontend origin, `SARVAM_API_KEY` set as a secret, and `AI_ENABLED=false` until validation is done. Fail startup on invalid required production configuration; if AI is disabled, no Sarvam key is required. |
| Vercel | `VITE_API_BASE_URL` set to the public HTTPS API origin. Vite embeds `VITE_*` values in the client; never put secrets here. |
| Local | Keep `PORT=5000` and `CLIENT_URL=http://localhost:5173` as local defaults and set the frontend API URL to `http://localhost:5000`. Track required variable names and safe defaults in example files, not actual keys. |

### 15.2 Release sequence and rollback

1. Build both packages from the lockfiles. Deploy the health-only gateway
   and a Vercel build early. Reserve a stable production frontend origin so
   subsequent deploys keep access to that origin's IndexedDB.
2. Check `/health`, production-origin API access, consent and rate controls.
   Vercel previews are separate origins; test with synthetic data and keep
   AI disabled or use a separately configured test gateway. Do not broaden
   the production origin allowlist for arbitrary previews.
3. After validating provider access, formats, cost controls and retention
   disclosure, enable AI and run one synthetic text and voice workflow on
   the deployed app. Verify that local features still work when AI is
   disabled. Do not claim unsupported capabilities in the demo.
4. If provider behavior or spend is abnormal, disable AI first. Roll back
   the gateway if needed. A frontend rollback does not downgrade IndexedDB:
   verify compatibility with the production schema or ship a forward fix.
   Never clear local user data as part of a release or rollback.

## 16. Technical Limitations and Trade-offs

| Decision | Benefit | Limitation and MVP response |
| - | - | - |
| Browser-local data, no login or sync | Minimal data transmission and simple deployment | Device/profile/origin changes and eviction can hide or remove records. Use versioned backups; do not promise offline reload before an app shell is implemented. |
| One INR pool with manual inputs | Predictable rules and simple reconciliation | No live balances, multiple accounts or payment execution. Label results as conditional estimates based on recorded data and assumptions. |
| Canonical CSV and conservative matching | Reliable repeat detection without deleting legitimate lookalikes | Unsupported statements must be converted; changed or overlapping exports may require manual review. |
| Deterministic projections and simple MoneyLeak rules | Explainable and testable outputs | Forecasts are scenarios, recurrence is evidence rather than proof, and savings require user review. |
| Bounded synchronous AI, no queues | Small integration surface and fast manual fallback | Provider delays, short recording limits and browser audio compatibility can interrupt voice flows. Keep text and manual paths independent. |
| One gateway with in-memory limits | No distributed storage or authentication infrastructure | Limits reset on restart, and an IP can represent many users. Use a conservative public budget and keep the kill switch; distributed quotas are out of scope. |
| Constrained AI explanations | No fabricated figures or model-directed actions | Narration is less flexible than free-form chat. Use localized templates and keep unsupported intents explicit. |

**Status:** The design is documented; it is not a release claim. Start with
a working local path from a synthetic profile and ledger to a SpendGuard
decision. Build the remaining Day 2 data workflows and Day 3 calculations
on that foundation. Run a small synthetic browser-to-Saaras recording probe
early to expose recording and provider compatibility issues before the Day 4
AI integration. Use Day 5 for deployed validation and release checks. Keep
P1 out until the P0 workflows are verified.
