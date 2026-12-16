# Judge walkthrough · RelayNest

**Opening line:** “A citation decline is easy to spot. Should we spend another four hours rewriting titles? Watch how Marrai uses the team’s earlier observations to answer that question.”

For a quick UI rehearsal, open [the read-only Axiom preview](http://localhost:3000/demo?tab=axiom). It uses fictional workspace observations, decisions and outcomes and makes no provider calls or sign-in requests. Use the authenticated seven-week project below for the live demonstration.

## Prepare once

1. Use a development Supabase database, Clerk instance, Hindsight Cloud bank prefix and reasoning deployment. Start the API/worker and frontend as in the [README](../README.md). Check `pnpm providers:check`. The demo needs working Hindsight and a reasoning model; it does not need a web-search deployment or Firecrawl.
2. Sign in at `/onboarding` with a fresh verified personal email account. Name the organization RelayNest and enter the reserved website `relaynest.example`. It starts empty for seeding. Take its `org_…` ID from the workspace URL. Do not confirm any profile or create records yet.
3. In `apps/api/.env` set `DEMO_MODE=true`, `DEMO_ORG_ID=<that org ID>` and a dedicated `HINDSIGHT_BANK_PREFIX` (e.g. `marrai-judging`). Restart `pnpm dev:api`.

   ```sh
   pnpm demo:seed          # PostgreSQL only; repeatable
   pnpm demo:seed-memory   # explicitly queue the seven historical experiences
   ```

   Seeding requires the configured organization and reserved fictional domain. Only an empty matching project can be initialized as a demo. Its namespace is separate from all customer banks. Reload the workspace. **Synthetic demo** must be visible. Expect seven weekly panels, 35 responses, five prompts, three competitors, three content observations, a rejection, prior/current budget constraints, and a competitor event. No real company performance is represented.
4. In **Knowledge**, confirm that the seeded observations appear under **Saved observations and decisions**. `pnpm hindsight:verify` exercises retain, recall and reflect with the actual provider and requires a real retrieved source ID.

## First 60 seconds

| Time | Show | What matters |
|---|---|---|
| 0–10s | Overview → select the last date on the seven-week Synthetic panel → **Investigate** | Visibility declined in this fixed fictional prompt panel. This is an observation, not an explanation. |
| 10–30s | Axiom → review the question with the two sample counts → **Compare memory off / on** | Identical current observations and model. The enabled arm retrieves past experience. Pre-run one real pair before judging if model latency is high. |
| 30–45s | Open a source from Retrieved memories and check the supporting IDs | Find the metadata result, promising comparison content or four-hour constraint. Compare against the source records in Knowledge. |
| 45–60s | Show the proposed change, uncertainty and success criteria | The recommendation is actionable and testable; the site is never changed automatically. |

## Close the learning loop

1. In **Axiom**, ask “Which comparison-page update fits our current budget?” Inspect the recommendation and its sources.
2. Give feedback on the recommendation with a concrete reason, such as “Prioritize the existing comparison page; we have four writer hours this week.”
3. In **Knowledge**, check the ingestion status and use **Find past evidence** to look for that feedback. In a fresh Axiom investigation, ask how the team's feedback should affect the next action and inspect the cited source.
4. `pnpm benchmark` runs all ten pairs and stores the answers and measurements. See [evaluation methodology](EVALUATION.md).

## Submission checklist · human verification required

- [ ] Publish reviewed Git branch and verify clean public repository.
- [ ] Verify deployed frontend/API, live authorized workspace, Hindsight round trip and fresh-session demonstration.
- [ ] Record demo video with real receipts/source IDs and visible synthetic labels.
- [ ] Explain retain/recall/reflect and paired evaluation in the submission.
- [ ] Verify Band AI Desktop participation requirements and evidence.
- [ ] Each team member: article, social post, and video per official rules.
- [ ] Obtain the separate official content guide and review format, deadlines and submission links.

No Band AI participation, content publication, remote deployment or hackathon submission is asserted by this repository.
