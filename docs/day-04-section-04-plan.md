# Day 4 · Section 4 — Validate languages, privacy and failure handling

**Status:** Implemented and verified · 28 December 2026 · **Timebox:** 60 minutes. Expands [Day 4 §4](./day-04.md#4-validate-languages-privacy-and-failure-handling--1-h) using the [PRD](./prd.md) (AC-08/09/21/22/25 and the evaluation targets) and [backend design](./backend-design.md) (§§9–12, 14). Test the existing [extraction](./day-04-section-02-plan.md) and [explanation](./day-04-section-03-plan.md) paths before deployment; this section does not deploy or enable public AI.

### Verification — 28 December 2026

**Pass for the Day 4 synthetic targets.** Local Express with live Saaras v4 and Sarvam 105B, business date fixed to 2026-12-28 IST. The isolated evaluation used a 35-request window and unchanged 100-unit budget; production settings were not relaxed. Voice used 15 distinct 16 kHz Bulbul v3 synthetic WAVs (Ritu/Shubh), auto-detection, no speech hint. Bulbul was a fixture generator only. Output language: Hindi for Hindi; English otherwise.

| Input | Text intents | Text fields | Voice intents | Voice fields |
| --- | ---: | ---: | ---: | ---: |
| English | 7/7 | 12/12 | 5/5 | 8/8 |
| Hindi | 7/7 | 12/12 | 5/5 | 12/12 |
| Hinglish | 6/6 | 20/20 | 5/5 | 12/12 |
| Total | 20/20 | 44/44 | 15/15 | 32/32 |

Pair drafts in utterance order. Score India date, type, exact paise and relevant item label per expected draft, counting absent fields as misses. No missing or extra drafts. Purchase checks required the right price, explanations the right topic, and clarifications the expected field (additional fields did not fail the case). First pass: 30/32 voice fields; both Hinglish batch labels were in Devanagari rather than requested English. Clarified the prompt and reran the same 35 cases; table shows the rerun. This is a regression set, not independent accuracy data.

| IDs | Synthetic inputs and expected outcomes (first 15 also spoken) |
| --- | --- |
| 01–05 English | Lunch ₹50 today; taxi ₹120 yesterday; shoes ₹3,000 purchase; lasts until payday → runway; tea without price → amount |
| 06–10 Hindi | Tea ₹30 today; petrol ₹200 + lunch ₹150 today; shoes ढाई हजार → ₹2,500 purchase; spendable funds; joke → unsupported |
| 11–15 Hinglish | “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye”; completed bus ₹40 yesterday; headphones ₹1,500 purchase; payday runway; lunch without price → amount |
| 16–20 text only | English coffee ₹49.50 today and bitcoin request (unsupported); Hindi missing meal amount and ambiguous bus date; Hinglish tea ₹२० + bus ₹४० today |

**Privacy and recovery:** Injected adapter checks covered consent, disabled AI, malformed/oversized output, empty speech, timeout, outage, capacity release, rate window and UTC budget rollover. A synthetic typed runway question made one extraction call with only system context and the question, no STT or narration. No key found in the tracked files, local build or deployed JS. Sampled Render application logs contained operational metadata, not test payloads. See [deployed checks](./day-04-section-06-plan.md) for browser results.

**Not verified:** Natural speech and fluent review for the [nine additions](./sense-ai-language-expansion-plan.md) remain separate. Day 5 owner: demo team; record consented human clips, compare transcript and draft against expected values, and retain misses separately from synthetic results.

## 1. Measure language behavior — 25 min

- Prepare synthetic fixtures with an explicit India business date and expected intent, draft count and required fields. Use 20 representative intent queries across English, Hindi and Hinglish, plus a separate target of 15–20 voice clips. Include text and voice, single and batch expenses, date and INR amount variations, purchase/runway questions, missing fields and unsupported requests. Include the ₹200 petrol plus ₹150 lunch example.
- Exercise real English and Hindi text and voice paths end to end where provider access is available: review the transcript or intent, inspect drafts and compare financial explanations against local results. Record Hinglish separately. The English/Hindi response setting is not a claim about the language spoken in the clip.
- Score **correct intents / 20** (target at least 18) and **correct required fields / expected required fields** (target at least 90%). Pair expected and returned drafts consistently; count missing drafts' fields as incorrect and report extra drafts separately. Score clarification and unsupported examples by their expected outcome rather than as extraction examples. Record sample sizes and misses by language and input mode. Separate mocked results from live evidence; mark incomplete runs as incomplete and do not claim unverified coverage.

## 2. Verify consent and data handling — 15 min

| Boundary | Check |
| --- | --- |
| Browser | Disclosure identifies Sarvam and what text, audio or transcript is transferred. Selecting a file or declining consent causes no AI request. State only verified retention facts; do not promise zero retention or third-party deletion. Verify informed consent before sending. |
| Gateway and provider | Instrument the injected adapter to confirm missing consent and disabled AI cause zero provider calls. For authorized flows, inspect only synthetic data: send the selected input, not full records, account/session identifiers, calculated balances, CSV or backups. Verify text skips transcription and no second explanation call occurs. |
| Storage, logs and bundle | Verify no gateway persistence of raw audio or transcripts, and no raw audio or transcripts in application backups. Logs should contain operational metadata only, not bodies, headers, provider payloads or credentials. Check the built client and tracked configuration without printing secrets; the Sarvam key must stay server-side. |

Use a disposable browser context and inspect requests during local ledger, CSV and forecast operations with AI disabled. Reserve deployed HTTPS, origin and frontend CSP verification for [Day 4 §6](./day-04.md#6-deploy-test-end-to-end-and-hand-off--1-h-45-min). Local checks do not certify deployed AC-25.

## 3. Exercise failure and recovery — 15 min

Use the [gateway suite](../backend/tests/gateway.test.js) and [Sense suite](../frontend/tests/sense.test.ts). Prefer injected failures in the test gateway over spending live quota. Add targeted cases where coverage is missing.

| Scenario | Expected result |
| --- | --- |
| Consent declined, microphone denied, invalid WAV or empty speech | No unauthorized transfer. Invalid WAV stops before transcription; empty speech stops before extraction. Offer typing, manual entry or a deliberate retry. |
| Malformed or truncated output, provider outage or timeout | No invented drafts, financial figures, or ledger changes. Show a recoverable error; keep the prior confirmed records and local tools usable. |
| Rate limit, concurrency limit, exhausted budget or disabled AI | Reject requests before provider work when the limit is reached. Check the backend design's initial limits: 10 requests per client per five minutes, four in-flight requests, and a shared 100-unit UTC-day budget. Text reserves one unit, voice two before the first provider call; rejected or finished requests must not leave capacity stuck. |

## 4. Record results and hand off — 5 min

Record the revision, configuration without secrets, fixture counts, scores, and privacy/recovery results as **Pass**, **Fail**, or **Not verified**, with a repro and owner for any gap. For risk or quota reasons, leave unrun live checks visible rather than substituting mock results. Hand usability fixes to Section 5 and deployed checks to Section 6.

**Exit criteria:** AC-22 checks show no unconfirmed writes or unauthorized provider calls, failures preserve local workflows, and language results state what the evidence supports. Any failed or unverified requirement remains visible in the handoff.
