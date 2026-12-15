# Provider capabilities

The browser talks only to Marrai and Clerk. Provider configuration belongs in `apps/api/.env` or the container's secret store. `/v1/providers/status` reports the last observed outcome in the running API process, without credentials. A configured key is **not** evidence a deployment works. `pnpm providers:check` runs independent probes in a separate process; its results are printed to that terminal. States include not configured, configured/unverified, operational, authentication failed, rate/quota limited, unsupported and temporarily unavailable. An operational probe applies only to the capability exercised.

| Capability | Configuration | Evidence in this implementation |
|---|---|---|
| Clerk | Frontend keys, API `CLERK_SECRET_KEY`, exact `CLERK_ISSUER`, `FRONTEND_ORIGINS`; optional `CLERK_AUDIENCE` when the default session actually contains that audience | Official `verifyToken`, signed-token expiry/signature/issuer/azp/audience tests, membership denial and signed-out browser tested. Live signed-in session not exercised. |
| Supabase Postgres | `DATABASE_URL` session pooler or direct URI; same schema-owning backend role that ran migration | Migration, transactions, scoped queries, outbox, seed and readiness tested on local PostgreSQL. Hosted project not verified. |
| Hindsight Cloud | `HINDSIGHT_API_URL` (dashboard-provided base), `HINDSIGHT_API_KEY`, `HINDSIGHT_BANK_PREFIX` | Official client v1.3.2; wire-contract test. CLI version probe only establishes API reachability. `hindsight:verify` is the live learning gate; not run. |
| Microsoft Foundry reasoning | `AI_PROVIDER=azure`, `AZURE_OPENAI_API_KEY`, `AZURE_RESOURCE_NAME` **or** complete `AZURE_OPENAI_BASE_URL`, `AZURE_PRIMARY_DEPLOYMENT` | AI SDK structured output, deadlines, retries, token usage. Prefer an actual GPT-5.4 Mini deployment. `AZURE_COMPLEX_DEPLOYMENT` reserved; no automatic escalation. Live generation unverified. |
| Groq reasoning | `AI_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_MODEL` supporting structured output | Explicit alternate, never silently selected on Azure failure. Live unverified. |
| Azure search visibility | Azure credentials and distinct `AZURE_SEARCH_DEPLOYMENT` supporting Responses API `web_search` | Forces hosted web search; SDK URL sources only. Separate CLI probe. Live tool availability unverified. |
| Firecrawl | `FIRECRAWL_API_KEY` | Documented v2 scrape, bounded `rawHtml`, target status from metadata. Hosted adapter unverified. Provider handles remote redirects; API validates input and reported final URL. |
| Bounded HTTP | No key; used when Firecrawl is not configured | Live HTTPS audit of `example.com` completed. Redirect checks, address classification and deterministic findings tested. Not a JS browser. |
| Google Search Console CSV | No key | Imported quoted query and dated exports; weighted CTR, ambiguous-position refusal, scoped REST import tested. |
| SerpApi/DataForSEO, SearchApi.io, Trigger.dev | Optional; no adapter configured | Not implemented. No placeholder rankings, extra visibility feeds or schedules. |

### Measurement rules

- Search Console: UTF-8 CSV, up to 400 KB / 2,000 rows; `Query`/`Top queries` and/or `Date`, `Clicks`, `Impressions`, `Position`/`Average Position`, optional CTR. One aggregation level per export. Ratios use summed clicks / summed impressions. Average position is impression-weighted only for a single query across dates, pure date rows, or one row; mixed-query aggregate is withheld. Distinct imports are snapshots. Do not add overlapping export windows. The keyword-change view compares explicitly dated rows of the same query.
- AI reports: up to 200 latest executions, grouped by **provider, deployment and origin**. Mention rate = successful responses with a tracked brand mention / successful eligible responses. Counts use literal brand/domain aliases in the body, excluding raw URLs. Recommendation rate uses responses with an explicit machine-readable recommendation line; missing line = unknown. Mention/share metrics are lexical estimates, not sentiment analysis. Share denominator is the total occurrences of all tracked businesses.
- Citations count unique normalized URLs per response; originals are retained. Fragments and common tracking parameters are stripped. Gains/losses compare successive successful executions of the same tracked prompt in the same group. A competitor URL cited without a first-party URL is an observable gap; a third-party source in the same response does not by itself prove an endorsement.
- All comparisons are descriptive. Neither model responses nor synthetic fixtures represent the consumer ChatGPT or Copilot product. Provider pricing varies; usage is recorded where returned. No assumed dollar cost is reported.

References: [Hindsight SDK](https://hindsight.vectorize.io/sdks/nodejs), [Azure AI SDK](https://ai-sdk.dev/providers/ai-sdk-providers/azure), [Firecrawl scrape](https://docs.firecrawl.dev/features/scrape).
