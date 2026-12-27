# DhanSense-AI

**Think before you spend.**

DhanSense-AI is a local-first, multilingual personal finance assistant being built for the **Sarvam Year-End Hackathon** under the *Save More Money* track. It is designed to help students and young adults understand the consequences of purchases, manage their money until their next income date, and identify potentially avoidable expenses.

> **Development status:** Day 4 (pre-deployment) — Dark-first UI, onboarding, isolated sample data, local ledger, bills, SpendGuard, MoneyRunway, MoneyLeak, CSV import, backup/restore, and **Sense AI** (`saaras:v4` + `sarvam-105b`, 11 response languages) are implemented locally. Live voice verification for the 9 newly added locales, public deployment, and final demo checks remain.

## The Problem

Managing a limited monthly allowance or salary can be difficult. Most expense trackers explain where money went after it has been spent, but users also need to understand whether a purchase fits their upcoming financial commitments.

DhanSense-AI focuses on answering three questions:

- Can I afford this purchase without compromising my financial plan?

- Will my recorded funds last until my next allowance or salary?

- Are there recurring or potentially duplicate payments I should review?

It also aims to make expense recording easier through voice and natural-language input rather than requiring repeated manual entry.

## MVP Features

| Feature | Status | Purpose |
| - | - | - |
| Financial Profile | Implemented | Set opening balance/date (with replacement preview), next income date, expected income, daily spending estimates, and savings reserve. |
| Transaction Management | Implemented | Add, edit, delete, search, and filter confirmed transactions (`income`, `expense`, `refund`, `transfer_in`, `transfer_out`); exact integer paise & IST dates. |
| Obligations & Settlement | Implemented | Track one-off bills; settle by linking an existing matching expense or recording a new one atomically; auto-reopen on incompatible edits/deletes. |
| SpendGuard | Implemented | Simulate an unplanned purchase before spending; separate cash coverage from plan shortfall and daily flexibility without mutating the ledger. |
| MoneyRunway | Implemented | Project cash until next income using shared planning logic; surface daily allowance, reserve headroom, cash shortage, and first negative closing date. |
| MoneyLeak | Implemented | Flag possible duplicate (same-day) and monthly recurring (25–35 day) charges with evidence; persist review decisions and estimate savings only for confirmed avoidable monthly items. |
| CSV Import | Implemented | Local canonical CSV preview/import via Papa Parse with validation, row editing, exact-repeat protection (`SHA-256`), optional scoped `source_ref`, and overlap review. |
| Sense AI | Implemented | Consent-gated voice (`saaras:v4`) and text (`sarvam-105b`) gateway across 11 response languages (`en`, `hi`, `mr`, `ta`, `bn`, `te`, `gu`, `kn`, `ml`, `pa`, `od`) with local explanations and Indic-digit support. |
| Local Data Controls | Implemented | Versioned 10 MiB JSON export, validated restore preview, safe clear-dataset, dark-first onboarding, and isolated `dhansense-demo` sample mode with reset. |

## Architecture

```mermaid
flowchart TD
    U[User] --> UI[React and TypeScript Frontend]
    UI <--> DB[IndexedDB / Dexie]
    UI <--> FE[Local Financial Engine]
    UI -->|Explicitly requested AI operation| API[Node.js and Express Gateway]
    API --> STT[Sarvam Saaras Speech-to-Text]
    API --> LLM[Sarvam LLM]
    STT --> API
    LLM --> API
    API --> V[Draft validation and user review]
    V -->|Confirmed transactions only| UI
```

Financial calculations run locally using deterministic business rules. Sarvam AI is used solely for speech recognition, intent classification, and structured transaction draft extraction — never for calculating balances or autonomously changing records. Personal financial data stays in the browser by default, with only consented text or audio sent to Sarvam.

## Tech Stack

| Layer | Technology |
| - | - |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express |
| Local database | IndexedDB with Dexie.js (`dhansense-personal`, `dhansense-demo`) |
| Validation & CSV | Zod v4 (client & server), Papa Parse (local CSV) |
| Speech recognition | Sarvam Saaras (`saaras:v4`) |
| Language model | Sarvam 105B (`sarvam-105b`, `json_object` mode + Zod validation) |
| Testing | Vitest + `fake-indexeddb` (frontend), Node built-in `node:test` (backend) |
| Data exchange | REST APIs, JSON and CSV |
| Version control | Git and GitHub |

