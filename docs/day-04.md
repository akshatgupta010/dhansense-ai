# Day 4 — Sense AI and the first deployed workflow

**28 December 2026 — First deployed pass complete.** [Open DhanSense](https://dhansense-ai.vercel.app) · [Extraction results](./day-04-section-02-plan.md) · [Language and privacy results](./day-04-section-04-plan.md) · [Deployment evidence and Day 5 handoff](./day-04-section-06-plan.md). Speech tests used synthetic recordings, not human speakers.

**Plan · 8 hours.** Build on the existing voice and text integration and the [Day 3 handoff](./day-03-section-05-plan.md). Follow the [PRD](./prd.md) and [backend design](./backend-design.md). The goal is a deployed workflow where users can review a spoken expense, confirm it locally, and ask a purchase or runway question. The model interprets the request; the browser calculates the answer.

## 1. Audit the existing AI integration — 45 min

- Run the backend and frontend tests, frontend lint and production build. Trace typed and recorded input from the Sense panel through Express to the provider adapter and back to draft review.
- Separate working behavior from gaps. In particular, identify the remaining runway arithmetic in [Sense explanations](../frontend/src/sense/explanations.ts) and compare it with the verified [MoneyRunway calculation](../frontend/src/domain/moneyRunway.ts).
- Check the deployment configuration early so missing access or build issues surface before Section 6.

**Review:** Record the baseline, distinguish mocked tests from live checks, and list the gaps that block the end-to-end workflow.

## 2. Refine voice and text extraction — 1 h 30 min

- Verify microphone recording and upload, local WAV conversion, explicit consent, and server-side validation. Send voice to Saaras v4 for transcription; typed text skips transcription. Send only nonempty, bounded input to Sarvam 105B for classification and extraction.
- Validate one to ten drafts against the current India business date and INR rules. Clarify missing amounts, dates or directions rather than guessing. Show the transcript, editable drafts and possible overlaps; save only selected, confirmed records in one local transaction.

**Review (AC-08/09):** “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye” produces two dated drafts for ₹200 and ₹150. Verify correction, selective save, discard and a missing-amount example. No unconfirmed writes.

## 3. Connect intents to verified financial explanations — 1 h 30 min

- Route supported requests to transaction review, purchase evaluation, or an explanation of runway or available funds. Ask for clarification when needed and give a clear fallback for unsupported requests.
- Reuse SpendGuard for purchases, MoneyRunway for forecasts, and the shared planning base for available funds. Replace duplicate forecast arithmetic in Sense. Use local English/Hindi templates, not a second model call, to explain the results.
- Preserve distinctions between current cash, planning shortfall, reserve headroom and projected shortage. Include the first negative closing date when relevant. Never hide a warning because the user asked only about daily allowance.

**Review (AC-21):** Compare answers with the Day 3 dashboard fixtures, including the ₹3,000 purchase that leaves ₹7,000 cash but exceeds the plan by ₹500. Missing inputs must not become zeros, and questions must not create expenses.

## 4. Validate languages, privacy and failure handling — 1 h

- Check English and Hindi end to end. Record Hinglish results separately. Use labelled synthetic examples covering dates, amounts, multiple expenses, ambiguity and unsupported queries.
- Measure against the PRD targets: at least 90% required-field accuracy and at least 18 correct classifications out of 20 queries. Aim for 15–20 voice clips; report actual sample sizes and errors rather than treating targets as results.
- Verify consent refusal, denied microphone access, empty speech, malformed output, timeout, rate and budget limits, and disabled AI. Inspect requests and logs for unnecessary data. Keep API credentials server-side and never upload the ledger, CSV or backups.

**Review (AC-22/25):** Declined consent causes no provider request. Failures leave records intact, and typed, manual or local calculation paths remain available as appropriate.

## 5. Refine the responsive interface — 1 h 30 min

- Walk through profile setup, CSV import, voice recording, batch review, confirmation and purchase checks on desktop and a narrow mobile viewport. Check keyboard controls, visible focus, labelled errors and progress feedback.
- Make consent, recording state, review choices, missing inputs and financial warnings easy to find. Keep SpendGuard, MoneyRunway and MoneyLeak usable without opening Sense AI.
- Check common local calculations on 200 synthetic transactions against the PRD’s 500 ms target, excluding file reading, user review and network time.

**Review:** Complete a keyboard and mobile walkthrough, record usability issues, and prioritize fixes that block the demo over decorative changes.

## 6. Deploy, test end to end and hand off — 1 h 45 min

- Build from lockfiles. Follow backend design §15: deploy the Express gateway on Render with AI initially disabled and the Vite client on Vercel. Use HTTPS, a stable frontend origin, exact CORS configuration, and server-only secrets.
- Verify health, consent, request limits, the usage budget and local operation with AI disabled. After validating provider configuration and disclosure, enable AI and run synthetic text and voice workflows through the deployed client.
- Confirm a reviewed expense, reload on the same origin, and compare a purchase or runway explanation with the dashboard. If provider behavior or spend is abnormal, disable AI first and retain local functionality.

**Review:** Record deployed URLs, tested revision, commands and outcomes, language results, known limitations and any blockers. A local-only success does not count as a deployed pass. Hand off final demo preparation, README/video, release verification and at least four hours of fix time to Day 5.
