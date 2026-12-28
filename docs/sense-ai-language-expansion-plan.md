# Sense AI — Nine-language implementation plan

**Status:** All 11 response options implemented locally. Voice accuracy is not verified for all nine additions. Scope is the Sense AI panel and its voice, text, review, and financial-answer flows—not translation of the entire dashboard. Preserve the [PRD](./prd.md) trust boundary and the [backend design](./backend-design.md) for consent, local calculations, and explicit confirmation.

## Reverification — 28 December 2026

**Automated:** 136/136 frontend, 12/12 backend, lint and production build passed. Vite still warns about the main chunk size. **F-01** passed for all 11: ₹500.01 purchase shortfall, exact ₹0 remaining, ₹2,500 available, −₹500 projected cash, 4 January shortage, reserve warnings, missing inputs and error fallback.

**Live text (T-01/02/03):** All nine additions returned the two sample expenses (₹200 petrol and ₹150 lunch, dated 28 December), a ₹2,500 purchase check and an amount clarification without drafts. Marathi, Gujarati, Punjabi and Odia also requested description/category on T-03.

**UI-02 (mocked gateway, isolated Edge at 360 px):** 11/11 passed consent gating, edited batch and merchant preservation across response changes, one selected save, purchase warning, audio upload, provider failure, manual speech selection, transcript correction with fresh consent, discard and layout checks. No extra ledger writes.

**Live voice:** One synthetic lunch sentence per language, spoken number words, target one ₹50 lunch expense today. V-02 used regenerated eSpeak NG (140 wpm); V-03 used Bulbul v3 (shubh, 16 kHz) **only to generate test recordings**, not in the app. Each pair used the same audio with and without an explicit spoken language. V-03 auto ran through Express; V-03 explicit ran through the 360 px browser, Express, Saaras v4 and 105B, with no ledger writes.

| Language | V-02 auto before guard | V-02 explicit | V-03 auto / explicit |
| --- | --- | --- | --- |
| Marathi | Fail: two drafts | Partial: transport, not lunch | Pass / Pass |
| Tamil | Fail: unsupported | Fail: unsupported | Pass / Pass |
| Bengali | Pass (romanized) | Pass | Pass / Pass |
| Telugu | Pass | Pass | Pass / Pass |
| Gujarati | Partial: wrong script/language | Partial: distorted meal | Pass / Pass |
| Kannada | Fail: ₹100 | Partial: distorted meal | Pass / Pass |
| Malayalam | Fail: ₹100 | Fail: unsupported | Pass / Pass |
| Punjabi | Fail: unsupported | Partial: entertainment | Pass / Pass |
| Odia | Fail: unsupported | Partial: distorted meal | Pass / Pass |

On live replay, the Marathi “60-50 रुपये” transcript now requests an amount instead of producing drafts. This is a safety fix, not a correct transcription. Spoken language defaults to auto and is independent of the response picker. **Edit transcript as text** copies the transcript for correction without sending it. Reanalysis requires consent.

V-03 passed on the same nine clear recordings in both modes, so the improvement cannot be attributed to the selector alone. Human speech, fluent copy review and the larger paid evaluation remain unverified. Do not extrapolate the synthetic scores to real speakers.

## Earlier verification record — 28 December 2026

Based on revision `dfbda5f` plus a gateway clarification fix: a zero amount placeholder withholds the whole batch and asks for an amount instead of offering partial drafts. No automatic writes.

- **UI-01 (all 11 passed):** In a fresh Edge session at 360 px, used intercepted responses to check the selector, consent, sample prompts, edited two-row batches, language changes preserving merchant and edits without extra calls, single-row save, purchase warning, voice upload, transcript preservation and discard. Localized screens stayed within the viewport. These checks do not establish translation quality.
- **T-01 / T-02:** The [previous live text run](../README.md) reported 9/9 correct two-item batches and 9/9 purchase queries. **T-03:** In the new live run all nine missing-amount prompts requested an amount, although Marathi also requested a topic and Gujarati and Punjabi also requested a description/category.
- **V-01:** One locally synthesized eSpeak NG clip per addition, sent through Express to live Saaras and 105B with auto-detection. Target: one ₹50 lunch expense dated 28 December. The result below is specific to those synthetic clips, not an estimate of human speech accuracy.

| Language | T-03 amount requested | V-01 speech and draft | UI-01 review |
| --- | --- | --- | --- |
| Marathi | Yes | Fail: extra draft | Pass |
| Tamil | Yes | Fail: unsupported | Pass |
| Bengali | Yes | Pass | Pass |
| Telugu | Yes | Pass | Pass |
| Gujarati | Yes | Partial: correct amount/date, wrong transcript language | Pass |
| Kannada | Yes | Fail: unsupported | Pass |
| Malayalam | Yes | Fail: unsupported | Pass |
| Punjabi | Yes | Fail: unsupported | Pass |
| Odia | Yes | Fail: wrong amount | Pass |

Do not claim nine verified voice languages. Retest with native speakers before scaling the voice batch. Fluent-speaker copy review and the 180-request evaluation are not complete. [Public deployment](./day-04-section-06-plan.md) subsequently passed the English/Hindi and Hinglish smoke checks.

