# Marrai architecture

The root Next app owns identity UX and presentation. The browser sends a short-lived Clerk token to Fastify. Clerk membership, not a client claim, gates project access. The API bootstraps a unique project from the existing organization's server-side metadata. Supabase PostgreSQL owns profiles, evidence, workflow records and a transactional memory outbox. Database access is backend-only.

One backend runs bounded workflows. Observations are timestamped records. A recommendation stores the exact evidence and retrieved units used in that independent session. Human approval precedes an experiment; completing it writes an outcome and memory event together. A worker delivers events to deterministic project banks using stable document IDs. Hindsight is the only retrieval/learning store. A benchmark freezes current evidence before two fresh model calls, enabling retrieval in one arm only.

Demo projects use a dedicated namespace and explicit synthetic provenance. Missing keys are capability failures, never an instruction to switch to fixtures.
