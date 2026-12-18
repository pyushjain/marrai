# Deploy Marrai

The repository root remains the Next.js/Vercel project. The API is a separate, always-on Node process. Neither needs live AI credentials at build time. No cloud deployment or production migration was performed during implementation.

## 1 · Database

1. Create/select an authorized Supabase development project. From **Connect**, copy its Postgres session-pooler URI. URL-encode the password and configure TLS (`sslmode=verify-full` and the appropriate CA as required by your host). Set `DATABASE_URL` only on the API and trusted migration machine.
2. From the repository root run the following for each **unapplied** migration, in filename order. Do not rerun the initial schema creation on an existing schema.

   ```sh
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612150001_workspaces.sql
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612160001_visibility.sql
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612170001_conversations.sql
   pnpm db:backfill-visibility
   ```

3. The migration creates a private `marrai` schema with RLS enabled and no browser policies. Do not expose it in Supabase Data API settings or grant it to `anon`/`authenticated`. The API uses an owner connection which bypasses RLS, with parameterized tenant conditions on every workspace query. The worker alone claims jobs across projects and resolves the project from the database-owned job row. No Supabase HTTP service role key is required.

For disposable local setup with Docker instead of hosted Supabase:

```sh
docker run --name marrai-dev-db -d -p 127.0.0.1:5434:5432 \
  -e POSTGRES_DB=marrai_dev -e POSTGRES_PASSWORD=local_development_only postgres:17
export DATABASE_URL=postgres://postgres:local_development_only@localhost:5434/marrai_dev
# After pg_isready reports ready:
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612150001_workspaces.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612160001_visibility.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612170001_conversations.sql
```

## 2 · Clerk and providers

For an existing database, apply only the new visibility migration, then run `pnpm db:backfill-visibility` before deploying the new API/web. See [the visibility data model](VISIBILITY.md). The backfill is rerunnable and does not make provider calls. Apply migrations before starting the API; `/ready` checks the analytics tables as well as the job queue.

Enable Clerk Organizations. Use keys from the same instance on web/API. Configure sign-in/up URLs and the production origin in Clerk. Set `CLERK_ISSUER` to the exact issuer, `FRONTEND_ORIGINS` to comma-separated explicit HTTPS origins, and `CLERK_AUDIENCE` only if you configure a matching audience in the default session token. The browser sends this session token directly as `Authorization: Bearer …`. The API checks it and verifies current organization membership against Clerk. Allow sign-in before organization enrollment, enable email verification and keep the standard `org:member` role available. The API creates a Clerk organization or joins the matching team during onboarding. Deploy the API and web changes together.

Copy settings from `apps/api/.env.example` into your container host's secret/environment settings. For Hindsight Cloud use the service-provided base URL and key. Use a **different bank prefix for each environment**. For Groq, set `GROQ_API_KEY` and `GROQ_MODEL`. Set `DEMO_MODE=false` for customer instances.

## 3 · Container API

Build from the **repository root**, not `apps/api`. The multi-stage image contains the compiled API, runtime dependencies and compiled shared contracts; it runs as a non-root user.

```sh
docker build -f apps/api/Dockerfile -t marrai-api:local .
docker run --rm --env-file apps/api/.env -p 127.0.0.1:4000:4000 marrai-api:local
curl -fsS http://localhost:4000/health
curl -fsS http://localhost:4000/ready
```

Use a database address reachable **from inside** the container; its `localhost` is not the host machine. On Linux for local testing, `--network host` in place of `-p ...` permits a loopback development database.

For a container host (e.g. Render): create a Docker web service for the implementation branch, root directory `.`, Dockerfile `./apps/api/Dockerfile`, Docker build context `.`, port from `PORT` (default 4000), health check `/ready`. Set the environment above, choose one **always-on** instance, enable HTTPS and give it the frontend's explicit origin. A VPS can run the same image behind a TLS reverse proxy. Long-running work is acknowledged via a durable queued record; the UI polls for results. One worker runs alongside the HTTP server. No separate cron or Redis process is required.

Worker claims use `FOR UPDATE SKIP LOCKED`, a six-minute lease and fenced final writes. Transient capacity errors back off and retry at most three attempts. Interrupted jobs are recoverable after lease expiry. On shutdown the API stops accepting requests, finishes the active job and closes its pool. Allow sufficient termination grace time. Duplicate outbound inference is possible after a crash; stable memory document IDs and fenced writes protect stored state. `/health` only means the process is alive; `/ready` additionally requires the migration and a reachable database. Neither proves AI availability.

## 4 · Vercel frontend

1. Import this repository/branch into Vercel; framework preset **Next.js**, root directory `.`, Node **24.x**. Enable the project package manager version (`pnpm@12.28.0`; Corepack if necessary).
2. Set install command `pnpm install --frozen-lockfile`. Set build command `pnpm exec next build` for the frontend; the install lifecycle builds shared contracts. Keep Next.js output defaults. `pnpm build` is also supported for a full monorepo check.
3. Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `NEXT_PUBLIC_API_BASE_URL=https://<your-api-host>`. For public workspace deployments, also configure the public variables below. Set the API URL **before** building; Next.js inlines public variables. Redeploy if it changes.
4. Add the final Vercel origin to both Clerk and API `FRONTEND_ORIGINS`. Configure preview environments separately; do not use wildcard origins. Open `/onboarding`, sign in, complete organization setup, confirm context and check the memory ledger. Run the [demo](DEMO.md) on a dedicated development organization.

## Public workspace

Marrai can expose a designated seeded organization at `/workspace/<organizationId>` without requiring a sign-in. Set `PUBLIC_WORKSPACE_ORG_ID` on the API and the matching `NEXT_PUBLIC_PUBLIC_WORKSPACE_ORG_ID` on the frontend before building. `NEXT_PUBLIC_PUBLIC_WORKSPACE_DOMAIN` and `NEXT_PUBLIC_PUBLIC_WORKSPACE_NAME` set the workspace identity, and `DEMO_MODE` stays `false`.

The public workspace supports live Axiom conversations and Hindsight memory comparisons. `PUBLIC_WORKSPACE_ALLOW_EXPENSIVE_WRITES` controls visitor access to protected operations such as settings edits, new scans and live visibility captures, and defaults to `false`.

## Release gates

- `pnpm lint`, `pnpm typecheck`, database-backed `pnpm test`, `pnpm build`, `pnpm test:browser`.
- Check unauthorized access, `/ready`, and `pnpm providers:check` with the intended configuration. The latter can use quota.
- Run `pnpm hindsight:verify` and `pnpm benchmark` in the dedicated demonstration environment, then validate one fresh signed-in session manually. Do not infer a successful paid integration from a passing build.
