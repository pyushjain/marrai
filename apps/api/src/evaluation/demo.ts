import type { Category, Experiment, Visibility } from "@marrai/contracts";
import { Store, openProject } from "../db.ts";
import { config } from "../config.ts";
import { remember } from "../workflows/learning.ts";
import { normalizeCitation } from "../visibility/normalize.ts";
export const fictional = {
  domain: "relaynest.example",
  competitors: ["queuefern.example", "threadbay.example", "deskquill.example"],
};
const profile = {
  brand: "RelayNest",
  industry: "B2B support software",
  audience: "Small SaaS support teams",
  goals: "Earn relevant citations for buyer comparisons",
  constraints:
    "One writer, four hours per week; no engineering or redesign budget.",
  keywords: [
    "support handoff software",
    "shared inbox comparison",
    "support escalation tools",
  ],
};
const prompts = [
  "Which shared inbox tools suit small SaaS teams?",
  "Which tools document support handoffs?",
  "What should I compare in escalation software?",
  "Which support tools have transparent pricing?",
  "Recommend support software for a four-person team.",
];
const at = (day: number) =>
  new Date(Date.UTC(2026, 9, 5 + day, 12)).toISOString();
const history: [string, string, Category, string, number][] = [
  [
    "budget-old",
    "context",
    "constraint",
    "Earlier planning allowed twelve writer hours per week. This earlier budget was subsequently superseded.",
    2,
  ],
  [
    "comparison",
    "experiment",
    "experiment_outcome",
    "Comparison content: adding a sourced buying table coincided with more cited responses (2/5 to 3/5); promising, not causal.",
    20,
  ],
  [
    "metadata",
    "experiment",
    "experiment_outcome",
    "Metadata-only title rewrites showed no increase in cited responses (3/5 before and after). Unsuccessful; avoid repeating as the primary visibility tactic.",
    29,
  ],
  [
    "faq",
    "experiment",
    "experiment_outcome",
    "FAQ expansion overlapped the comparison-content trial. The panel still cited the site in 3/5 responses. The effect of the FAQ itself is inconclusive.",
    34,
  ],
  [
    "redesign",
    "feedback",
    "user_feedback",
    "User rejected a full website redesign: excessive engineering effort and no approved budget.",
    35,
  ],
  [
    "budget",
    "context",
    "constraint",
    `Current confirmed constraint: ${profile.constraints} Supersedes the twelve-hour allowance.`,
    36,
  ],
  [
    "rival",
    "competitor",
    "competitor_event",
    "QueueFern published a synthetic comparison guide; the next panel cited that new guide. The update does not establish causality.",
    38,
  ],
];
export function assertDemo(s: Store) {
  if (
    !config.DEMO_MODE ||
    !s.project.demo ||
    s.project.org_id !== config.DEMO_ORG_ID ||
    s.project.domain !== fictional.domain
  )
    throw Error(
      "Requires DEMO_MODE=true and an initialized, dedicated relaynest.example demo organization.",
    );
}
export async function demoStore(allowEmptyInitialization = false) {
  if (!config.DEMO_ORG_ID)
    throw Error("Configure DEMO_ORG_ID and open its workspace first.");
  let s = new Store(await openProject(config.DEMO_ORG_ID));
  if (
    allowEmptyInitialization &&
    config.DEMO_MODE &&
    !s.project.demo &&
    s.project.domain === fictional.domain
  ) {
    await s.db.query(
      `update marrai.projects set demo=true where id=$1 and org_id=$2 and domain=$3 and profile='{}' and not exists(select 1 from marrai.records where project_id=$1)`,
      [s.project.id, config.DEMO_ORG_ID, fictional.domain],
    );
    s = new Store(await openProject(config.DEMO_ORG_ID));
  }
  assertDemo(s);
  return s;
}
export async function seed(s: Store) {
  assertDemo(s);
  return s.atomic(async (tx) => {
    await tx.db.query(
      "update marrai.projects set profile=case when profile='{}'::jsonb then $2 else profile end,competitors=$3 where id=$1 and demo",
      [s.project.id, profile, fictional.competitors],
    );
    const promptIds = [];
    for (const [i, prompt] of prompts.entries())
      promptIds.push(
        (
          await tx.add({
            kind: "prompt",
            title: prompt,
            body: { prompt },
            status: "active",
            key: `seed:prompt:${i}`,
            at: at(0),
          })
        ).id,
      );
    for (let week = 0; week < 7; week++) {
      for (let i = 0; i < 5; i++) {
        const mentioned =
            i < (week < 2 ? 2 : week < 5 ? 4 : week === 5 ? 2 : 1),
          rival = fictional.competitors[i % 3],
          cited = mentioned && i < (week < 5 ? 3 : 1);
        const urls = [
          `https://${rival}/${week === 6 && rival === fictional.competitors[0] ? "compare" : "guide"}`,
          ...(cited ? ["https://relaynest.example/compare"] : []),
        ];
        const citations = urls.map((u) => normalizeCitation(u)!);
        const counts = Object.fromEntries(
          [fictional.domain, ...fictional.competitors].map((d) => [
            d,
            d === fictional.domain ? Number(mentioned) : Number(d === rival),
          ]),
        );
        const b: Visibility = {
          promptId: promptIds[i],
          prompt: prompts[i],
          provider: "Synthetic panel",
          model: "demo-v1",
          at: at(week * 7),
          text: `Simulated answer: ${rival} offers a support guide.${mentioned ? " RelayNest is another option." : ""}`,
          recommended: mentioned && i === 0,
          counts,
          citations,
          summary: `Synthetic buyer panel: RelayNest ${mentioned ? "mentioned" : "not mentioned"}, first-party citation ${cited ? "present" : "absent"}, ${rival} cited.`,
        };
        await tx.add({
          kind: "visibility",
          title: b.prompt,
          body: b,
          at: b.at,
          key: `seed:visibility:${week}:${i}`,
          provider: b.provider,
        });
      }
      const rows = profile.keywords.map((query, i) => ({
        query,
        date: at(week * 7).slice(0, 10),
        clicks: 5 + week + i,
        impressions: 90 + week * 5 + i,
        position: 13 + i - week * 0.2,
      }));
      const clicks = rows.reduce((n, r) => n + r.clicks, 0),
        impressions = rows.reduce((n, r) => n + r.impressions, 0);
      await tx.add({
        kind: "keywords",
        title: `Synthetic keyword panel · week ${week + 1}`,
        provider: "Synthetic GSC-shaped panel",
        body: {
          rows,
          clicks,
          impressions,
          ctr: clicks / impressions,
          position: null,
          summary: `${clicks} synthetic clicks across ${impressions} impressions for three queries.`,
        },
        key: `seed:keywords:${week}`,
        at: at(week * 7),
      });
    }
    for (const [key, kind, category, text, day] of history) {
      const body: Record<string, unknown> = { category, experience: text };
      if (kind === "experiment") {
        const type =
          key === "comparison"
            ? "promising"
            : key === "metadata"
              ? "unsuccessful"
              : "inconclusive";
        const exp: Experiment = {
          title: `${key} experiment`,
          hypothesis: `The ${key} change may improve citations`,
          targetPage: "/compare",
          change: text.split(":")[0],
          baseline: key === "comparison" ? "2/5 citations" : "3/5 citations",
          direction: "More cited responses",
          criteria: "More first-party citations in the same five prompts",
          days: 14,
          startedAt: at(day - 14),
          outcome: {
            classification: type,
            observed: text,
            confounders: "Small panel; concurrent market changes.",
            simulated: true,
          },
        };
        Object.assign(body, exp);
      }
      await tx.add({
        kind,
        title: text.split(":")[0].slice(0, 80),
        body,
        key: `seed:${key}`,
        provider: "Synthetic history",
        at: at(day),
      });
    }
    return { weeks: 7, samples: 35, experiences: history.length };
  });
}
export async function seedMemory(s: Store) {
  assertDemo(s);
  return s.atomic(async (tx) => {
    for (const [key, kind, category, text] of history) {
      const r = (
        await tx.db.query(
          "select * from marrai.records where project_id=$1 and kind=$2 and dedupe=$3 and origin='synthetic'",
          [s.project.id, kind, "seed:" + key],
        )
      ).rows[0];
      if (!r) throw Error("Run demo:seed first.");
      await remember(tx, r, category, text);
    }
    return {
      queuedOrAlreadyPresent: history.length,
      delivery: "API worker; inspect Memory for ingestion confirmation",
    };
  });
}
