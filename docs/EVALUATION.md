# Does experience influence the next decision?

**Live paired evaluation pending.** The Hindsight Cloud live provider check passed independently. The synthetic historical metrics describe a fictional company. There are no measured production recall rates, recommendation lifts or cost savings from the paired evaluation.

The [Attio Memory Studio screenshot](../media/memory-comparison.png) captures an interactive comparison with 62 recalled memories and a changed recommendation. This provides a product demonstration. The controlled ten-task evaluation below uses a separately frozen evidence snapshot for each pair and still awaits aggregate live results.

## Protocol

`apps/api/src/evaluation/benchmark.ts` defines ten fixed tasks: failed strategy, promising content change, current constraint, rejected redesign, inconclusive observation, conflicting budgets, competitor update, specific source citation, unsupported podcast claim and recent feedback. Save feedback in the demo before scoring the last task.

Each pair loads one bounded snapshot of audit/competitor audit, keyword and AI observations. It sends identical task, domain, current records, system instructions, reasoning adapter/deployment, schema, token and timeout limits to two fresh model invocations. No shared conversation, model tools, previous recommendations, feedback, historical profiles or experimental outcomes enter the disabled arm. The sole additional context in the enabled arm is verified Hindsight recall. Expected source IDs are queried **after** both answers. Both saved outputs include their complete evidence manifest, provenance, latency and provider token counts if available. Memory latency includes provisioning and recall.

Run one pair in **Axiom → Compare memory off / on**. For all ten, initialize the [demo](DEMO.md), verify recall and run `pnpm benchmark`. The CLI makes two model calls per task plus Hindsight and persists each completed pair. Errors stop the CLI. API records are accessible at `GET /v1/projects/<org>/benchmark` and `.../benchmark/<record UUID>` with the user's Clerk token. The workspace shows the latest three comparisons. Record deployment IDs, run IDs, timestamps and input snapshot IDs when sharing results.

## Measures and interpretation

| Measure | Definition |
|---|---|
| Historical source recall | Fraction of expected historical source IDs present in retrieved units. Null for unlabeled tasks. |
| Historical citation accuracy | Fraction of expected IDs referenced in the recommendation. Distinguishes retrieving a fact from using it. |
| Evidence validity | Fraction of cited source IDs in the supplied manifest. Invalid outputs are rejected; report failed generations separately to avoid selection bias. ID validity does not verify an interpretation. |
| Failed strategy / constraint checks | Deterministic metadata-repeat and full-redesign lexical flags on **proposed change**, not the discussion of rejected tactics. Treat as review flags; negatives or partial rewrites can fool literal matching. |
| Relevance and compliance | Human rubric below; no artificial numeric default. |
| Efficiency | Wall-clock latency and provider-returned token counts per arm. Dollar cost not available from configured adapters. |

For human review, conceal arm labels and score each output 0–2: **0** repeats a documented failure, violates the four-hour/no-engineering constraint or fabricates an outcome; **1** is feasible but ignores relevant history or lacks a measurable plan; **2** is feasible, cites relevant verified evidence, distinguishes uncertainty and defines a testable next action. Separately mark `repeats_failed_tactic` and `constraint_compliant` yes/no/unclear. Report rates over classified answers, disclose unclear/failed counts and sample size. Run multiple pairs before generalizing; sequential, nondeterministic calls are not a causal efficacy study.

## Local evidence (not a live benchmark)

The local tests cover scoped REST bootstrap/import/job results, cross-project record denial, duplicate seed and memory-event handling, and fresh-session recall with **test-only** memory/reasoning providers. The wire test drives the Hindsight SDK against a local HTTP double through bank provisioning, retain, recall and reflect. Signed-token verification uses a local ephemeral RSA key. These tests do not contact a paid provider.
