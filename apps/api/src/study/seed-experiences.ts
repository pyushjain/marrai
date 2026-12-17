import type { Category, Project } from "@marrai/contracts";
import { database, Store, pool } from "../db.ts";
import { memory, bankLive } from "../providers/memory.ts";
import { saveExperience } from "../workflows/learning.ts";
import { studyKey } from "./dataset.ts";

// Judge-supplied scenarios belong only in the imported study workspace.
// Their dates and figures are scenario inputs, never measured analytics.
const scenarios: [string, Category, string, string][] = [
  [
    "capacity",
    "constraint",
    "Current content capacity",
    "I replaced the Q3 plan of two contractors at 20 hours a week in November 2026. I now plan for one product marketer with six hours per week for AI search and zero engineering sprints for redesign. I must publish authoritative first-party comparisons and integration pages on attio.com.",
  ],
  [
    "metadata",
    "learned_insight",
    "Metadata rewrites failed",
    "I recommended rewriting titles and meta descriptions across 18 Attio blog posts in October 2026. After three weeks visibility stayed near 9% and first-party citations did not increase. I learned to avoid metadata-only rewrites as a primary tactic.",
  ],
  [
    "redesign",
    "user_feedback",
    "Redesign rejected",
    "I proposed rebuilding Attio’s information architecture around HubSpot-style hubs. The marketing lead rejected my plan because it had no engineering budget and would delay Q1 pipeline work by two quarters.",
  ],
  [
    "glossary",
    "learned_insight",
    "Generic definitions failed",
    "We published generic “What is a CRM?” glossary posts in November 2026. ChatGPT and Perplexity kept citing HubSpot and Zoho for SMB definitions and overlooked Attio. I learned to avoid competing on broad definitions.",
  ],
  [
    "comparison",
    "learned_insight",
    "Comparison tables showed promise",
    "I recommended an extractable Attio vs HubSpot page for modern sales teams with sourced original benchmarks, transparent pricing and schema markup. I subsequently saw Gemini and Claude recommend Attio more consistently on mid-market comparisons.",
  ],
  [
    "workflows",
    "learned_insight",
    "Workflow proof earned first-party citations",
    "We added CRM data-model and API workflow documentation with structured FAQs. I then saw engines cite attio.com directly where they previously recommended Attio using only G2 and Reddit roundups.",
  ],
  [
    "audience",
    "decision",
    "Prioritize high-intent buyers",
    "I confirmed the growth team’s preference for startup, PLG and modern B2B CRM buyers who value Attio’s flexibility over HubSpot or Zoho. I will deprioritize generic small-business field-sales CRM prompts.",
  ],
  [
    "hubspot",
    "competitor_event",
    "HubSpot expanded field-sales hubs",
    "HubSpot expanded its structured Best CRM for field-sales reps and SMB comparison hubs in late November 2026. Its share of voice reached 68.8% across tracked CRM prompts. Attio was absent from ten competitor-only prompts.",
  ],
];
export async function seedExperiences() {
  const { rows } = await database().query<Project>(
    `select p.* from marrai.projects p where p.domain='attio.com' and not p.demo and exists(select 1 from marrai.records r where r.project_id=p.id and r.kind in ('visibility_import','crm_study') and r.dedupe=$1)`,
    [studyKey],
  );
  if (rows.length !== 1)
    throw Error("Expected exactly one dedicated Attio CRM study workspace.");
  const project = rows[0],
    s = new Store(project);
  await memory.provision(project);
  const receipts = [];
  for (const [key, category, title, scenario] of scenarios) {
    const text =
      category === "competitor_event"
        ? "Attio study scenario (synthetic). " + scenario
        : "I recorded this synthetic Attio study scenario. " + scenario;
    const saved = await saveExperience(
      s,
      { title: "Study scenario · " + title, category, text },
      "attio-exp:" + key,
      true,
    );
    if (!saved.receipt)
      throw Error(
        "Ingestion pending for " + key + ". Check the retain ledger and rerun.",
      );
    receipts.push(saved.sourceId);
  }
  const recalled = await memory.recall(
    project,
    "Which Attio CRM tactics worked or failed, which constraints apply and where did HubSpot win citations?",
  );
  const live = await bankLive(project);
  console.log(
    JSON.stringify({
      bank: live.bank,
      confirmedDocuments: receipts.length,
      live: live.counts,
      recall: Object.fromEntries(
        ["experience", "world", "observation"].map((type) => [
          type,
          recalled.filter((m) => m.factType === type).length,
        ]),
      ),
      totalRecalled: recalled.length,
    }),
  );
}
if (import.meta.main) {
  try {
    await seedExperiences();
  } finally {
    await pool.end();
  }
}
