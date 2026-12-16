# Axiom progress

## Milestone 1 · Evidence and providers

- The configured Cloud key passed a live retain, recall and reflect round trip in the dedicated synthetic bank. Both existing Attio retention jobs completed after retry. Scoped recall returned both dated sources and reflect returned a live synthesis.
- Verified the configured Azure `gpt-5-nano` deployment with structured output and low reasoning effort. The live probe returned 344 input, 623 output and 384 reasoning tokens in about 4.9 seconds. Reasoning tokens are part of output usage.
- Production runs use scoped SQL visibility and citation counts, relevant audits and keyword imports, and grounded Hindsight recall. The SQL snapshot has a stable source record and excludes simulations outside demo projects. The evaluation still freezes one current evidence array for both arms and requires memory access in the enabled arm.
- The saved live Attio citation investigation analyzed 359 imported answers. Of 33 recommendations, 22 had no first-party citation. GPT-5 Nano received five current evidence items and ten recalled units and returned four verified references. The initial request exposed a citation-ID copying issue. The retry passed after the structured schema constrained references to the supplied sources.
- Reuse `investigate()` and `investigationEvidence()` in `apps/api/src/workflows/strategy.ts`, `investigationVisibility()` in the visibility repository, and the existing workspace components, Clerk guards, leased jobs, experiment lifecycle and SQL schema. No migration or dependency change is required.
- Lint, workspace typecheck, the production API and Next.js builds, and all 36 backend tests with disposable PostgreSQL passed.

## Milestone 2 · Navigation and analytics

- Sidebar and deep links now use Axiom, AI Visibility and Knowledge. The legacy URLs still resolve, and Integrations uses existing Bright Data, crawler and Search Console CSV paths. Technical provider diagnostics are accessible in Settings.
- Overview and AI Visibility separate mention share, explicit recommendations, first-party citations, coverage, observed citations and explicit ranks. Competitors highlights gaps by prompt and sources in competitor-only answers. Site Audit separates HTTP and indexability priorities from crawler limitations, with page comparisons and contextual links to Axiom.
- Read-only live data verified the measured Attio default and the 359-answer baseline, including 22 recommendations without a first-party citation. The combined cohort returned 1,776 completed answers when explicitly selected. No study data was replaced.
- Lint, typecheck, production builds, 36 backend tests and six Chromium tests passed. The signed-in Attio browser check also passed on the configured development origin.

## Milestone 3 · Axiom Command Center and orchestrator

- The Command Center creates, resumes, renames, saves and revisits project investigations from PostgreSQL. It groups active, approval-attention, saved and recent work; persists card order, collapsed and pinned state; and keeps sources, events, recalled memories and approvals in a collapsible details panel.
- The single orchestrator plans bounded work across 11 Zod-validated, project-scoped tools for visibility, competitors, citations, keywords, audits and business experience. Deterministic tools own metrics and evidence; the model returns structured summaries, findings, follow-ups and action plans from validated evidence. Axiom requests human approval before an external audit runs or proposed feedback is recorded.
- Usage, latency and model call counts are recorded per investigation. Customer-facing copy and endpoints avoid internal provider, prompt and memory implementation details. No new migration or credentials are needed.
- Verified with lint, workspace typecheck, production API and Next.js builds, and all 39 backend tests using disposable PostgreSQL. Five of six Chromium workspace tests pass; the marketing landing test is blocked in this environment because Clerk performs a browser handshake to its external development domain.

Opportunities, workflow canvas, the full Knowledge experience, live paired evaluation and submission artifacts remain for later milestones.

## Milestone 4 · Workspace design cohesion

The Experiments workspace and its Axiom tools have since been removed. Historical milestones below describe the interface at the time.

- Axiom, Experiments, Knowledge, Integrations and Activity now share the analytics card language: summary stat strips, card heads with counts, status pills, empty states, row lists and mint callouts from `cards.tsx`.
- Added workspace row/list and status-variant CSS so experiment lifecycle and memory-sync states read consistently with the analytics and audit tabs, including a responsive single-column fallback.
- Lint, workspace typecheck and the production Next.js build pass.
