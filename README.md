# Marrai

**Search intelligence that learns with every decision.**

SEO teams can usually see a drop in citations. It is harder to answer *“What did we already try, what happened, and which experiment is worth our next four hours?”* Marrai joins timestamped search evidence with a project-specific Hindsight memory bank. The strategist proposes a measurable change, a human approves it, and the observed outcome becomes retrievable evidence in a later session.

**HackwithHyderabad 4.0 · Marketing & Content · SEO & Citation Agent.** Start with the [judge walkthrough](docs/DEMO.md). The software builds and runs locally. Live Hindsight Cloud, Foundry, hosted Supabase and authenticated browser verification still require operator configuration; no live benchmark results are claimed.

## The product

With the frontend running, open [the read-only workspace preview](http://localhost:3000/demo) without signing in. Its fictional responses, memories and scripted comparison illustrate the interface. It never calls a model or accesses a project. Use the signed-in workspace for the live demonstration.

| Workspace screen | What you can do |
|---|---|
| Overview | Review AI visibility, first-party citation rate, share of voice and recommendation rate. Select a chart date to prepare a Strategist question. |
| Visibility | Track prompts, run web search, filter answers by prompt, inspect citations and import Search Console CSVs. |
| Site audit | Crawl up to 20 reachable HTML pages, check discovery files, and inspect the crawl map, findings, and previous snapshots. |
| Activity | Open the source record for a recent observation or decision. |
| Settings | Review a draft from an audit or confirm a business profile. |
| Competitors | Compare observed mentions, cited responses, citation gaps and public page audits for up to three competitors. |
| Experiments | Propose from a recommendation, approve, start, evaluate, classify results and record confounders. |
| Memory | Inspect source IDs and sync status, retry failed retention, recall actual units and reflect on history. |
| Strategist | Start a fresh evidence-backed session, give feedback, or compare two independently generated recommendations using one current-evidence snapshot. |

## Run locally

Use Node 24 LTS (or newer), pnpm 12.28.0 and PostgreSQL 15+. The API can start without provider credentials. To use protected routes, enable **Organizations** in a Clerk application. To complete the live loop, configure Hindsight Cloud and either Foundry or Groq.

```sh
pnpm install --frozen-lockfile
# On a fresh checkout only; keep any existing local credentials.
cp -n .env.example .env.local
cp -n apps/api/.env.example apps/api/.env
```

1. In `.env.local` set the Clerk publishable and secret keys; leave `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` for local use.
2. In `apps/api/.env` set the **same** Clerk secret, `CLERK_ISSUER` (exact Clerk Frontend API origin in the token's `iss`), allowed `FRONTEND_ORIGINS`, and the Supabase Postgres **session pooler** `DATABASE_URL`. No browser Supabase key or PostgREST service-role key is needed.
3. In that file set `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY` and an environment-specific `HINDSIGHT_BANK_PREFIX`. Set the reasoning provider and its **deployment name**, not a guessed public model ID. See [provider settings](docs/PROVIDERS.md).
4. Apply the migration **once to a new development database**. The following uses the URL from the API env file without printing it:

```sh
node --env-file=apps/api/.env -e "require('node:child_process').execFileSync('psql',[process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-f','supabase/migrations/202612150001_workspaces.sql'],{stdio:'inherit'})"
pnpm dev:api       # terminal 1: Fastify + persistent worker
pnpm dev:web       # terminal 2: Next.js (pnpm dev is also supported)
```

Open [onboarding](http://localhost:3000/onboarding) to enter your name and role. People with a verified work email can join their exact domain’s Marrai organization. The first member creates it, picks a goal and can add up to three competitors and an editable first prompt. The goal enters the memory queue and the prompt waits for a manual search. Recognized personal email providers get separate workspaces. You can [preview setup](http://localhost:3000/demo/onboarding) without creating an account.

Each user opens one workspace. For accounts with multiple previous memberships, the earliest Marrai membership is used. No existing memberships are removed. Legacy organizations without a verified company association remain membership-only.

`GET http://localhost:4000/ready` checks the migrated database; `/health` checks liveness. `pnpm providers:check` checks configured integrations (can consume provider quota). Missing services are labeled rather than simulated.

### Backend logs

`pnpm dev:api` prints readable terminal logs. Production defaults to structured JSON for the container log collector. Override the format with `LOG_FORMAT=pretty` or `LOG_FORMAT=json` in the API environment. Use `LOG_LEVEL=debug` for successful health checks and provider timings, or `LOG_LEVEL=warn` to focus on failures. The default is `info`.

- For a failed API request, copy the `x-request-id` response header and search for that value under `requestId`. The request entry shows the route, HTTP status, and error code. Any provider entries with the same ID show which operation failed and the upstream status when available.
- For a failed background workflow, search by the workspace record ID under `sourceId`. Use the matching `jobId` to follow attempts, retry delays, and the final outcome.
- For a failing readiness probe, look for `errorCode=database_unavailable` and read the PostgreSQL diagnostic. For example, `42P01` points to a missing table and can indicate that the app migration is absent from the connected database.

## Verification

```sh
pnpm lint
pnpm typecheck
pnpm test                     # offline; database tests skipped unless enabled
pnpm build                    # independent API + production frontend
pnpm exec playwright install chromium
pnpm test:browser             # production web build required
```

For the full suite, migrate a **disposable local test database** and run `MARRAI_TEST_DB=1 DATABASE_URL=<local-test-uri> pnpm test`. The tests claim worker jobs: never point them at a shared database. CI provisions isolated PostgreSQL. The [evaluation report](docs/EVALUATION.md) distinguishes local evidence from live-service evidence.

## Layout and operations

`src/` is the existing Next.js app; `apps/api/` is the independently deployable backend; `packages/contracts/` contains shared Zod schemas/types; `supabase/migrations/` owns the SQL schema. Source-of-truth records and delivery jobs live in PostgreSQL. Experiential retrieval lives in Hindsight. The model cannot run SQL, access credentials or edit websites.

- [Architecture and trust boundaries](docs/ARCHITECTURE.md) · [implementation ledger](docs/IMPLEMENTATION.md)
- [Hindsight retain → recall → reflect](docs/HINDSIGHT.md) · [provider matrix and measurement definitions](docs/PROVIDERS.md)
- [Vercel + container deployment](docs/DEPLOYMENT.md) · [demo and human submission checklist](docs/DEMO.md)

**Limits:** small, sampled observations rather than exhaustive search coverage; no live SERP rank provider, scheduled monitoring, automated edits or consumer ChatGPT/Copilot measurements. Hosted scraping and reasoning are implemented but unverified against paid services in this environment. Demo observations/outcomes are explicitly synthetic. A model can disagree with history; a source match does not prove causation or semantic correctness.
