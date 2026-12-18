<div align="center">
  <img src="public/brand/logo-primary-light.svg" alt="Marrai" width="260" />
  <h1>Marrai</h1>
  <p><strong>Be understood. Get cited.</strong></p>
  <p>AI visibility intelligence with a persistent memory of what works for your brand.</p>
  <p>
    <a href="https://marrai.pyushjain.dev/workspace/org_3NXqMPbVHA1Uh0M8R6cDjF2aKOt"><strong>Open live workspace</strong></a> &nbsp;·&nbsp;
    <a href="https://marrai.pyushjain.dev">Website</a> &nbsp;·&nbsp;
    <a href="media/Marrai-Demo-Final.mp4">Watch demo (2:19)</a> &nbsp;·&nbsp;
    <a href="#built-with-hindsight">Hindsight integration</a> &nbsp;·&nbsp;
    <a href="#run-locally">Run locally</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Hindsight-Persistent%20Memory-087F5B?style=flat-square" alt="Hindsight persistent memory" />
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&amp;logo=nextdotjs" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Groq-Reasoning-F55036?style=flat-square" alt="Groq reasoning" />
    <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL" />
  </p>
  <p><strong>Explore the public Attio workspace with live Axiom and Hindsight memory. No sign-in required.</strong></p>
</div>

