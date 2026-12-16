import type {
  Entry,
  Experiment,
  Project,
  Snapshot,
  StrategyResult,
  Visibility,
} from "@marrai/contracts";
import { reports } from "../../../apps/api/src/workflows/reports";

// Standalone fictional example. Never load credentials, customer projects or live agents here.
const project: Project = {
  id: "preview",
  org_id: "preview",
  domain: "relaynest.example",
  demo: true,
  profile: {
    brand: "RelayNest",
    industry: "Support software",
    audience: "Small SaaS teams",
    goals: "Earn citations for product comparisons",
    constraints: "One writer, four hours a week",
    keywords: ["shared inbox", "support handoffs"],
  },
  competitors: ["queuefern.example", "threadbay.example", "deskquill.example"],
};
function entry<B>(
  kind: string,
  id: string,
  title: string,
  body: B,
  day = 15,
): Entry<B> {
  const at = new Date(Date.UTC(2026, 11, day, 12)).toISOString();
  return {
    id,
    project_id: project.id,
    origin: "synthetic",
    provider: "Example panel",
    title,
    kind,
    body,
    created_at: at,
    observed_at: at,
    status: "completed",
  };
}
const prompts = [
  "Which shared inbox tools work for small teams?",
  "How do support handoff tools compare?",
  "Which help desks have transparent pricing?",
  "What should I compare in escalation software?",
  "Which support platforms integrate with Slack?",
].map((title, i) => ({
  ...entry("prompt", "prompt-" + i, title, { prompt: title }, 1),
  status: "active",
}));
const visibility: Entry<Visibility>[] = [
  4, 5, 5, 7, 6, 8, 7, 7, 9, 8, 6, 7, 5, 4,
]
  .flatMap((mentions, i) =>
    Array.from({ length: 10 }, (_, j) => {
      const prompt = prompts[j % 5],
        mentioned = j < mentions;
      const cited = j < [2, 3, 2, 3, 4, 4, 3, 5, 6, 5, 4, 3, 3, 1][i];
      const rival = project.competitors[((j + i) % 5) % 3];
      const domains = [rival, ...(cited ? [project.domain] : [])];
      const day = i + 1;
      const text = `${rival} offers a shared inbox for support teams.${mentioned ? " RelayNest includes a handoff checklist." : ""}`;
      const sample = entry(
        "visibility",
        `sample-${day}-${j}`,
        prompt.title,
        {},
        day,
      );
      return {
        ...sample,
        body: {
          promptId: prompt.id,
          prompt: prompt.title,
          provider: sample.provider,
          model: "demo-v1",
          at: sample.observed_at,
          text,
          summary: text,
          counts: { [rival]: 1, [project.domain]: Number(mentioned) },
          recommended: mentioned && j < (i % 3) + 2,
          citations: domains.map((domain) => {
            const url = `https://${domain}/${j % 2 ? "compare" : "pricing"}`;
            return { domain, url, original: url };
          }),
        },
      };
    }),
  )
  .reverse();
const plan = {
  title: "Test a sourced comparison table",
  hypothesis:
    "A clear comparison may help buyers find and cite the right plan.",
  change: "Add a sourced table comparing plans and handoff features.",
  targetPage: "/compare",
  baseline: "One citation in ten answers",
  direction: "More first-party citations",
  criteria: "At least three citations in ten answers to the same prompts.",
  days: 14,
};
const experiments: Entry<Experiment>[] = [
  entry(
    "experiment",
    "title-test",
    "Rewrite comparison page titles",
    {
      ...plan,
      change: "Rewrite titles only",
      hypothesis: "Specific titles may improve citations.",
      baseline: "Three citations in ten answers",
      criteria: "Four or more citations in ten answers.",
      outcome: {
        observed:
          "Title rewrites left citations unchanged at three in ten answers.",
        classification: "unsuccessful",
        confounders: "Small sample",
        simulated: true,
      },
    },
    12,
  ),
  entry(
    "experiment",
    "table-test",
    "Compare features side by side",
    {
      ...plan,
      outcome: {
        observed:
          "A sourced feature table coincided with an increase from one citation to three in ten answers.",
        classification: "promising",
        confounders: "A competitor updated its guide during this period.",
        simulated: true,
      },
    },
    8,
  ),
];
const task = "Which experiment should we prioritize next within our budget?";
const memories = experiments.map((e) => ({
  id: "memory-" + e.id,
  text: e.body.outcome!.observed,
  sourceId: e.id,
  category: "experiment_outcome",
  at: e.observed_at,
  origin: "synthetic",
}));
function answer(memory: boolean): StrategyResult {
  return {
    memory,
    provider: "Illustration",
    model: "scripted example",
    usage: {},
    latencyMs: 0,
    steps: [],
    task,
    memories: memory ? memories : [],
    evidence: [
      {
        id: visibility[0].id,
        kind: "visibility",
        title: visibility[0].title,
        summary: visibility[0].body.summary,
        at: visibility[0].observed_at,
        origin: "synthetic",
      },
    ],
    recommendation: {
      action: memory
        ? "Retest the comparison table"
        : "Rewrite the comparison page title",
      rationale: memory
        ? "Title edits left citations unchanged. A sourced table showed promise in an earlier test. Try it again with the same five prompts."
        : "A specific title could make the page easier to find when buyers compare support tools.",
      observations:
        "RelayNest appeared in four of the last ten answers and was cited once.",
      historicalLessons: memory
        ? "The earlier table test overlapped a competitor update. Repeat the test before committing more time."
        : "No project history retrieved.",
      evidenceIds: [
        visibility[0].id,
        ...(memory ? memories.map((m) => m.sourceId) : []),
      ],
      effort: memory
        ? "Four hours for one writer."
        : "One hour for one writer.",
      uncertainty: "The sample is small and results can vary between runs.",
      alternatives: "Test a short pricing guide next.",
      measurement: plan.criteria,
      experiment: memory
        ? plan
        : {
            ...plan,
            title: "Test a title rewrite",
            change: "Rewrite the title to name the features compared.",
            hypothesis: "More specific titles may improve citations.",
          },
    },
  };
}
const on = answer(true);
const runs = [entry("strategy", "session", task, on)];
export const preview: Snapshot = {
  project,
  experiments,
  runs,
  prompts,
  visibility: visibility.slice(0, 25),
  reports: reports(project, visibility),
  benchmarks: [
    entry("benchmark", "comparison", task, {
      task,
      on,
      off: answer(false),
      onScore: {},
      offScore: {},
    }),
  ],
  timeline: [
    ...runs,
    ...visibility.slice(0, 2),
    ...experiments,
    ...prompts,
  ].map(({ id, kind, title, status, origin, observed_at }) => ({
    id,
    kind,
    title,
    status,
    origin,
    observed_at,
  })),
  memory: {
    bank: "Fictional example",
    events: [],
    activity: [
      entry(
        "memory_activity",
        "recall",
        "What happened in earlier experiments?",
        { units: memories },
      ),
    ],
  },
  scans: [],
  rivals: [],
  imports: [],
  keywordChanges: [],
  capabilities: [],
};