## Sarvam AI Integration

The Sense AI voice and text workflow is:

```text
Voice input (mic recording or audio file, converted locally to 16 kHz mono PCM WAV)
    -> Express gateway (consent, Origin, rate/concurrency limits, daily budget)
    -> Saaras v4 speech-to-text (POST /speech-to-text)
    -> Sarvam 105B intent & INR extraction (POST /v2/chat/completions)
    -> Strict Zod v4 validation
    -> Editable transaction draft (or local SpendGuard / runway explanation)
    -> Explicit user confirmation
    -> Atomic commit to IndexedDB (Dexie)
```

For example, a user may say or type:

> Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye.

Sense AI transcribes the clip with `saaras:v4`, extracts two dated INR expense drafts (**Petrol ₹200 Transport**, **Lunch ₹150 Food**) using `sarvam-105b`, and lets the user edit and confirm before saving.

**Current validation status:**
- **Products integrated:** Only **Saaras (`saaras:v4`)** and **Sarvam 105B (`sarvam-105b`)** are integrated. Bulbul (TTS), Vision/Document AI, and Mayura/Translation API remain unimplemented P1 ideas — the 11-language UI uses local dictionaries plus `sarvam-105b` directly.
- **`saaras:v4` (STT):** Verified live (`200 OK` in `192 ms` on the local check clip, auto-detected `en-IN`, confidence `0.937`). Live voice accuracy across the 9 newly added Indian languages (`mr`, `ta`, `bn`, `te`, `gu`, `kn`, `ml`, `pa`, `od`) has **not yet been verified** with recorded clips.
- **`sarvam-105b` (LLM):**
  - Core prompts (English/Hindi/Hinglish): **9/9 passed** (`99–389 ms`), covering multi-expense extraction, purchase checks, runway/Hindi budget queries, missing-amount clarification, prompt injection, non-INR rejection, and out-of-scope rejection.
  - 9 new Indian languages (initial live text batch): **9/9 passed** two-item expense batch extraction (`195–493 ms`, native-script descriptions, exact INR paise & date) and **9/9 passed** `₹2,500` purchase evaluation (`118–190 ms`); **7/9 passed** ambiguous/missing-amount clarification (`ta` and `ml` returned `amountPaise: 0`, which strict Zod validation safely rejected as `502 AI_INVALID_RESPONSE` with no draft saved). Marathi Indic digits (`₹२००` / `₹१५०`) and Hindi/Tamil/Odia runway queries also passed.
- **UI language check:** Native-script dictionaries and local explanation templates pass automated checks for all 11 locales (with `od` mapped to `or-IN`). Native-speaker copy review and final 360 px visual checks for the new locales remain pending.

### Gateway Endpoints

| Method & Path | Purpose |
| - | - |
| `GET /health` | Liveness check (`{ "status": "ok", "service": "DhanSense-AI" }`); no provider call. |
| `POST /api/v1/sense/text` | Consent-gated text intent & draft extraction (`sarvam-105b`). |
| `POST /api/v1/sense/voice` | Consent-gated WAV upload (max 1 MiB, 30 s, 16 kHz mono 16-bit PCM) → `saaras:v4` → `sarvam-105b`. |

## Project Structure

```text
DhanSense-AI/
├── backend/
│   ├── src/
│   │   ├── server.js              # Entry point and port binding
│   │   ├── app.js                 # Express app & Sense AI routes
│   │   ├── config.js              # Environment validation & limits
│   │   ├── integrations/sarvam.js # Saaras v4 & Sarvam 105B adapter
│   │   ├── middleware/security.js # Request IDs, Origin, rate/budget limits, errors
│   │   └── sense/                 # Zod schemas, WAV validator & orchestration
│   ├── tests/gateway.test.js      # Integration & safety tests (mocked adapter)
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── domain/                # Money, IST dates, ledger, obligations, planning, SpendGuard, MoneyRunway, MoneyLeak
│   │   ├── storage/               # Dexie schema, atomic writes, JSON backup/restore & sample seed
│   │   ├── ingestion/             # Local CSV parsing & deduplication review
│   │   ├── sense/                 # WAV recorder/encoder, API client, explanations, 11-locale dictionaries
│   │   ├── features/              # Welcome, Overview, editors, SpendGuard, MoneyRunway, MoneyLeak, CSV, LocalData, Sense AI
│   │   └── App.tsx
│   ├── tests/                     # 135 Vitest domain, ingestion, storage & Sense AI tests
│   └── package.json
├── data/
│   └── sample-transactions.csv
├── docs/
│   ├── prd.md
│   ├── backend-design.md
│   ├── design-system.md
│   ├── day-01.md
│   ├── day-02.md
│   ├── day-03.md
│   ├── day-04.md
│   └── sense-ai-language-expansion-plan.md
└── README.md
```

