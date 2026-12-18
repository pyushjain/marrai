# Local development and operations

The production [public Attio workspace](https://marrai.pyushjain.dev/workspace/org_3NXqMPbVHA1Uh0M8R6cDjF2aKOt) is available without signing in. The following instructions configure a separate local environment.

Use Node 24 LTS (or newer), pnpm 12.28.0 and PostgreSQL 15+. The API can start without provider credentials. To use protected routes, enable **Organizations** in a Clerk application. To complete the live loop, configure Hindsight Cloud and Groq.

```sh
pnpm install --frozen-lockfile
# On a fresh checkout only; keep any existing local credentials.
cp -n .env.example .env.local
cp -n apps/api/.env.example apps/api/.env
```

1. In `.env.local` set the Clerk publishable and secret keys; leave `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` for local use.
2. In `apps/api/.env` set the **same** Clerk secret, `CLERK_ISSUER` (exact Clerk Frontend API origin in the token's `iss`), allowed `FRONTEND_ORIGINS`, and the Supabase Postgres **session pooler** `DATABASE_URL`. No browser Supabase key or PostgREST service-role key is needed.
3. In that file set `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY` and an environment-specific `HINDSIGHT_BANK_PREFIX`. Set `GROQ_API_KEY` and `GROQ_MODEL` (for example `openai/gpt-oss-120b` or `qwen/qwen3-32b`). See [provider settings](PROVIDERS.md).
4. Apply each unapplied migration in order. For a **new development database**, run all three migrations below. For an existing database, apply only the migrations it is missing (the visibility backfill follows the visibility migration). The commands use the URL from the API env file without printing it:

```sh
node --env-file=apps/api/.env -e "require('node:child_process').execFileSync('psql',[process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-f','supabase/migrations/202612150001_workspaces.sql'],{stdio:'inherit'})"
node --env-file=apps/api/.env -e "require('node:child_process').execFileSync('psql',[process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-f','supabase/migrations/202612160001_visibility.sql'],{stdio:'inherit'})"
node --env-file=apps/api/.env -e "require('node:child_process').execFileSync('psql',[process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-f','supabase/migrations/202612170001_conversations.sql'],{stdio:'inherit'})"
pnpm db:backfill-visibility
pnpm dev:api       # terminal 1: Fastify + persistent worker
pnpm dev:web       # terminal 2: Next.js (pnpm dev is also supported)
```

Open [onboarding](http://localhost:3000/onboarding) to enter your name and role. People with a verified work email can join their exact domain’s Marrai organization. The first member creates it, picks a goal and can add up to three competitors and an editable first prompt. The goal enters the memory queue and the prompt waits for a manual search. Recognized personal email providers get separate workspaces. You can [preview setup](http://localhost:3000/demo/onboarding) without creating an account.

Each user opens one workspace. For accounts with multiple previous memberships, the earliest Marrai membership is used. No existing memberships are removed. Legacy organizations without a verified company association remain membership-only.

For frontend-only development without credentials, `/demo` provides a fictional UI preview when no public workspace ID is configured. To run a public workspace with live backend data, use the [public workspace configuration](DEPLOYMENT.md#public-workspace).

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

For the full suite, migrate a **disposable local test database** and run `MARRAI_TEST_DB=1 DATABASE_URL=<local-test-uri> pnpm test`. The tests claim worker jobs: never point them at a shared database. CI provisions isolated PostgreSQL. The [evaluation report](EVALUATION.md) distinguishes local evidence from live-service evidence.

### Live visibility

Set `BRIGHTDATA_API_TOKEN` on the API server to enable on-demand captures. `BRIGHTDATA_MONTHLY_CAPTURE_LIMIT` defaults to 4,500 submissions per UTC month across the Marrai deployment and accepts values from 0 through 5,000. The cap tracks Marrai reservations. Usage elsewhere on the same Bright Data token is billed by Bright Data separately from this counter. Each click requests one answer from the selected platform.

Overview and Visibility use normalized response, mention, ranking, and citation tables across the full selected 7/30/90-day window, with a matching previous-period comparison. There is no 300-answer cap on these dashboards. See [schemas, metric definitions, and migration](VISIBILITY.md). Live captures run on demand. Deployment Specific Bright Data access and paid reasoning services depend on provider configuration.
