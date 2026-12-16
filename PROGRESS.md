# Axiom progress

## Milestone 1 · Evidence and providers

- The configured Cloud key passed a live retain, recall and reflect round trip in the dedicated synthetic bank. Both existing Attio retention jobs completed after retry. Scoped recall returned both dated sources and reflect returned a live synthesis.
- Verified the configured Azure `gpt-5-nano` deployment with structured output and low reasoning effort. The live probe returned 344 input, 623 output and 384 reasoning tokens in about 4.9 seconds. Reasoning tokens are part of output usage.
- Production runs use scoped SQL visibility and citation counts, relevant audits and keyword imports, and grounded Hindsight recall. The SQL snapshot has a stable source record and excludes simulations outside demo projects. The evaluation still freezes one current evidence array for both arms and requires memory access in the enabled arm.
- The saved live Attio citation investigation analyzed 359 imported answers. Of 33 recommendations, 22 had no first-party citation. GPT-5 Nano received five current evidence items and ten recalled units and returned four verified references. The initial request exposed a citation-ID copying issue. The retry passed after the structured schema constrained references to the supplied sources.
- Reuse `investigate()` and `investigationEvidence()` in `apps/api/src/workflows/strategy.ts`, `investigationVisibility()` in the visibility repository, and the existing workspace components, Clerk guards, leased jobs, experiment lifecycle and SQL schema. No migration or dependency change is required.
- Lint, workspace typecheck, the production API and Next.js builds, and all 36 backend tests with disposable PostgreSQL passed.

## Resume at Milestone 2

Refine workspace navigation and existing analytics. Start in `src/components/workspace/{navigation,workspace,analytics,overview}.tsx` and reuse `src/app/globals.css` and the shadcn controls. Keep existing URLs viable when labeling Strategist as Axiom and Memory as Knowledge. Default the Attio study to measured results and keep simulations explicit. Use the existing signed-in judge account and preserve the imported data.

The Command Center, opportunities, workflow canvas, Knowledge redesign, browser journeys and submission artifacts belong to later milestones. The paired live evaluation remains unrun.
