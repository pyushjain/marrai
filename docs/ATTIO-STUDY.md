# Attio workspace · operator notes

This is an independent, authenticated study of Attio’s AI visibility. The source is the [AI Visibility Ladder Study, eSizemore Consulting, December 2026](https://esizemore.com/ai-visibility-ladder-study/) ([dataset DOI](https://doi.org/10.5281/zenodo.25029614), ODC-By 1.0). All six engines were sampled in US English. The India-relevant competitors do not make this an India-market capture.

## Sign in and present

With the frontend and API running, open `/sign-in`. Use the private email and password in `apps/api/.env.crm-judge` on the machine where provisioning ran. On a new device the Clerk **development** test-email verification code is `424242`. Logging in opens the regular **Attio** workspace. Use a separate browser profile if already signed into another workspace.

1. **Overview** shows the usual visibility, citation, share-of-voice and position metrics. The 30-day panel defaults to **Imported + simulated**. Select **Imported data** for the measured baseline: Attio appears in **40 of 359** completed answers and is linked in **14**. The database records **33** recommendations. The Google request that returned no AI Overview has a failed capture status and does not count as a completed answer. Dates are the original December 4, 6 and 7, 2026, not rolling replacements.
2. **Competitors** compares Attio with HubSpot, Zoho CRM and Freshsales in Marrai’s normal four-brand cohort. Average position uses explicit numbered-list evidence, not roster order or ladder rung.
3. In **Visibility**, select **Imported data**, filter the platform to Gemini and the prompt to “Which CRM platforms are actually worth it?” Open **Responses** and inspect one of the three captured answers.
4. In **Strategist → Compare memory off / on**, ask which experiment to prioritize. Each arm receives the same December 7 observation. Only the memory-enabled arm can recall December 4 and 6. The study did not measure an Attio website intervention. Subsequent recorded decisions and experiment outcomes use the existing learning workflow.

Open the saved investigation **Why do AI engines recommend Attio without citing its website?** It used the 359 measured answers, including 33 Attio recommendations. Of those recommendations, 22 had no first-party citation. Across the full sample, 14 answers had a first-party Attio citation. The investigation cites measured examples and recalled history for a proposed test.

## Provision or reproduce

From the repo root, with the existing migrations applied, the CSV/gzip files under `visibility-dataset/`, and matching development Clerk and Postgres configuration in `apps/api/.env`:

```sh
pnpm study:attio --check  # offline: validate dataset joins and print totals
pnpm study:attio          # provision login + org, import atomically, print workspace URL path
pnpm study:attio:month    # also add the fixed 30-day simulation; safe to rerun
pnpm dev:api              # worker also delivers retained observations
pnpm dev:web
```

The provisioner generates an account and private credentials file (mode `0600`, git-ignored), verifies the password and membership, and never sets a company-domain enrollment marker. It checks the dataset digest on repeat execution. Keep the credentials file for reruns. The account is for a development Clerk instance with Organizations and email/password sign-in enabled.

The importer writes native prompt/visibility records and the same response, mention, ranking and citation tables used for live captures. Five prompts are active; the remaining fifteen are archived and still filterable. The source keys, all 15,437 original judgments and 2,248 link rows remain in PostgreSQL. Visible answer URLs are normalized and deduplicated for the native citation metric. The upgrade preserves the original record UUIDs and login. `/demo` continues to use its own preview.

The optional simulation covers November 17–December 16, 2026. It samples brand combinations from measured answers for the same prompt and engine, generates fresh CRM response text and citations, and varies the daily questions and source mix. US and India are simulation segments; on the three real US collection dates the synthetic entries use India exclusively. References are examples, not observed engine activity. All 1,417 extra responses have a synthetic origin and use the existing tables and filters. Combined totals are for the dashboard rehearsal; the Strategist’s measured December 7 comparison is unchanged.

Set `HINDSIGHT_API_URL` and `HINDSIGHT_API_KEY` from the [Hindsight Cloud Connect page](https://docs.hindsight.ai/cloud/api-integration/) or use your self-hosted memory service. Run `pnpm providers:check` to verify bank access. After changing `apps/api/.env`, restart the API and use **Memory → Retry retention** for each failed date. Once both show **Ingestion confirmed**, ask what the December 4 and 6 Attio samples found using **Recall sources** and **Reflect on history**. Strategist comparisons also require the configured reasoning deployment.

**Browser verification:** with the configured app running and the capture dates inside the 30-day window, `pnpm study:attio:browser` signs in using the private judge account, checks the standard dashboards, filters to Gemini, opens a captured answer, and checks the Strategist screen. It saves screenshots to `test-results/attio-*.png`. Set `CRM_WEB_ORIGIN` to check another frontend connected to the same development environment.
