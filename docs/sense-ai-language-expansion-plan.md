# Sense AI — Nine-language implementation plan

**Status:** Plan only. Expand Sense AI from English and Hindi to **11 response options**, including **10 Indian languages**. Scope is the Sense AI panel and its voice, text, review, and financial-answer flows—not translation of the entire dashboard. Preserve the [PRD](./prd.md) trust boundary and the [backend design](./backend-design.md) for consent, local calculations, and explicit confirmation.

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