## 1. Language scope and rollout

| Wave | Language | Picker label | App code | Provider locale |
| --- | --- | --- | --- | --- |
| 1 | Marathi | मराठी | mr | mr-IN |
| 1 | Tamil | தமிழ் | ta | ta-IN |
| 2 | Bengali | বাংলা | bn | bn-IN |
| 2 | Telugu | తెలుగు | te | te-IN |
| 2 | Gujarati | ગુજરાતી | gu | gu-IN |
| 3 | Kannada | ಕನ್ನಡ | kn | kn-IN |
| 3 | Malayalam | മലയാളം | ml | ml-IN |
| 3 | Punjabi | ਪੰਜਾਬੀ | pa | pa-IN |
| 3 | Odia | ଓଡ଼ିଆ | od | od-IN |

These languages overlap across [Saaras v4 and Sarvam 105B](https://docs.sarvam.ai/api/getting-started/models). Keep the existing `en` and `hi` app codes. Treat Hinglish as mixed-language input, not a separate response locale. Waves are review checkpoints; all nine are in scope.

## 2. Extend the existing API contract

1. Add the app codes to the response-language type in [client.ts](../frontend/src/sense/client.ts) and both request schemas in [schemas.js](../backend/src/sense/schemas.js). Define one locale catalog in the frontend; reuse one enum across both server schemas and test parity rather than introducing a new package. Unknown codes stay invalid.
2. In the [Sense service](../backend/src/sense/service.js) and [Sarvam adapter](../backend/src/integrations/sarvam.js), map validated codes to fixed language names where prompt context needs them. Keep the JSON schema, field keys, intent identifiers, allowed transaction types, India business date and INR paise representation unchanged. Never translate structured keys or invent missing values.
3. Keep **response language** separate from **spoken language**. Preserve Saaras auto-detection for mixed or unknown speech. Don't force its input language from the response picker. Keep transcripts and merchant names as received; the user can correct drafts before saving.
4. Typed input uses 105B directly; voice uses Saaras then 105B. No additional translation or narration request is needed. Don't change consent, quota, audio bounds, or the rule against sending the ledger or calculated balances.

## 3. Localize the complete Sense workflow

- Replace the English/Hindi button pair in [SensePanel.tsx](../frontend/src/features/SensePanel.tsx) with a keyboard-operable **Response language** select using native language names. Mark localized regions with the matching `lang` attribute. Keep existing text and voice controls; switching languages should not transmit data, change stored records, or discard unsaved drafts.
- Use typed message dictionaries with the same keys and placeholder arguments across locales. Translate guidance and examples, consent and recording status, transcript heading, draft field labels, selection and save/discard actions, validation/clarification, and recovery. Map known gateway error codes to local copy; provide a localized generic fallback. Never translate the transcript, raw merchant names, or ledger content automatically.
- In [explanations.ts](../frontend/src/sense/explanations.ts), render trusted local results with locale templates. Coordinate with the [Day 4 explanation work](./day-04-section-03-plan.md): use SpendGuard, MoneyRunway, and the shared planning base instead of copying formulas per language. Keep date formatting tied to the India calendar and currency tied to INR; preserve paise precision and show missing inputs as missing, not zero. Translate shortage, reserve and plan warnings without suppressing any of them.
- Check font fallback in each native script, long labels at mobile widths, keyboard selection and accessible errors. Have a fluent speaker review financial wording and examples where available; record which locales had that review.

## 4. Verify every locale before claiming support

| Layer | Checks |
| --- | --- |
| Automated contract | Both routes accept all 11 codes and reject unknown ones; retain existing consent, text-without-transcription, and voice-processing regressions. Assert every locale has required message keys and matches the intended picker/server codes. |
| Localized outputs | Run fixed purchase, runway and available-funds fixtures in each locale. Verify identical amounts and shortage dates across locales; check missing values, exact zero, warnings and localized fallback. Retain English/Hindi regressions. |
| Live acceptance | For each new locale, run a spoken expense, a typed expense (including a two-item batch), and a purchase or runway question. Include an ambiguous or missing amount and verify clarification. Check transcript accuracy, amounts, dates, review edits, discard, and a selected-draft save. Confirm no write before approval and no write from a question. |
| Browser | Test text and voice controls, narrow layout, native-script rendering, and denied consent/provider failure. Keep synthetic recordings and fixtures separate from personal data. Label mocked results separately from live checks. |

Start with one short voice clip and one typed input per locale before spending on a larger batch. Expand to **10 voice clips of up to 30 seconds and 10 text tests per locale** if the initial checks pass. That's up to 45 minutes of transcription and 180 model requests across the nine locales. Against [published pricing](https://docs.sarvam.ai/api/getting-started/pricing), the earlier budget estimate is about **₹28 before tax** at 2,000 input and 500 output tokens per model request; verify actual metering and promotional credit terms before scaling. Keep credit available for deployment and retests.

**Exit criteria:** For every new locale, record **pass / fail / not verified** for voice, text, localized financial output, and review safety, with fixture IDs and actual results. A visible picker option or a successful transcript alone is not end-to-end support. Report only verified languages for the hackathon (up to **+18** for the nine additions if accepted). No deployment or application change is part of this planning document.