## Getting Started

### Prerequisites

- Node.js and npm (use a version compatible with the project's Vite release)

- Git

- Sarvam API key for testing AI capabilities

### 1. Clone the repository

```bash
git clone https://github.com/akshatgupta010/dhansense-ai.git
cd dhansense-ai
```

### 2. Start the backend

```bash
cd backend
npm install
```

Create `backend/.env` using `.env.example` as a reference:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
SARVAM_API_KEY=your_api_key_here
AI_ENABLED=true
SARVAM_BASE_URL=https://api.sarvam.ai
AI_DAILY_BUDGET=100
```

```bash
npm run dev
```

The backend health endpoint is available at:

```text
http://localhost:5000/health
```

### 3. Start the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`).

> Never commit `.env` files or expose API keys in the browser. Use the backend gateway for external AI requests.

### 4. Run tests, lint, and build

From the repository root:

```bash
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Five-Day Development Roadmap

| Day | Focus | Status |
| - | - | - |
| Day 1 | PRD, architecture plan, repository, project initialization and API verification | Completed |
| Day 2 | Financial profile, local storage, transactions, obligations, SpendGuard, CSV import, backup/restore | Completed |
| Day 3 | MoneyRunway, MoneyLeak, shared planning base and financial rule tests | Completed |
| Day 4 | Dark-first UI, onboarding, sample mode, 11-language Sense AI, live verification and deployment | In progress (live voice checks for 9 new locales & deployment pending) |
| Day 5 | End-to-end testing, security checks, final UI, documentation and demo | Planned |

### Progress Checklist

- [x] Product requirements, backend design, and dark-first design system documented
- [x] GitHub repository, React frontend, and Express backend initialized
- [x] Dexie schema (`dhansense-personal` / `dhansense-demo`) and shared INR/IST rules
- [x] Financial profile, transaction CRUD, recorded balance, and opening-balance preview
- [x] Obligations CRUD and atomic expense settlement/reopening
- [x] Shared planning base, SpendGuard, MoneyRunway, and MoneyLeak with review persistence
- [x] Canonical CSV import, validation, editing, and duplicate/overlap review
- [x] Versioned JSON backup/export, validated restore preview, clear-data, and isolated sample mode
- [x] Dark-first UI with welcome/onboarding, section navigation, and accessible dialogs
- [x] Sense AI gateway & UI (`saaras:v4` + `sarvam-105b`) with 11 response languages and Indic-digit support
- [x] Automated backend (9 tests) and frontend (135 tests) suites, ESLint, and production build passing
- [ ] Live `saaras:v4` voice tests and native-speaker copy review for the 9 newly added locales
- [ ] Tune Tamil/Malayalam vague-amount clarification (`amountPaise: 0` currently rejected safely as `502`)
- [ ] Public deployment (Vercel + Render), CSP headers, real-user usability check, and final demo video

## Privacy and Financial Safety

DhanSense-AI is intended to be a budgeting and decision-support tool, not a bank, payment service or investment adviser. It does not connect to bank accounts or execute payments. Recorded balances and forecasts are estimates based on user-provided information and may be incomplete. AI-extracted records require explicit user confirmation before saving, and potential duplicate or recurring payments are review signals rather than proven fraud or guaranteed savings.

## Documentation

- [Product Requirements Document](docs/prd.md)
- [Backend Design](docs/backend-design.md)
- [Design System & UX Plan](docs/design-system.md)
- [Sense AI Language Expansion Plan](docs/sense-ai-language-expansion-plan.md)
- [Daily Plans (Days 1–4)](docs/day-04.md)

## Author

**Akshat Gupta** — [GitHub](https://github.com/akshatgupta010)

Built for the Sarvam Year-End Hackathon.
