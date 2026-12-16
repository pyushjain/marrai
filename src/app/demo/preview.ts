import type {
  AuditCategory,
  AuditSnapshot,
  Entry,
  Experiment,
  Project,
  Snapshot,
  StrategyResult,
  Visibility,
} from "@marrai/contracts";
import { reports } from "../../../apps/api/src/workflows/reports";
import { demoInvestigation } from "./investigations";
import {
  aggregateVisibility,
  type VisibilityPlatform,
} from "@marrai/contracts";
import {
  observationFromEntry,
  projectBrands,
} from "../../../apps/api/src/visibility/normalize";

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
const demoBrands = projectBrands(project).map((b, i) => ({
  ...b,
  name: ["RelayNest", "QueueFern", "ThreadBay", "DeskQuill"][i],
}));
export const demoVisibility: Entry<Visibility>[] = Array.from(
  { length: 60 },
  (_, day) =>
    Array.from({ length: 15 }, (_, j) => {
      const prompt = prompts[j % 5];
      const platform: VisibilityPlatform = (
        ["chatgpt", "gemini", "google_ai_mode"] as const
      )[Math.floor(j / 5)];
      const included = demoBrands.filter(
        (_, b) =>
          (day * 7 + j * 13 + b * 19) % 100 <
          [42 + day * 0.55, 82 - day * 0.12, 69 - day * 0.2, 38 + day * 0.14][
            b
          ],
      );
      const ranked = [...included].sort(
        (a, b) =>
          ((demoBrands.indexOf(a) * 17 + day * 3 + j * 11) % 53) -
          ((demoBrands.indexOf(b) * 17 + day * 3 + j * 11) % 53),
      );
      const text = `For a small support team, compare handoff workflows, integrations, and total cost. Here are the options worth considering:\n\n${ranked.map((b, i) => `${i + 1}. **${b.name}** — ${b.own ? "A shared inbox with clear handoff checklists and straightforward pricing." : "A support platform with team inboxes, reporting, and workflow automation."}`).join("\n\n")}\n\nThe right choice depends on your team size and the integrations you use. Check each vendor’s current documentation before choosing a plan.`;
      const sample = entry(
        "visibility",
        `sample-${day}-${j}`,
        prompt.title,
        {},
        16 - 59 + day,
      );
      const urls = [
        ...ranked
          .filter((b) => !b.own || (day + j) % 4 !== 0)
          .slice(0, 3)
          .map((b) => `https://${b.domain}/${j % 2 ? "compare" : "pricing"}`),
        ...(j % 3 === 0
          ? [
              "https://www.reddit.com/r/customer_success/comments/example/shared_inbox_tools/",
            ]
          : []),
        ...(j % 4 === 0 ? ["https://www.g2.com/categories/shared-inbox"] : []),
        ...(j % 7 === 0
          ? ["https://en.wikipedia.org/wiki/Help_desk_software"]
          : []),
      ];
      return {
        ...sample,
        provider: "Bright Data",
        body: {
          promptId: prompt.id,
          prompt: prompt.title,
          provider: "Bright Data",
          model: "Web interface",
          at: sample.observed_at,
          text,
          summary: `${ranked.length} brands appeared in this illustrative answer.`,
          counts: Object.fromEntries(
            demoBrands.map((b) => [b.domain, Number(included.includes(b))]),
          ),
          recommended: null,
          capture: {
            platform,
            country: platform === "gemini" ? undefined : "US",
            snapshotId: `synthetic-${day}-${j}`,
            citationsObserved: true,
          },
          citations: urls.map((url) => ({
            url,
            original: url,
            domain: new URL(url).hostname.replace(/^www\./, ""),
          })),
        },
      };
    }),
)
  .flat()
  .reverse();
