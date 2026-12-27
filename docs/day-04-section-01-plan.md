# Day 4 · Section 1 — Audit the existing AI integration

**Status:** Plan only · **Timebox:** 45 minutes. This expands [Day 4 §1](./day-04.md#1-audit-the-existing-ai-integration--45-min), following the [PRD acceptance criteria](./prd.md#12-acceptance-criteria) (AC-08/09/21/22/25) and [backend design](./backend-design.md) (§§9–12 and 14–15). Audit the current implementation first; feature changes and deployment belong to later sections.

## 1. Establish the baseline — 10 min

Record the Git revision, working-tree changes and Node version. Run from the repository root:

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

Record pass/fail, counts, warnings and any reproduction steps. Read the existing [gateway tests](../backend/tests/gateway.test.js) and [Sense tests](../frontend/tests/sense.test.ts) to distinguish verified behavior from missing coverage. Injected or mocked adapter tests are not evidence of live provider compatibility.

## 2. Trace the current voice and text workflows — 15 min

| Path | Audit checkpoints |
| --- | --- |
| Typed and recorded input | Trace [SensePanel](../frontend/src/features/SensePanel.tsx), [audio conversion](../frontend/src/sense/audio.ts), and the [API client](../frontend/src/sense/client.ts). Confirm typed input skips transcription. Voice converts locally to the supported WAV format and sends only the authorized clip. Verify the consent gate and recovery when recording, upload, or the gateway fails. |
| Gateway and provider | Trace [Express routes](../backend/src/app.js), [request controls](../backend/src/middleware/security.js), [schemas](../backend/src/sense/schemas.js), [intent service](../backend/src/sense/service.js), and the [Sarvam adapter](../backend/src/integrations/sarvam.js). Check bounded input, date/language context, transcription before extraction for voice, structured result validation, and safe fallback for empty, ambiguous, or failed output. Verify denied consent prevents a provider call. |
| Draft review and saving | Follow returned drafts into the review UI and [local storage](../frontend/src/storage/db.ts). Check correction, overlap warnings, selective confirmation, and discard; only confirmed drafts write to the selected dataset. Missing amounts or dates must not be invented. |
| Purchase and runway answers | Compare [Sense explanations](../frontend/src/sense/explanations.ts) with [SpendGuard](../frontend/src/domain/spendGuard.ts), [MoneyRunway](../frontend/src/domain/moneyRunway.ts), and the [Day 3 fixtures](./day-03-section-05-plan.md). Identify which paths reuse verified results and where runway still calculates separately. Record gaps around the first shortage date, missing inputs and warnings that must survive an allowance-focused question. Do not refactor here. |

Use synthetic inputs in a disposable browser context. Where configured provider access is available, smoke-test one text purchase question and one short spoken batch expense. Record whether the transcript, drafts or intent matched expectations; do not retain audio, secrets, or personal input in the notes. If live access is unavailable, mark it **Not verified** with the reason and continue the local audit. Leave full language scoring to Section 4.

## 3. Check deployment readiness without deploying — 10 min

- Compare the [gateway configuration](../backend/src/config.js), [example environment](../backend/.env.example), and frontend API configuration against backend design §15. Check Node and lockfile compatibility, the backend start command, health route, and frontend build output.
- Map the planned Render and Vercel settings: platform `PORT`, exact frontend origin in `CLIENT_URL`, public HTTPS API origin in `VITE_API_BASE_URL`, and server-only `SARVAM_API_KEY`. Verify that the gateway can start with AI disabled and that local features do not depend on it. Never copy actual secrets into the audit.
- Record missing hosting access, URLs, configuration or other inputs needed for the later deployment. Do not create services, change remote settings, or enable public AI during this audit.

## 4. Record gaps and hand off — 10 min

For each check, record **Pass**, **Fail**, or **Not verified**, the evidence type (code inspection, automated test, local browser, or live provider), and the next owning section. Give failures a reproducible input and expected versus observed behavior.

- **Section 2:** Extraction, audio and draft-review gaps.
- **Section 3:** Intent routing and any divergence from verified local calculations.
- **Section 4:** Language evidence, consent, privacy and failure handling.
- **Section 5:** Keyboard, mobile, or feedback issues observed in the smoke test.
- **Section 6:** Deployment prerequisites and blockers.

**Done when:** The baseline is recorded, the two input paths and local write boundary are traced, runway discrepancies are identified, and each remaining gap has an owner. A blocked live check must stay visible; it does not prevent recording the audit or count as a verified live result.
