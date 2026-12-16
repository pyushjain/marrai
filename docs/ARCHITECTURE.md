# Marrai architecture

The root Next app owns identity UX and presentation. The browser sends a short-lived Clerk token to Fastify. Clerk membership, not a client claim, gates project access. The API bootstraps a unique project from the existing organization's server-side metadata. Supabase PostgreSQL owns profiles, evidence, workflow records and a transactional memory outbox. Database access is backend-only.

One backend runs bounded workflows. Observations are timestamped records. A recommendation stores the exact evidence and retrieved units used in that independent session. Human approval precedes an experiment; completing it writes an outcome and memory event together. A worker delivers events to deterministic project banks using stable document IDs. Hindsight is the only retrieval/learning store. A benchmark freezes current evidence before two fresh model calls, enabling retrieval in one arm only.

In production, `investigate()` combines a project-scoped visibility snapshot with a bounded selection of completed audits and keyword imports. The SQL snapshot uses the latest 30-day window within a single cohort, preferring live captures and falling back to imported answers. Demo projects use synthetic observations. Platform metrics preserve citation and recommendation coverage, and sample citation gaps link to the original response. The snapshot is addressable by its source record and reused while its facts are unchanged. Production runs can continue with current evidence and an explicit unavailable-knowledge step during a Hindsight outage. The evaluation loads a separate frozen snapshot and requires recall to succeed in the memory-enabled arm.

Demo projects use a dedicated namespace and explicit synthetic provenance. Missing keys are capability failures, never an instruction to switch to fixtures.

## Organization enrollment

`GET /v1/onboarding` checks the signed-in user’s verified primary email. A recognized shared or disposable provider gets a private workspace. Other domains match exactly, including subdomains. The API checks a server-written Clerk `companyDomain` marker against the tracked domain before offering a team. An old project or a website entered by a personal account cannot claim access to a company.

`POST /v1/onboarding` checks membership and the email again. PostgreSQL advisory locks serialize setup per user and work domain. The API stores the name and job function in private Clerk user metadata. The first team member creates the organization. Later members confirm the match and receive the standard member role. The chosen job function never determines permissions. Everyone with a verified email at that domain can join, so shared providers missing from the bundled domain list must be excluded before use. The app selects the earliest Marrai membership across all Clerk pages for both dashboard and API access.

Clerk writes are external to PostgreSQL. The organization’s private metadata carries the original profile and prompt so opening the workspace can retry a failed database bootstrap. Only the first insert initializes those values. Profile, memory job and prompt are committed together. No search runs automatically.

## Runtime boundaries

```text
Clerk organization + session ──► Next workspace ──Bearer JWT──► Fastify
                                                             │
                   Clerk verifyToken + membership ◄───────────┤
                                                             ├─ scoped Pg Store → private Supabase schema
                                                             ├─ leased jobs → crawl / import / search
                                                             └─ strategist → Hindsight recall + AI SDK
                                                                              │
                human outcome → experiment + outbox → Hindsight retain ◄───────┘
```

`projects` holds a canonical profile and unique Clerk org ID. `records` is a typed-by-kind evidence ledger: immutable observation snapshots, experiments, feedback, strategy runs and benchmarks share an addressable UUID and common provenance. Mutable lifecycle state belongs to experiments/jobs; decisions and outcomes have separate timeline entries. `jobs` references `(project_id,source_id)` with a composite foreign key; it doubles as the memory outbox. This consolidation avoids two dozen mostly empty tables and permits atomic outcome delivery. An owner connection bypasses RLS, so every request-scoped repository method binds its authorized project ID. Provider adapters never receive SQL access or caller-supplied bank IDs.

Scout = `providers/crawl.ts` and `rankings.ts`; Signal = `providers/brightdata.ts`; Rival/Analyst = `workflows/signals.ts`, `scans.ts`, `learning.ts`; Strategist = `workflows/strategy.ts`. These are bounded functions, not independently deployed agents. All fetched text is treated as data. Human feedback/approval is explicit; no tool modifies external websites.

## API conventions

Paths use `/v1/projects/<Clerk org ID>` as the workspace locator. The backend resolves an internal UUID after membership verification. `POST /v1/projects` idempotently opens the organization rather than creating another Clerk org. `GET .../workspace` batches bounded dashboard reads; `GET .../records/<UUID>` resolves a source within that tenant. Other route groups are `scans`, `keywords/import`, `prompts`, `visibility/run`, `citations`, `competitors`, `experiments`, `strategist/runs`, `memory/{recall,reflect}`, `benchmark` and `timeline?offset=N`. `PATCH` to the project confirms the business profile; `POST .../profile/suggest` only returns an unconfirmed draft. Use `Authorization: Bearer <session JWT>`, JSON bodies and an optional UUID `Idempotency-Key` for workflow submissions.

Queued workflows return their source record; poll its route or the snapshot until `completed` or `failed`. Recent views have bounded windows; the latest 30 timeline items appear in the shell and older timeline pages are accessible via the API. Errors have `{error:{code,message}}`; unavailable credentials yield actionable `503` responses or a failed queued job. Public liveness/readiness never return secrets. CORS, request caps and per-workspace job budgets protect this small deployment.