[![Marrai Attio workspace showing AI visibility and competitor analytics](media/overview.png)](https://marrai.pyushjain.dev/workspace/org_3NXqMPbVHA1Uh0M8R6cDjF2aKOt)

<p align="center"><a href="media/Marrai-Demo-Final.mp4"><strong>▶ Watch the full Marrai demo</strong></a> · MP4, 2 min 19 sec</p>

## Why Marrai exists

AI-generated search answers are increasingly important to brand discovery. Marketing teams need to understand where their brand is mentioned, which pages earn citations, where competitors appear, and which changes are worth their limited time.

Marrai combines AI visibility measurement, technical site audits, and **Axiom**, an evidence-grounded strategist that remembers business goals, earlier decisions, feedback, and observed outcomes across sessions. Every investigation can build on the team's accumulated experience.

## Built with Hindsight

[Hindsight](https://docs.hindsight.ai/) powers Axiom's persistent experiential memory through the official TypeScript SDK. Axiom can retrieve relevant project history, account for resource constraints, and use earlier outcomes when proposing the next action.

### The learning loop

```mermaid
flowchart LR
    A[Visibility & site evidence] --> B[(PostgreSQL)]
    B --> C[Axiom investigation]
    H[(Hindsight memory bank)] -->|Recall| C
    C --> D[Evidence-backed action plan]
    D --> E[Team feedback & observed outcomes]
    E -->|Source record + retryable job| B
    B -->|Retain| H
    H -->|Reflect| F[Historical hypothesis]
```

| Hindsight capability | How Marrai uses it |
| --- | --- |
| **Retain** | Store timestamped observations, team constraints, decisions, and feedback with stable source IDs and confirmed ingestion receipts. |
| **Recall** | Retrieve relevant experiences and observations for an investigation, validate their source records against the authorized workspace, and expose the retrieved memories in Axiom. |
| **Reflect** | Synthesize accumulated history into a hypothesis through the Hindsight reflection endpoint. |
| **Memory banks** | Provision a deterministic bank per project, with isolation for demo workspaces and separate environment prefixes. |
| **Directives and mental models** | Provision guidance for past outcomes, current resources, and evidence quality, plus models for active strategy and successful or failed tactics when supported by the service. |

The memory write path uses retryable jobs and stable document IDs. PostgreSQL holds timestamped source records and delivery receipts. Hindsight supplies persistent retrieval, while the reasoning model generates recommendations from authorized evidence.

<table>
  <tr>
    <td><a href="apps/api/src/providers/memory.ts"><strong>Memory provider</strong></a><br/>SDK integration, banks, retain, recall, reflect</td>
    <td><a href="apps/api/src/workflows/learning.ts"><strong>Learning workflow</strong></a><br/>Feedback, source records, recoverable retention</td>
  </tr>
  <tr>
    <td><a href="apps/api/src/workflows/conversation.ts"><strong>Axiom reasoning</strong></a><br/>Memory-aware answers and evidence tools</td>
    <td><a href="src/components/workspace/axiom/memory-bank-panel.tsx"><strong>Memory Studio</strong></a><br/>Inspect memories and their source references</td>
  </tr>
</table>

[Read the Hindsight implementation guide →](docs/HINDSIGHT.md)

## See the difference memory makes

> What should we prioritize next within our current team and budget constraints?

![Axiom compares the same question with memory disabled and enabled, displaying 62 recalled memories](media/memory-comparison.png)

In this captured Attio investigation, Axiom's comparison displays **62 recalled memories** and a changed recommendation.

| Memory OFF | Memory ON · Hindsight |
| --- | --- |
| Focuses on resolving crawl and indexability issues, followed by heading corrections. | Also prioritizes a citation-rich landing page based on a prominent CRM query and earlier findings. |
| Proposes technical SEO changes. | Incorporates previously recorded staffing constraints and a measurable first-party citation coverage target. |

The Memory Studio exposes the recalled material, recommendation differences, and underlying evidence. This screenshot illustrates a specific recommendation change. The ten-task paired benchmark is implemented, with aggregate live results still pending. See the [evaluation protocol](docs/EVALUATION.md) for metrics and reproducibility.

## Explore the workspace

The [live public Attio workspace](https://marrai.pyushjain.dev/workspace/org_3NXqMPbVHA1Uh0M8R6cDjF2aKOt) includes imported visibility data, site audit findings, and interactive Axiom conversations with Hindsight. Open **Axiom**, try the question above, and select **Compare OFF / ON** to inspect the memory-enabled answer alongside its comparison. See the [product walkthrough](docs/DEMO.md).

### Axiom — an AI search strategist

Investigate visibility drops, citation gaps, competitor performance, and technical findings using a conversational workspace. Axiom returns findings, source references, prioritized actions, and follow-up questions. Save useful team feedback and recall it in a future session.

![Axiom recommendation with Hindsight recall trace and prioritized next actions](media/axiom-answer.png)

### Visibility intelligence and site audit

| AI visibility & competitor analytics | Technical site audit |
| --- | --- |
| [![Overview showing visibility trends and competitor performance](media/overview.png)](media/overview.png) | [![Site audit showing crawl graph and discovery files](media/site-audit.png)](media/site-audit.png) |
| Track brand mentions, recommendations, first-party citations, and explicit rankings across answers and prompts. Capture fresh answers with Bright Data. | Inspect crawl findings, indexability, page metadata, robots.txt, sitemaps, and llms.txt. Send evidence directly into Axiom. |

The included Attio study brings a published AI visibility dataset into the native workspace for an independent CRM comparison. It includes prompt, answer, brand judgment and citation data with source attribution. See the [study setup](docs/ATTIO-STUDY.md) and [dataset documentation](visibility-dataset/README.md).

<details>
<summary>View the Marrai landing page</summary>

![Marrai landing page with AI discovery visualization](media/landing-page.png)

</details>

## Architecture

```mermaid
flowchart TD
    Web[Next.js workspace] --> API[Fastify API]
    Clerk[Clerk identity & organizations] --> API
    API --> DB[(Supabase PostgreSQL)]
    API --> Axiom[Axiom orchestration]
    API --> Jobs[Persistent worker]
    Axiom --> Groq[Groq via AI SDK]
    Axiom --> Hindsight[(Hindsight Cloud)]
    Axiom --> DB
    Jobs --> Hindsight
    Jobs --> BrightData[Bright Data AI answers]
    Jobs --> Crawl[Site crawler / Firecrawl]
    Jobs --> DB
```

- **Frontend** — Next.js App Router, React, TypeScript, Tailwind CSS, Recharts.
- **Backend** — Fastify, Zod contracts and persistent background jobs.
- **Memory and reasoning** — Hindsight TypeScript SDK, Groq and Vercel AI SDK.
- **Evidence and identity** — Supabase PostgreSQL, Clerk Organizations, Bright Data, site crawling and Search Console CSV import.

Workspace authorization is enforced server-side, with public access granted to the explicitly configured Attio showcase. Retrieved historical sources are scoped to the active project, recommendations retain evidence provenance, and site changes require human execution.

[Architecture and API boundaries](docs/ARCHITECTURE.md) · [Provider configuration](docs/PROVIDERS.md)

## Run locally

Requires **Node.js 24+** and **pnpm 12.28.0**.

```bash
pnpm install --frozen-lockfile
```

### Full application with Hindsight

1. Copy `.env.example` to `.env.local` and `apps/api/.env.example` to `apps/api/.env` on a fresh checkout.
2. Configure Clerk Organizations, a PostgreSQL 15+ database (Supabase session pooler), Groq, and a Hindsight Cloud key with memory bank access.
3. Apply the SQL migrations and start the API and frontend by following the [local development guide](docs/LOCAL-DEVELOPMENT.md).
4. Open `/onboarding` to create a workspace, or reproduce the [Attio study](docs/ATTIO-STUDY.md).

Verify a real standalone Hindsight round trip with your configured provider:

```bash
pnpm hindsight:verify --standalone
```

This creates or updates a dedicated synthetic memory bank, retains an experience, requires the same document to be recalled, and exercises reflection. It requires provider credentials and may consume quota.

## Verification and evidence

| Evidence | Reproduce or inspect |
| --- | --- |
| Live Hindsight Cloud retain, recall and reflect exercised in a dedicated bank | `pnpm hindsight:verify --standalone` · [historical verification](docs/HINDSIGHT.md) |
| Memory ON/OFF recommendation comparison | [Screenshot](media/memory-comparison.png) · [Demo video](media/Marrai-Demo-Final.mp4) |
| SDK wire contract, tenant isolation and learning workflow tests | [API tests](apps/api/tests/) |
| Controlled ten-task evaluation with shared evidence snapshot | [Benchmark design](docs/EVALUATION.md) · `pnpm benchmark` after demo setup |

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Backend database integration tests require a disposable migrated database. [CI](.github/workflows/checks.yml) provisions one, and also runs Chromium browser tests. See the [verification instructions](docs/LOCAL-DEVELOPMENT.md#verification).

## Repository guide

```text
marrai/
├── src/                   Next.js application and Axiom workspace
├── apps/api/              Fastify API, providers, workflows and backend tests
├── packages/contracts/    Shared TypeScript and Zod contracts
├── supabase/migrations/   PostgreSQL schema
├── visibility-dataset/    Attributed AI visibility study data
├── browser-tests/         Playwright coverage
├── docs/                  Architecture, setup, evaluation and study notes
└── media/                 Demo video and product screenshots
```

| Product and research | Development and operations |
| --- | --- |
| [Product walkthrough](docs/DEMO.md) | [Local development](docs/LOCAL-DEVELOPMENT.md) |
| [Hindsight integration](docs/HINDSIGHT.md) | [Architecture](docs/ARCHITECTURE.md) |
| [Attio study](docs/ATTIO-STUDY.md) | [Deployment](docs/DEPLOYMENT.md) |
| [Evaluation methodology](docs/EVALUATION.md) | [Implementation history](docs/IMPLEMENTATION.md) |

<div align="center">
  <img src="public/brand/icon-mark-dark.svg" alt="Marrai" width="42" />
  <p><strong>Marrai · Search intelligence that learns with every decision.</strong></p>
</div>
