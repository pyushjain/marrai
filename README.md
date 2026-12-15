# Marrai

**Search intelligence that learns with every decision.**

SEO teams can usually see a drop in citations. It is harder to answer *“What did we already try, what happened, and which experiment is worth our next four hours?”* Marrai joins timestamped search evidence with a project-specific Hindsight memory bank. The strategist proposes a measurable change, a human approves it, and the observed outcome becomes retrievable evidence in a later session.

**HackwithHyderabad 4.0 · Marketing & Content · SEO & Citation Agent.** Start with the [judge walkthrough](docs/DEMO.md). The software builds and runs locally. Live Hindsight Cloud, Foundry, hosted Supabase and authenticated browser verification still require operator configuration; no live benchmark results are claimed.

## The product

| Workspace screen | What you can do |
|---|---|
| Overview | Confirm a business profile, review a draft from an audit, see measured trends and open source records from the timeline. |
| Visibility | Audit up to three pages, compare scans, import Search Console CSVs, track prompts, run web search and inspect provider-returned citations. |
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

Open `http://localhost:3000/onboarding`. Create or reuse an organization-backed project. `GET http://localhost:4000/ready` checks the migrated database; `/health` checks liveness. `pnpm providers:check` checks configured integrations (can consume provider quota). Missing services are labeled rather than simulated.

## Verification

```sh
pnpm lint
pnpm typecheck
pnpm test                     # offline; three database tests skipped unless enabled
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
