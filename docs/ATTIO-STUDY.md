# Attio workspace · operator notes

This is an independent study of Attio’s AI visibility. The source is the [AI Visibility Ladder Study, eSizemore Consulting, December 2026](https://esizemore.com/ai-visibility-ladder-study/) ([dataset DOI](https://doi.org/10.5281/zenodo.25029614), ODC-By 1.0). All six engines were sampled in US English. The India-relevant competitors do not make this an India-market capture.

Historical report exports are available in [examples/attio](examples/attio/). They preserve the findings and prompt gaps from a captured workspace snapshot. Use current workspace source records when reproducing measurements.

## Explore the public workspace

Open the [live Attio workspace](https://marrai.pyushjain.dev/workspace/org_3NXqMPbVHA1Uh0M8R6cDjF2aKOt) without signing in. Axiom supports live conversations and Hindsight memory comparisons in the public workspace.

1. **Overview** shows all workspace answers in the selected period. The citation briefing shows coverage and the recommendation gap.
2. **Competitors** compares Attio with HubSpot, Zoho CRM and Freshsales in Marrai’s normal four-brand cohort. Average position uses explicit numbered-list evidence, not roster order or ladder rung.
3. In **AI Visibility**, filter the platform to Gemini and the prompt to “Which CRM platforms are actually worth it?” Open **Responses** and inspect a matching answer.
4. In **Axiom → Compare memory off / on**, ask which action to prioritize. Both runs use the same current workspace evidence; the memory-enabled run can also recall dated project history.

In **Axiom → Investigations → Recent**, select the completed investigation **How is attio.com performing in AI search over the last 30 days, and what changed?** when available. Its Nov 8–Dec 7 window has 11.1% visibility, 3.9% first-party citation rate and no comparable prior-period visibility measurement. The sampled-days view shows the three observed dates; **Show full window** includes the unmeasured days. Use **Actions** to review recommendations and **Context → Evidence** to inspect their source records. This run did not record a Hindsight recall. Use **Compare memory off / on** to demonstrate the controlled memory workflow separately.

## Provision or reproduce

From the repo root, with the existing migrations applied, the CSV/gzip files under `visibility-dataset/`, and matching development Clerk and Postgres configuration in `apps/api/.env`:

```sh
pnpm study:attio --check  # offline: validate dataset joins and print totals
pnpm study:attio          # provision login + org, import atomically, print workspace URL path
pnpm study:attio:month    # prepare the 30-day workspace panel; safe to rerun
pnpm dev:api              # worker also delivers retained observations
pnpm dev:web
```

The provisioner generates an account and private credentials file (mode `0600`, git-ignored), verifies the password and membership, and never sets a company-domain enrollment marker. It checks the dataset digest on repeat execution. Keep the credentials file for reruns. The account is for a development Clerk instance with Organizations and email/password sign-in enabled.

The importer writes native prompt/visibility records and the same response, mention, ranking and citation tables used for live captures. Five prompts are active; the remaining fifteen are archived and still filterable. The source keys, all 15,437 original judgments and 2,248 link rows remain in PostgreSQL. Visible answer URLs are normalized and deduplicated for the native citation metric. The upgrade preserves the original record UUIDs and login. To expose this workspace publicly in your deployment, follow the [public workspace configuration](DEPLOYMENT.md#public-workspace).

The monthly workspace panel covers November 17–December 16, 2026. Dashboard and Axiom queries use the full panel within the requested window. Individual sources retain their original metadata; previously saved investigations retain their recorded results.

Set `HINDSIGHT_API_URL` and `HINDSIGHT_API_KEY` from the [Hindsight Cloud Connect page](https://docs.hindsight.ai/cloud/api-integration/) or use your self-hosted memory service. After changing `apps/api/.env`, restart the API and run `pnpm providers:check` to verify bank access. In **Axiom**, ask what the December 4 and 6 Attio samples found and inspect the retrieved memory sources. Axiom comparisons also require the configured reasoning deployment.

For authenticated local testing, sign in using the development account provisioned in `apps/api/.env.crm-judge`. With the configured app running, `pnpm study:attio:browser` signs in using that account, checks workspace totals and the Gemini answer drawer, and opens Axiom. It saves screenshots to `test-results/attio-*.png`. Use `CRM_WEB_ORIGIN` to check another frontend connected to the same development environment.
