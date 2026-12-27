# Day 4 · Section 6 — Deploy, test end to end and hand off

**Status:** Plan only · **Timebox:** 105 minutes. Expands [Day 4 §6](./day-04.md#6-deploy-test-end-to-end-and-hand-off--1-h-45-min), following the [PRD acceptance criteria](./prd.md#12-acceptance-criteria) (AC-01/08/09/21/22/25/26) and [backend design §15](./backend-design.md#15-deployment-strategy).

**Outcome:** A deployed frontend and gateway support one synthetic voice-to-confirmed-expense flow and one typed financial question. Local features still work when AI is disabled. This is the first deployed pass, not the final Day 5 release.

## 1. Establish a deployable baseline — 20 min

- Select the revision to deploy. Use committed lockfiles and the same tested Node major locally and on both hosts (target: Node 24, subject to clean checks). Record the revision and any configuration differences.
- From the repository root, run the checks below. Review any build warnings and resolve failures that would block the deployed workflow. Carry forward the language, privacy and UI findings from [Section 4](./day-04-section-04-plan.md) and [Section 5](./day-04-section-05-plan.md).

```powershell
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## 2. Deploy both services with AI disabled — 30 min

| Component | Configuration |
| --- | --- |
| Render Express gateway | Root: `backend`. Build: `npm ci`. Start: `npm start`. Bind to `0.0.0.0` on the platform-provided `PORT`; configure `/health` as the health check. Set `NODE_ENV=production`, `AI_ENABLED=false`, and `CLIENT_URL` to the exact production frontend origin. No server database or persistent disk is needed. |
| Vercel Vite client | Root: `frontend`. Install: `npm ci`. Build: `npm run build`. Output: `dist`. Set `VITE_API_BASE_URL` to the public HTTPS gateway origin before building. Never put provider credentials in a Vite variable. |

- Reserve a stable frontend origin so deploys retain access to its IndexedDB. Verify HTTPS, `/health`, and API access from that origin. Do not broaden production CORS to accommodate arbitrary preview URLs. Apply the frontend content security policy described in backend design §12.2 and verify the production page still loads and reaches the gateway.
- In a disposable browser profile, verify first-run setup without login, local persistence on the same origin, and usable manual entry, CSV and financial tools while AI is disabled. Inspect network requests: ordinary local actions must not upload financial records. Verify personal/demo isolation through existing storage tests if the deployed UI has no demo switch.

## 3. Enable AI and verify the deployed workflow — 35 min

Before enabling it, confirm provider access and accepted audio format, the consent and retention disclosure, request and concurrency limits, the shared usage budget, and server-only handling of `SARVAM_API_KEY`. Use isolated test settings or existing gateway tests for limit-exhaustion cases; do not consume the production budget just to demonstrate a limit.

| Check | Expected deployed result |
| --- | --- |
| Consent declined | No provider call and no ledger write. Verify the browser does not submit and the gateway also enforces consent. |
| Voice expense | Use a synthetic batch such as “Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye.” Inspect the transcript, dates and amounts. Review and confirm a selected expense; discard the rest. Reload on the same origin and verify only the selected expense persisted. |
| Typed question | Ask a purchase or runway question with known inputs. The explanation must match the local dashboard, preserve any applicable warning, and leave the ledger unchanged. No extra provider request to narrate the result. |
| Failure and recovery | Verify actionable guidance for a blocked or failed request and that local tools remain usable. Separate live observations from injected cases. Inspect the built client, network traffic and logs without printing secrets or payloads. |

If provider behavior or spend is abnormal, disable AI first and leave local features available. Roll back the gateway if needed. For frontend rollback, check IndexedDB compatibility or ship a forward fix; never clear user data to recover a release. If a live check is blocked, record the reason rather than treating a local pass as deployed proof.

## 4. Record evidence and hand off to Day 5 — 20 min

- Record the frontend and gateway URLs, tested revision, runtime and build settings, commands and outcomes, and which checks used live providers or test doubles. Include language results with sample sizes, limitations, and any failed or unverified items with reproduction steps. Do not claim language coverage that was not tested.
- **Exit criteria:** Both HTTPS services are reachable; the local workflow works with AI disabled; and a deployed voice expense and typed question pass with explicit consent, verified figures and no unconfirmed writes. Mark only the checks actually verified.
- **Day 5 handoff:** Carry forward release verification, final demo rehearsal, README and video preparation, and the open issues list. Reserve at least four hours for fixes as required by the PRD.