const visibility = demoVisibility;
const analyticsPreview = {
  brands: demoBrands,
  observations: visibility.map((row) =>
    observationFromEntry(row as unknown as Entry, demoBrands),
  ),
  now: "2026-12-16T18:00:00.000Z",
};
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
const auditUrl = (path: string) => `https://${project.domain}${path}`;
const samplePages: {
  path: string;
  title: string;
  parent: string | null;
  depth: number;
  words: number;
  links: number;
  source?: "sitemap";
  finding?: { category: AuditCategory; message: string };
}[] = [
  {
    path: "/",
    title: "RelayNest",
    parent: null,
    depth: 0,
    words: 590,
    links: 9,
  },
  {
    path: "/product",
    title: "Shared support inbox",
    parent: "/",
    depth: 1,
    words: 460,
    links: 7,
  },
  {
    path: "/pricing",
    title: "Pricing and plans",
    parent: "/",
    depth: 1,
    words: 360,
    links: 5,
  },
  {
    path: "/docs",
    title: "RelayNest documentation",
    parent: "/",
    depth: 1,
    words: 410,
    links: 10,
  },
  {
    path: "/blog",
    title: "RelayNest blog",
    parent: "/",
    depth: 1,
    words: 820,
    links: 12,
  },
  {
    path: "/changelog",
    title: "Release notes",
    parent: "/",
    depth: 1,
    words: 380,
    links: 8,
    source: "sitemap",
  },
  {
    path: "/product/handoffs",
    title: "Support handoffs",
    parent: "/product",
    depth: 2,
    words: 780,
    links: 6,
    finding: { category: "Metadata", message: "Missing description" },
  },
  {
    path: "/docs/quickstart",
    title: "Quickstart",
    parent: "/docs",
    depth: 2,
    words: 980,
    links: 7,
  },
  {
    path: "/docs/integrations",
    title: "Integrations",
    parent: "/docs",
    depth: 2,
    words: 670,
    links: 9,
    finding: {
      category: "Page structure",
      message: "Images missing alt attributes",
    },
  },
  {
    path: "/docs/escalations",
    title: "Escalations",
    parent: "/docs",
    depth: 2,
    words: 650,
    links: 8,
  },
  {
    path: "/blog/team-inboxes",
    title: "Comparing shared inboxes",
    parent: "/blog",
    depth: 2,
    words: 1120,
    links: 9,
    finding: { category: "Structured data", message: "Invalid JSON-LD syntax" },
  },
  {
    path: "/blog/support-metrics",
    title: "Support metrics",
    parent: "/blog",
    depth: 2,
    words: 890,
    links: 6,
  },
  {
    path: "/docs/integrations/slack",
    title: "Slack integration",
    parent: "/docs/integrations",
    depth: 3,
    words: 540,
    links: 3,
    finding: { category: "Indexability", message: "Noindex directive present" },
  },
  {
    path: "/docs/integrations/legacy",
    title: "",
    parent: "/docs/integrations",
    depth: 3,
    words: 0,
    links: 0,
    finding: { category: "Crawlability", message: "HTTP 404" },
  },
];
const auditPages: AuditSnapshot["pages"] = samplePages.map((page) => {
  const url = auditUrl(page.path);
  const finding = page.finding;
  return {
    url,
    title: page.title,
    description:
      page.title && finding?.category !== "Metadata"
        ? `Learn about ${page.title.toLowerCase()} at RelayNest.`
        : "",
    status: page.title ? 200 : 404,
    state: page.title ? "html" : "http_error",
    canonical: page.title ? url : null,
    robots: finding?.category === "Indexability" ? "noindex" : "",
    headings: page.title ? ["h1", "h2"] : [],
    words: page.words,
    internalLinks: page.links,
    jsonLd: page.title ? 1 : 0,
    invalidJsonLd: finding?.category === "Structured data" ? 1 : 0,
    issues: finding ? [finding.message] : [],
    findings: finding ? [finding] : [],
    discovery: {
      requestedUrl: url,
      parentUrl: page.parent === null ? null : auditUrl(page.parent),
      depth: page.depth,
      source:
        page.source === "sitemap"
          ? "sitemap"
          : page.parent === null
            ? "home"
            : "link",
    },
    sitemapListed: Boolean(page.title),
  };
});
const audit: AuditSnapshot = {
  provider: "Example panel",
  summary: "13 HTML pages audited across 14 crawl nodes with 5 page findings.",
  sitemap: true,
  pages: auditPages,
  crawl: {
    minimum: 10,
    target: 20,
    audited: 13,
    discovered: 14,
    stopped: "exhausted",
  },
  files: {
    robots: {
      url: auditUrl("/robots.txt"),
      status: 200,
      state: "available",
      detail: "2 user-agent groups · 1 sitemap declaration",
      notes: ["1 rule applies to Marrai-Audit."],
    },
    sitemap: {
      url: auditUrl("/sitemap.xml"),
      status: 200,
      state: "available",
      detail: "2 XML files read · 13 in-scope URLs",
      notes: [],
    },
    llms: {
      url: auditUrl("/llms.txt"),
      status: 404,
      state: "missing",
      detail: "HTTP 404",
      notes: [],
    },
  },
};
const analytics = aggregateVisibility(
    demoBrands,
    analyticsPreview.observations,
    { days: 30, origin: "synthetic" },
    analyticsPreview.now,
  );
const auditRecord = entry("scan", "site-crawl", "Audit RelayNest", audit);
const investigation = demoInvestigation({ analytics, audit: auditRecord, example: on });
export const preview: Snapshot = {
  analyticsPreview,
  analytics,
  investigations: [entry("investigation", "relaynest-review", investigation.title, investigation, 16)],
  project,
  experiments,
  runs,
  prompts,
  visibility: visibility.slice(0, 50),
  reports: reports(project, visibility),
  promptReports: Object.fromEntries(
    prompts.map((prompt) => [
      prompt.id,
      reports(
        project,
        visibility.filter((row) => row.body.promptId === prompt.id),
      ),
    ]),
  ),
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
  scans: [auditRecord],
  rivals: [],
  imports: [],
  keywordChanges: [],
  capabilities: [],
};
