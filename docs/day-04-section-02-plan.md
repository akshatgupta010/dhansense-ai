# Day 4 · Section 2 — Refine voice and text extraction

**Status:** Implemented and verified · 28 December 2026 · **Timebox:** 90 minutes. Expands [Day 4 §2](./day-04.md#2-refine-voice-and-text-extraction--1-h-30-min), following the [PRD](./prd.md) (AC-08/09/22) and [backend design](./backend-design.md) (§§9–12). Use the [Section 1 audit](./day-04-section-01-plan.md) to prioritize gaps rather than rebuild the existing integration.

### Verification — 28 December 2026

Release `5b4e6da` passed AC-08/09/22 on the [deployed app](https://dhansense-ai.vercel.app), with additional injected failures in the [gateway suite](../backend/tests/gateway.test.js).

- **Live:** The typed and synthetic spoken Hinglish petrol/lunch example returned two expenses (20,000 and 15,000 paise). The voice run showed a transcript and both dates were 2026-12-28 IST. Editing petrol to ₹201, deselecting lunch and confirming added exactly one `ai_voice` row after reload. A separate typed batch and English/Hindi voice drafts were discarded without saving. Missing tea amount requested clarification.
- **Browser:** In disposable Edge sessions, selecting a WAV or declining consent made no request. The simulated microphone auto-stopped at 30 seconds, released its track, and produced a 938 KB WAV without transmission. Denied microphone access left upload usable. Mocked transcript correction cleared stale drafts, required renewed consent and retained voice provenance; backup contained the confirmed entry but not the synthetic transcript.
- **Gateway:** Reject malformed WAV lengths, oversized input, invalid label types and batches over ten. Missing fields withhold the whole batch. Input ranges such as “60-50 रुपये” request clarification rather than multiple drafts. See [Section 4](./day-04-section-04-plan.md) for measured results and limitations.

## 1. Verify browser input and consent — 20 min

- Trace recording, upload, and typing through [SensePanel.tsx](../frontend/src/features/SensePanel.tsx), [audio.ts](../frontend/src/sense/audio.ts), and [client.ts](../frontend/src/sense/client.ts). Request microphone permission only on a user action, stop at 30 seconds, release the microphone, and convert supported audio locally to 16 kHz mono 16-bit PCM WAV. Offer typed or manual entry if recording, decoding, or permission fails.
- Require explicit consent before sending audio or text. Selecting a file alone must not send it. Pass the response language (English or Hindi) without assuming it matches the spoken language. Do not upload the ledger, CSV, or backups.

## 2. Tighten transcription and extraction — 25 min

| Path | Required behavior |
| --- | --- |
| Text | Validate the strict JSON contract, including consent. Accept 1–2,000 characters after trimming within the 100 KB parser ceiling. Skip transcription. |
| Voice | Validate one multipart WAV and explicit consent. Enforce 1 MiB and 30 seconds server-side; inspect RIFF/WAVE, sample format, and sample count, not just the MIME type. Send valid audio to Saaras v4. Stop on an empty or invalid transcript; never call extraction for it. |
| Extraction | Send bounded, nonempty text to the configured Sarvam 105B adapter with the request's India business date. Maintain the documented limits: 64 KiB per provider response, 2,000 transcript characters, 1,024 chat tokens, and at most 10 drafts. Validate the structured result independently. Reject malformed, truncated, or oversized output without returning a partial batch. |

Reuse the existing [routes](../backend/src/app.js), [WAV validator](../backend/src/sense/wav.js), [intent service](../backend/src/sense/service.js), [schemas](../backend/src/sense/schemas.js), and [provider adapter](../backend/src/integrations/sarvam.js). Preserve other supported intent results. For each transaction draft, require a positive INR amount in paise, a valid nonfuture date, an allowed transaction type and direction, and a description or category. Resolve explicit relative dates using the captured India date; request clarification for missing or ambiguous fields instead of guessing. Keep consent, quota, and request bounds in place.

## 3. Refine draft review and confirmation — 25 min

- Show the voice transcript and one to ten validated drafts. Allow users to edit dates, amounts, types and labels, select which drafts to save, or discard the batch. Make clarification actionable through resubmission or manual entry. Show potential overlaps as warnings, not automatic merges or deletions.
- Reuse [local storage](../frontend/src/storage/db.ts) to revalidate and save only selected, explicitly confirmed drafts in one IndexedDB transaction. Keep the original voice or text provenance. Discarding, invalid selected drafts, or a failed commit must not partially change the ledger. Refresh calculated figures only after a successful commit.

## 4. Verify and hand off — 20 min

| Check | Expected result |
| --- | --- |
| AC-08 · Batch extraction | “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye” produces two expense drafts dated to the request's India business date: 20,000 paise for petrol and 15,000 paise for lunch. Voice shows the transcript; typed input makes no transcription call. |
| AC-09 · Clarification and review | A missing amount or ambiguous date requests clarification. Correct a draft, save only one selected row, and discard a separate batch. Verify only the confirmed row persists with the right source. |
| AC-22 · Safe failure | Denied consent and malformed WAV stop before provider processing; empty speech stops before extraction; malformed or truncated model output is rejected. None changes the ledger. Offer a retry or local alternative as appropriate. |

Run the [gateway tests](../backend/tests/gateway.test.js), frontend tests, lint, and build; add focused assertions only for uncovered behavior. Exercise synthetic text and voice flows in a disposable browser context and distinguish mocked results from live provider results. Mark any unverified live checks explicitly. Hand verified intent outputs to Section 3 and remaining language and recovery checks to Section 4. Deployment and financial explanation changes are out of scope.
