# Experiential memory

PostgreSQL can answer “what was the measured position on Tuesday?” Hindsight is asked a different question: “Which past decisions and outcomes matter to today's investigation?” A new strategist session has no message transcript. The reasoning model is not fine-tuned. Changes in its context come from an independent recall call to persistent memory.

## Write path

1. A confirmed profile, approved/cancelled decision, feedback item or experiment outcome is written to the project. Baselines, criteria, results and confounders remain inspectable in SQL.
2. In the same transaction Marrai adds a `retain` job, unique on `(project_id, source_id, kind)`. Retries of the same completion reuse its source ID. The queue sends concise experiences and selected visibility summaries. Raw observations remain in PostgreSQL.
3. A worker claims the job, provisions the deterministic bank with the official SDK's `createBank` (create-or-update), and calls `retain` with the source UUID as `documentId`, `updateMode: 'replace'`, timestamp, category and origin metadata/tags. Document replacement also protects against a process dying after provider success but before local acknowledgement.
4. The synchronous request requires `success`, the expected bank, one item and `async: false` in the response. Only then does the ledger display **Ingestion confirmed**. This is not a claim that any particular question will retrieve that document. Unexpected asynchronous acknowledgements are not displayed as successful ingestion. Actual returned units are shown separately.

Bank names are `<prefix>-project-<internal UUID>` or `<prefix>-demo-<internal UUID>`. The API derives the project from verified organization membership; no endpoint accepts a bank name. Use different prefixes and credentials for development and production.

## Read path and provenance

`apps/api/src/providers/memory.ts` calls the official `@vectorize-io/hindsight-client` SDK. Recall requests have low budget, a 1,800-token cap, bounded retries and a timeout. Raw experience/world units with an identifiable document ID are checked against the authorized project's records. Unknown sources are excluded. Unit IDs, document IDs, texts, timestamps and actual scores when supplied are saved with each run. The strategist checks output citations against exactly the current observations and retrieved sources shown to the model. Memory text cannot authorize any tool or external action.

Use **Memory → Recall sources** to inspect what Hindsight actually returned, and **Reflect on history** to request a low-budget synthesis. Reflections are labeled hypotheses. The project ledger stores concise delivery receipts and activity. When Hindsight is unavailable, a production investigation can use current evidence and marks historical knowledge as unavailable. The controlled memory-enabled arm requires Hindsight recall.

## Showing real evidence

1. Configure a dedicated demo project; follow [DEMO.md](DEMO.md) to run both seeds. Keep the API worker running. Inspect all seven ingestion statuses.
2. Run `pnpm hindsight:verify` explicitly. It re-delivers the same synthetic metadata experiment to its dedicated bank, requires its source ID in **actual** recall, calls reflect, and persists a visible activity record. The CLI prints only bank/source/record/unit IDs and the receipt time. No customer bank is used.
3. Open **Strategist**, generate a plan, inspect its supporting records and approve an experiment. Complete it with a clearly labeled simulated outcome. Wait for ingestion and confirm its source via recall.
4. Start a fresh session and compare the retrieved source IDs and recommendation. Run **Compare memory off / on** or `pnpm benchmark` for the ten-task suite. See [EVALUATION.md](EVALUATION.md).

`pnpm hindsight:verify --standalone` uses a dedicated synthetic bank and stable document ID without a seeded workspace or database. It verifies Cloud bank access, requires a genuine synchronous receipt and a matching recalled document, and confirms reflection. The December 16, 2026 run retrieved two live units. Both Attio jobs were then retried and completed, and scoped recall returned both dated records before a live reflection.
