# DhanSense-AI

**Think before you spend.**

DhanSense-AI is a local-first, multilingual personal finance assistant being built for the **Sarvam Year-End Hackathon** under the *Save More Money* track. It is designed to help students and young adults understand the consequences of purchases, manage their money until their next income date, and identify potentially avoidable expenses.

> **Development status:** Day 1 — Project initialization and technical validation. The financial features described below are the planned MVP, not yet a released product.

## The Problem

Managing a limited monthly allowance or salary can be difficult. Most expense trackers explain where money went after it has been spent, but users also need to understand whether a purchase fits their upcoming financial commitments.

DhanSense-AI focuses on answering three questions:

- Can I afford this purchase without compromising my financial plan?

- Will my recorded funds last until my next allowance or salary?

- Are there recurring or potentially duplicate payments I should review?

It also aims to make expense recording easier through voice and natural-language input rather than requiring repeated manual entry.

## Planned MVP Features

| Feature | Purpose |
| - | - |
| Financial Profile | Set opening balance, next income date, financial obligations, daily spending estimates and a savings reserve. |
| Transaction Management | Add, edit and delete transactions; import a documented CSV format with validation and duplicate checks. |
| SpendGuard | Simulate the financial impact of a discretionary purchase before spending. |
| MoneyRunway | Estimate daily spending flexibility and potential cash shortages until the next income date. |
| MoneyLeak | Flag potentially duplicate or recurring payments for user review. |
| Sense AI | Convert English, Hindi or Hinglish voice/text input into structured transaction drafts and explain financial results. |
| Local Data Controls | Keep records on the device, with planned backup/export, restore and demo-data options. |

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

Financial calculations are designed to run locally using deterministic business rules. Sarvam AI is intended for speech recognition, intent extraction and natural-language explanations, not for calculating balances or autonomously changing financial records. Personal financial data will remain in the browser by default, with only necessary, user-authorized context sent to external AI services.

## Tech Stack

| Layer | Technology |
| - | - |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express |
| Local database | IndexedDB with Dexie.js (planned data layer) |
| Speech recognition | Sarvam Saaras |
| Language model | Sarvam 105B (planned intent extraction and explanations) |
| Data exchange | REST APIs, JSON and CSV |
| Version control | Git and GitHub |

## Sarvam AI Integration

The planned voice workflow is:

```text
Voice input
    -> Saaras speech-to-text
    -> LLM intent and transaction extraction
    -> Structured transaction draft
    -> Validation and user confirmation
    -> Local financial records
```

For example, a user may say:

> Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye.

The intended result is two draft expense records, which the user reviews before either is saved.

Initial Saaras API connectivity has been verified and a non-empty transcript was returned. Full transcription accuracy across Hindi, English and Hinglish, structured LLM extraction, and application-level integration remain to be validated.

## Project Structure

```text
DhanSense-AI/
├── backend/
│   ├── src/
│   │   └── server.js
│   ├── tests/
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
├── data/
│   └── sample-transactions.csv
├── docs/
│   ├── prd.md
│   └── backend-design.md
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

> Never commit `.env` files or expose API keys in the browser. Use the backend gateway for external AI requests. The current application is a development scaffold; complete feature workflows are still in progress.

## Five-Day Development Roadmap

| Day | Focus | Status |
| - | - | - |
| Day 1 | PRD, architecture plan, repository, project initialization and API verification | In progress |
| Day 2 | Financial profile, local storage, transaction CRUD and CSV import | Planned |
| Day 3 | SpendGuard, MoneyRunway, MoneyLeak and financial rule tests | Planned |
| Day 4 | Sarvam voice/text integration, AI workflows and initial deployment | Planned |
| Day 5 | End-to-end testing, security checks, final UI, documentation and demo | Planned |

### Day 1 Progress

- [x] Product requirements documented

- [x] GitHub repository initialized

- [x] React and Express project scaffolds created

- [x] Initial Saaras API access tested

- [x] Sample transaction CSV file created

- [x] Complete backend design and data model

- [x] Verify LLM extraction and multilingual speech accuracy

- [x] Implement and test the complete MVP workflows

## Privacy and Financial Safety

DhanSense-AI is intended to be a budgeting and decision-support tool, not a bank, payment service or investment adviser. It does not connect to bank accounts or execute payments. Recorded balances and forecasts are estimates based on user-provided information and may be incomplete. AI-extracted records require explicit user confirmation before saving, and potential duplicate or recurring payments are review signals rather than proven fraud or guaranteed savings.

## Documentation

- [Product Requirements Document](docs/prd.md)

- [Backend Design](docs/backend-design.md)

## Author

**Akshat Gupta** — [GitHub](https://github.com/akshatgupta010)

Built for the Sarvam Year-End Hackathon.
