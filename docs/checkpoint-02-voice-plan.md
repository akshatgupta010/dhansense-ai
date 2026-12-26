# Checkpoint 2: Saaras voice integration plan

**Status:** Draft. The repo documents a standalone Saaras connectivity test; the checkpoint needs a real transcript shown inside DhanSense. This plan follows the [PRD](./prd.md) and [backend design](./backend-design.md) without changing the [Day 2 checklist](./day-02.md).

## 1. Deadline scope: WAV to transcript

**User flow:** Open the ledger → choose a short WAV → read that the selected audio will be sent to Sarvam → click **Send to Sarvam and transcribe** → review the returned transcript. Choosing or cancelling a file sends nothing. The preview does not create a transaction or upload existing financial records.

| Time | Work and exit condition |
| --- | --- |
| 0–5 min | Check how the [submission form](https://tally.so/r/q5Pq27) accepts video. Start Express and Vite. Set the exact frontend origin (currently `http://127.0.0.1:5205`), enable AI locally, and confirm the key is configured only on the server. Prepare a short synthetic WAV in the accepted format. |
| 5–20 min | Implement the gateway and ledger preview below. A real Saaras transcript must appear in the app. |
| 20–30 min | Run the smoke checks. If blocked, diagnose the request or file format; don't add microphone capture or substitute a mock transcript. Fix only what blocks the demo. |
| 30–45 min | Capture and check a 15-second recording, then submit and save confirmation. Reserve the final minutes for upload. |

### Gateway in [server.js](../backend/src/server.js)

1. Add a local checkpoint route, `POST /api/v1/sense/transcribe`, without changing `GET /health`. Keep transcription separate from the planned full `/api/v1/sense/voice` intent contract. Keep the checkpoint route off the public deployment.
2. Follow the gateway design: check AI enablement and exact origin and bound request rate and concurrency before parsing. Accept multipart with a single `audio` file and `consent=true`. Use bounded in-memory parsing. Send nothing unless consent and file validation pass. Validate the RIFF/WAVE structure and PCM payload: 16 kHz, mono, 16-bit, up to 30 seconds and 1 MiB. Check duration from actual sample data.
3. Reserve one provider call from the shared daily budget. Use the documented Saaras transcription endpoint, model and mode (§11); verify them against the official Sarvam API reference during implementation. Auto-detect the spoken language. Apply an upstream timeout, trim the transcript and reject an empty result. Return only the transcript on success; return a safe, actionable error otherwise. Use `Cache-Control: no-store`; never persist or log the audio, transcript, or API key.

### Ledger preview in [LedgerView.tsx](../frontend/src/features/LedgerView.tsx)

- Add a small voice preview with a labeled WAV picker, sharing disclosure, explicit send button, pending state and transcript or recoverable error. Disable repeat submissions while a request is pending. Clear stale results when the file changes.
- Keep the gateway URL configurable. Never put the Sarvam key in frontend config. Leave manual entry and all existing local workflows independent of the gateway.

### Verification and submission

- **Live smoke test:** Use “I spent 250 rupees on groceries.” Verify the browser shows the returned transcript, no ledger entry is created, and the voice request contains only the selected file and consent—not a profile, balance, or ledger history.
- **Failure checks:** Cancel or withhold consent; reject an invalid WAV; exercise disabled AI or a gateway failure. No provider call for missing consent or invalid input, no ledger writes on any path, and manual entry still works. Run frontend tests, lint, and build.
- **15-second clip:** Start with the clip already selected. Show the DhanSense page, click **Send to Sarvam and transcribe**, then hold on the actual transcript. Use a recording, not a screenshot. Avoid showing credentials or personal records.
- **Submission copy (only after the live smoke test passes):** “Manually logging expenses is easy to put off. DhanSense is a local-first finance app that helps users track spending and plan until payday. It uses Sarvam Saaras to turn a spoken expense into a transcript the user can review.” **Connection:** “React sends an explicitly approved WAV to Express. Express calls Saaras with a server-side key and returns the transcript for preview; nothing is saved to the ledger.”

## 2. After the checkpoint: complete the voice workflow

Resume Day 2 Section 6 after the submission. Carry the validated Saaras adapter into the planned AI work; don't turn the temporary checkpoint route into a second permanent API.

1. **Capture and normalize.** Add live microphone recording with permission requested only on click, a visible stop control, and a 30-second cap. Stop and release the mic on cancel. Convert supported capture formats to the documented WAV format locally. Keep typed and manual fallbacks for permission, decoding, or device failure.
2. **Transcribe and extract.** Implement `POST /api/v1/sense/voice` using the documented multipart contract and response language. Reserve both provider calls before transcription. Pass only the transcript to the intent/extraction step, validate the structured response, and ask for clarification instead of inventing missing values. For purchase and runway queries, use validated intent to run existing calculations locally; never let the model supply the financial result.
3. **Review and confirm locally.** For expense input, show one or more editable drafts, flag possible overlaps without auto-merging, and reuse ledger validation. Save only explicitly confirmed drafts together, with `ai_voice` provenance; recalculate the recorded balance only after the write succeeds. Discarding drafts leaves the ledger unchanged.
4. **Validate and retire the demo route.** Test a Hindi/Hinglish batch with two expenses (AC-08), missing amounts and discard (AC-09), consent/provider failure and fallback (AC-22), and supported purchase/runway requests (AC-21). Verify end-to-end capture, review, confirmation and reload with synthetic data. Claim language support only after testing. Remove the temporary transcription-only route once the full flow replaces it.
