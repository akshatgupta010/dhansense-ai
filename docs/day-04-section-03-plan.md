# Day 4 · Section 3 — Connect intents to verified financial explanations

**Status:** Plan only · **Timebox:** 90 minutes. Expands [Day 4 §3](./day-04.md#3-connect-intents-to-verified-financial-explanations--1-h-30-min), following [PRD BR-09](./prd.md#br-09--ai-trust-boundary), AC-21/22, and the [backend explanation contract](./backend-design.md#92-explanation-contract). Use the verified Day 3 calculations and the intent outputs from [Section 2](./day-04-section-02-plan.md).

**Outcome:** Sense interprets the request once; the browser calculates and explains the result from the current local snapshot and India business date. No model-generated financial figures, second provider call, or writes from a financial question.

## 1. Verify intent routing — 15 min

| Validated result | Browser action |
| --- | --- |
| Add transactions | Open the existing editable draft review. Only explicit confirmation can save selected drafts. |
| Evaluate purchase | Pass the validated positive amount in paise to [checkPurchase](../frontend/src/domain/spendGuard.ts). Do not record the purchase. |
| Explain runway | Use [calculateMoneyRunway](../frontend/src/domain/moneyRunway.ts). Accept only cash projection or daily allowance as optional focus. |
| Explain available funds | Use [calculatePlanningBase](../frontend/src/domain/planning.ts). Accept only remaining headroom or allocation breakdown as optional focus. Do not require a discretionary estimate for this topic. |
| Needs clarification or unsupported | Explain what input is needed or offer a supported example or local tool. Do not guess a value, calculate from an invalid intent, or write a record. |

Reuse [client response validation](../frontend/src/sense/client.ts) and confirm topic/focus pairing at the response boundary. An omitted focus uses the topic's default presentation. An invalid pairing or malformed response takes the safe error path. Keep the existing API shape and the Section 2 draft flow.

## 2. Replace parallel arithmetic with local result rendering — 35 min

- Update [explanations.ts](../frontend/src/sense/explanations.ts) to remove its duplicate runway arithmetic and format the canonical calculator outputs. In [SensePanel.tsx](../frontend/src/features/SensePanel.tsx), use the current snapshot and India business date so local updates change the answer without another gateway request.
- For purchases, show recorded cash after purchase separately from unallocated funds and plan shortfall. For runway, show the horizon, allowance, projected cash, reserve-adjusted cash and the first negative closing date when applicable. For available funds, show unallocated funds and, when requested, how bills, essentials and reserve affect that amount.
- Use deterministic English and Hindi templates and existing currency/date formatting. Focus may change which detail comes first, never which applicable warnings appear. Distinguish plan deficit, reserve shortfall and actual projected cash shortage; do not label zero headroom as spare money or zero closing cash as negative. Describe forecasts as scenarios based on local records, not live balances.
- For incomplete results, show known cash separately and name the missing inputs or outdated payday; link to the existing profile editor. For unavailable results, show the limitation without substituting zero or reusing old figures. If AI is declined or fails, direct users to the corresponding local tool. Never send balances, forecasts, or other ledger data back to the provider.

## 3. Verify parity and hand off — 40 min

| Check | Expected result |
| --- | --- |
| AC-21 · Purchase | With the Day 3 SpendGuard inputs, a ₹3,000 purchase leaves ₹7,000 cash but exceeds the plan by ₹500. A ₹1,500 purchase leaves ₹8,500 cash and ₹1,000 unallocated. Sense and the dashboard agree. |
| AC-21 · Runway | The positive fixture shows ₹400/day allowance, ₹2,500 projected cash and ₹1,500 after reserve. The negative fixture shows a ₹1,000 projected shortage, first negative close on day 8; daily allowance focus still shows the shortage and its date. |
| Missing inputs and zero | A missing discretionary estimate withholds runway but does not block available funds. A stale payday prompts a correction. Explicit zero is accepted; zero unallocated funds means exact coverage. |
| Trust boundary and fallback | Invalid topic/focus, clarification, or provider failure produces actionable feedback without a record change. For a valid question, the browser explains verified results with no second provider call or outbound financial data. |

Run focused [Sense tests](../frontend/tests/sense.test.ts), the Day 3 calculation regressions, frontend tests, lint and build. Use a disposable browser session with synthetic records to compare English/Hindi answers with the dashboard and verify that a local profile or ledger change refreshes the answer without another AI request. Record whether responses were injected or live; full language scoring and live-provider validation belong to Section 4. Sign off only when the figures and warnings match the canonical results and verified questions leave the ledger unchanged.
