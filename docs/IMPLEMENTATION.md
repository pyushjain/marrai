# Implementation ledger

Base: `2e0a19d`, clean `main`. Next 16.5.1 App Router, React 19, root pnpm app, no backend, migrations, tests or product data beyond Clerk private metadata. The workspace already verifies organization membership; onboarding normalizes domains and reuses organizations. Preserve both. Read root agent instructions and installed Next server/client guide.

Baseline: lint and production build passed. Typecheck raced with `next build` replacing generated `.next/types`; rerunning alone passed. Run those sequentially. Only Clerk configuration was detected; live database, Hindsight and model verification require operator credentials. No external deployment authorized.

Order: API/contracts → tenant persistence → memory and reasoning → experiment/strategist loop → audits → search intelligence → six screens → paired evaluation/demo → release checks. Each milestone records what can actually be verified. The live submission gate is a new session citing an outcome retrieved from Hindsight Cloud.

1. Added independently runnable Fastify package, shared Zod contracts, configuration, health check, restrictive CORS, bounded requests and root-context API Dockerfile.
2. Added signed Clerk session verification and current membership lookups, idempotent metadata bootstrap, private-schema Supabase migration, scoped SQL repository, transactional jobs and readiness probe. Using PostgreSQL session pooling rather than exposing the Supabase REST API.
3. Checked official Hindsight SDK 1.3.2 types/source and Azure AI SDK docs. Implemented synchronous retain with stable document ID and confirmed response, grounded recall with source IDs, reflection, configurable Azure/Groq structured generation, capability status and CLI probes. Live calls require credentials.
