# Visibility data model

Overview, AI Visibility, Competitors and Axiom use every workspace answer in the selected period. The window ends on the latest recorded UTC day. **Live sync** controls automatic workspace refresh; turning it off keeps the same data and filters. Recommendation rate uses explicit judgments, first-party citation rate uses answers with citation data, and all observed citations count distinct cited URLs per answer across domains.

## Entities

| Table                  | Responsibility                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tracked_brands`       | Tenant-owned brand identity, domain, aliases, primary/competitor role, active state                                                              |
| `tracked_prompts`      | Prompt text, lifecycle, tags, creation/update timestamps                                                                                         |
| `visibility_responses` | One capture: prompt, provider, platform, model, requested/reported country, provenance, capture time, status, answer text, citation availability |
| `brand_mentions`       | One brand per response, occurrence count and extraction method                                                                                   |
| `brand_rankings`       | Explicit numbered-list position and the exact supporting line; no inferred prose rank                                                            |
| `citation_sources`     | Canonical URL, host, source category, unique within a tenant                                                                                     |
| `response_citations`   | Response/source relationship, original URL, source order, citation vs other visible link                                                         |
| `search_rankings`      | Imported Search Console query/date/click/impression/position facts, distinct from AI answer ranks                                                |

Composite tenant foreign keys prevent cross-project relationships. Time/cohort/brand/domain indexes support analytics queries. RLS is enabled on all tables in the private `marrai` schema. API routes authorize Clerk organization membership before opening the project. The trusted API DB connection must retain schema-owner privileges; there are no browser/Data API policies.

Generic records remain the original evidence and compatibility envelope for existing workflows. They are not the new dashboard's metric source. Worker jobs track execution, leases, retries, and billing reservations. New visibility jobs store `{responseId}` as their result, not a second answer document.

## Writes and migration

`Store.add` / `Store.update` write evidence and structured facts in one transaction. The worker publishes response facts in the same fenced transaction as its completed job state. Invalid evidence rolls back the entire write. Canonical URLs and response/brand/source keys deduplicate repeat processing. Missing citation data is distinct from a captured answer with zero citations. Pending and failed responses have no mention/ranking/citation facts.

For an existing database, apply `supabase/migrations/202612160001_visibility.sql` once, then run:

```sh
pnpm db:backfill-visibility
```

This uses `DATABASE_URL` from the environment or `apps/api/.env`, paginates every project's original evidence, and upserts facts transactionally. Each source row is locked and reread, so a concurrent worker cannot be overwritten with an older response. Re-running it is safe. It neither drops original records nor calls paid providers. A malformed legacy record stops the backfill with an error instead of silently manufacturing metrics; already committed records are safe to rerun.

Deploy the API and web after migration/backfill. `/ready` verifies that the new tables exist. `pnpm test` with `MARRAI_TEST_DB=1` must use an isolated, fully migrated database.

## Read contract

`GET /v1/projects/:org/visibility/analytics`

Filters: `days=7|30|90`, `platform`, `country` (`US`, `IN`, or `default`, etc.), `promptId`, and `origin=live|imported|synthetic`. Date boundaries are UTC. The API reads both complete time windows from normalized facts, without a latest-N cap or full answer bodies. The returned summary, daily series, brands, sources, prompt performance, platform breakdown, and 25 most recent responses share the same filters. Evidence drill-down uses the existing tenant-authorized record endpoint.

The default query scope is `all`. The public preview uses the same aggregation code and does not read a customer project or provider credentials.

## Metrics

- **Visibility:** completed answers containing a brand / completed answers. Repeated occurrences do not inflate visibility.
- **Share of voice:** a brand's occurrences / all tracked brands' occurrences.
- **Citation rate:** answers citing the primary domain or its subdomains / completed answers where citation data was observable.
- **Source usage:** answers citing a URL/domain / citation-eligible answers. A domain with several URLs counts once per answer. Source-type mix counts unique URL/answer pairs.
- **Average position:** mean of explicit numbered-list positions. Ambiguous/missing rankings remain null. Only rankings supported by multiple distinct tracked-brand list entries are extracted.
- **Change:** current metric minus the previous equal-length window with identical filters. Percentage metrics use percentage-point differences. Missing baseline stays null.

Samples are weighted per answer. Platform/prompt composition can change, so comparisons describe observed samples, not causal lift. Missing days are null chart gaps. Failed captures are shown separately and do not count as zero-visibility answers. Sentiment is not displayed because the current capture pipeline does not produce a supported sentiment measurement.

The workspace snapshot includes normalized analytics and the 50 most recent visibility records. It no longer computes `reports` or `promptReports` on each refresh. The project’s `/overview`, `/citations` and `/competitors` API endpoints still return the legacy reports.
