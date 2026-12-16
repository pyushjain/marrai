import { z } from "zod";
import {
  proposal,
  platformLabel,
  toolNames,
  type AuditSnapshot,
  type Entry,
  type Evidence,
  type Experiment,
  type ImportSnapshot,
  type InvestigationApproval,
  type InvestigationCard,
  type MemoryUnit,
  type ToolName,
  type VisibilityAnalytics,
} from "@marrai/contracts";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { analytics } from "../visibility/repository.ts";
import { keywordChanges } from "./signals.ts";

export interface ToolContext {
  s: Store;
  now: Date;
  approvals: InvestigationApproval[];
  approval(
    action: InvestigationApproval["action"],
    title: string,
    description: string,
    payload: Record<string, unknown>,
  ): InvestigationApproval;
  evidence(
    kind: string,
    title: string,
    summary: string,
    body: Record<string, unknown>,
    origin?: Evidence["origin"],
  ): Promise<Evidence>;
  recall(query: string): Promise<{ units: MemoryUnit[]; available: boolean }>;
}
export interface ToolOutput {
  summary: string;
  data: Record<string, unknown>;
  evidence?: Evidence[];
  memories?: MemoryUnit[];
  cards?: InvestigationCard[];
}
const day = z.union([z.literal(7), z.literal(30), z.literal(90)]);
const days = day.default(30);
const daysOnly = z.strictObject({ days });
const percent = (v: number | null) =>
  v === null ? "unavailable" : `${(v * 100).toFixed(1)}%`;
const number = (v: number | null, digits = 1) =>
  v === null ? "unavailable" : v.toFixed(digits);
const signed = (v: number | null) =>
  v === null
    ? "no comparison"
    : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)} pts`;
const sourceOrigin = (value: string): Evidence["origin"] =>
  value === "live" || value === "imported" || value === "synthetic"
    ? value
    : "imported";
const evidenceFrom = (
  r: Pick<Entry, "id" | "kind" | "title" | "observed_at" | "origin"> & {
    body?: unknown;
  },
  summary = String(
    (r.body && typeof r.body === "object"
      ? (r.body as Record<string, unknown>).summary
      : "") ?? "",
  ).slice(0, 900),
): Evidence => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  summary,
  at: new Date(r.observed_at).toISOString(),
  origin: r.origin,
});
async function snapshotEvidence(
  ctx: ToolContext,
  kind: string,
  title: string,
  summary: string,
  analysis: VisibilityAnalytics,
) {
  const origin = sourceOrigin(analysis.query.origin);
  return ctx.evidence(
    kind,
    title,
    summary,
    { ...analysis, summary } as unknown as Record<string, unknown>,
    origin,
  );
}
const periodOf = (a: VisibilityAnalytics) => ({ from: a.from, to: a.to, origin: a.query.origin });

function metricsCard(
  id: string,
  title: string,
  analysis: VisibilityAnalytics,
  evidenceIds: string[],
): InvestigationCard {
  const s = analysis.summary;
  return {
    id,
    kind: "metrics",
    period: periodOf(analysis),
    title,
    evidenceIds,
    items: [
      {
        label: "Visibility",
        value: percent(s.visibility.value),
        note: `${signed(s.visibility.delta)} vs prior period · ${s.mentionedAnswers} of ${s.completed} answers`,
      },
      {
        label: "Citation rate",
        value: percent(s.citationRate.value),
        note: `${signed(s.citationRate.delta)} vs prior period · ${s.citationSamples} answers with citation coverage`,
      },
      {
        label: "Recommendation rate",
        value: percent(s.recommendationRate.value),
        note: `${signed(s.recommendationRate.delta)} vs prior period · ${s.recommendationSamples} labeled answers`,
      },
      {
        label: "Share of voice",
        value: percent(s.shareOfVoice.value),
        note: `${signed(s.shareOfVoice.delta)} vs prior period`,
      },
      {
        label: "Average position",
        value: number(s.position.value, 2),
        note:
          s.position.delta === null
            ? "no comparison"
            : `${s.position.delta <= 0 ? "-" : "+"}${Math.abs(s.position.delta).toFixed(2)} vs prior period`,
      },
    ],
  };
}
function trendCard(
  id: string,
  title: string,
  analysis: VisibilityAnalytics,
  evidenceIds: string[],
): InvestigationCard {
  return {
    id,
    kind: "trend",
    period: periodOf(analysis),
    title,
    evidenceIds,
    brands: analysis.brands.map((b) => ({ id: b.id, name: b.name })),
    points: analysis.trend.map((p) => ({ at: p.at, values: p.visibility })),
    note: `Daily AI visibility from ${analysis.from} through ${analysis.to}.`,
  };
}
function comparisonCard(
  id: string,
  title: string,
  analysis: VisibilityAnalytics,
  evidenceIds: string[],
): InvestigationCard {
  return {
    id,
    kind: "comparison",
    period: periodOf(analysis),
    title,
    evidenceIds,
    rows: analysis.brands.map((b) => ({
      name: b.name,
      domain: b.domain,
      visibility: b.visibility,
      delta: b.delta,
      mentions: b.mentions,
      position: b.position,
    })),
    note: `${analysis.brands.length} tracked brands over ${analysis.query.days} days (${analysis.from} to ${analysis.to}).`,
  };
}
async function analyzed(ctx: ToolContext, d: 7 | 30 | 90) {
  const analysis = await analytics(ctx.s.db, ctx.s.project, { days: d });
  return analysis;
}
async function visibilityTool(ctx: ToolContext, d: 7 | 30 | 90) {
  const analysis = await analyzed(ctx, d);
  const own = analysis.brands.find((b) => b.own);
  const concise =
    `AI visibility for ${own?.name ?? ctx.s.project.domain} over ${analysis.query.days} days (${analysis.from} to ${analysis.to}): ` +
    `visibility ${percent(own?.visibility ?? null)} (${signed(own?.delta ?? null)}), ` +
    `share of voice ${percent(own?.shareOfVoice ?? null)}, average position ${number(own?.position ?? null, 2)}. ` +
    `Citation rate ${percent(analysis.summary.citationRate.value)} across ${analysis.summary.citationSamples} answers with citation coverage. ` +
    `Recommendation rate ${percent(analysis.summary.recommendationRate.value)} across ${analysis.summary.recommendationSamples} labeled answers.`;
  const ev = await snapshotEvidence(
    ctx,
    "visibility_snapshot",
    `Visibility snapshot (${analysis.query.days} days)`,
    concise,
    analysis,
  );
  return { analysis, summary: concise, ev };
}
const auditIssues = (scan: Entry<AuditSnapshot>) => {
  const counts = new Map<string, { pages: number; examples: string[] }>();
  for (const page of scan.body.pages ?? []) {
    for (const issue of page.issues ?? []) {
      const row = counts.get(issue) ?? { pages: 0, examples: [] };
      row.pages++;
      if (row.examples.length < 3) row.examples.push(page.url);
      counts.set(issue, row);
    }
  }
  return [...counts]
    .map(([issue, v]) => ({ issue, ...v }))
    .sort((a, b) => b.pages - a.pages || a.issue.localeCompare(b.issue));
};
async function latestScan(ctx: ToolContext, kind: "scan" | "rival_scan") {
  return (
    await ctx.s.list<AuditSnapshot>(kind, 5)
  ).find((r) => r.status === "completed");
}
async function actionCandidates(ctx: ToolContext) {
  const [{ analysis, ev }, scan, existing] = await Promise.all([
    visibilityTool(ctx, 30),
    latestScan(ctx, "scan"),
    ctx.s.list<Experiment>("experiment", 20),
  ]);
  const own = analysis.brands.find((b) => b.own);
  const items: Extract<InvestigationCard, { kind: "actions" }>["items"] = [];
  const evidence = [ev];
  const scanEv = scan ? evidenceFrom(scan, scan.body.summary) : undefined;
  if (scanEv) evidence.push(scanEv);
  const gap = analysis.prompts
    .filter((p) => p.competitorGap)
    .sort((a, b) => (b.competitorGap!.missingAnswers - a.competitorGap!.missingAnswers))
    .slice(0, 3);
  if (gap.length) {
    items.push({
      id: "act-prompt-gap",
      title: `Answer the questions where ${gap[0].competitorGap!.name} appears without you`,
      rationale: `You are absent from ${gap.reduce((n, p) => n + p.competitorGap!.missingAnswers, 0)} answers across ${gap.length} prompts, including "${gap[0].prompt}".`,
      effort: "Medium",
      confidence: "Moderate — based on current answer samples",
      evidenceIds: [ev.id],
    });
  }
  const issue = scan ? auditIssues(scan)[0] : undefined;
  if (scan && issue && scanEv) {
    items.push({
      id: "act-audit",
      title: `Fix "${issue.issue}" on ${issue.pages} audited page${issue.pages === 1 ? "" : "s"}`,
      rationale: `The latest site audit flagged this most often (${issue.examples.join(", ")}). Fix it before measuring visibility changes.`,
      effort: "Small",
      confidence: "High — directly observed in the latest audit",
      evidenceIds: [scanEv.id],
    });
  }
  if (analysis.summary.recommendedWithoutFirstPartyCitation > 0) {
    items.push({
      id: "act-citations",
      title: "Turn recommendations into first-party citations",
      rationale: `${analysis.summary.recommendedWithoutFirstPartyCitation} recommended answers with citation coverage did not cite ${ctx.s.project.domain}. Add extractable, source-backed pages for the prompts behind them.`,
      effort: "Medium",
      confidence: "Moderate — recommendation and citation denominators differ",
      evidenceIds: [ev.id],
    });
  }
  const keywordAction = items.length < 3 && analysis.summary.citationRate.value !== null && analysis.summary.citationRate.value < 0.25;
  if (keywordAction) {
    items.push({
      id: "act-baseline",
      title: "Establish a citation baseline before changing content",
      rationale: `Citation coverage is ${percent(analysis.summary.citationRate.value)}. Publish one sourced comparison page and measure the same prompts before and after.`,
      effort: "Small",
      confidence: "Moderate — sample is limited",
      evidenceIds: [ev.id],
    });
  }
  const active = existing.filter((e) => !["completed", "cancelled"].includes(e.status));
  if (active.length) {
    const expEv = evidenceFrom(
      active[0],
      `${active[0].title} is ${active[0].status}. Criteria: ${active[0].body.criteria}.`,
    );
    evidence.push(expEv);
    items.push({
      id: "act-experiment",
      title: `Review active experiment: ${active[0].title}`,
      rationale: `This experiment is ${active[0].status}. Confirm measurement criteria before drawing conclusions.`,
      effort: "Small",
      confidence: "High — recorded in the experiment log",
      evidenceIds: [expEv.id],
    });
  }
  if (!items.length) {
    items.push({
      id: "act-measure",
      title: `Collect more AI answers for ${ctx.s.project.domain}`,
      rationale: "There is not enough completed measurement to recommend a content change yet. Run tracked prompts first.",
      effort: "Small",
      confidence: "High — no measured baseline available",
      evidenceIds: [ev.id],
    });
  }
  return { items: items.slice(0, 4), analysis, scan, own, evidence };
}

type Spec = {
  description: string;
  input: z.ZodType;
  run(ctx: ToolContext, input: never): Promise<ToolOutput>;
};
const spec = <T extends z.ZodType>(
  description: string,
  input: T,
  run: (ctx: ToolContext, input: z.infer<T>) => Promise<ToolOutput>,
): Spec => ({ description, input, run: run as Spec["run"] });

export const tools: Record<ToolName, Spec> = {
  get_brand_visibility: spec(
    "Measure the brand's AI visibility, citation rate, recommendation rate, share of voice and average position for 7, 30 or 90 days.",
    daysOnly,
    async (ctx, input) => {
      const { analysis, summary, ev } = await visibilityTool(ctx, input.days);
      return {
        summary,
        data: {
          days: input.days,
          from: analysis.from,
          to: analysis.to,
          summary: analysis.summary,
          own: analysis.brands.find((b) => b.own),
        },
        evidence: [ev],
        cards: [
          metricsCard("card-metrics", "Measured AI visibility", analysis, [ev.id]),
          trendCard("card-trend", "Visibility over time", analysis, [ev.id]),
        ],
      };
    },
  ),
  compare_visibility_periods: spec(
    "Compare the latest visibility window against the immediately preceding window.",
    daysOnly,
    async (ctx, input) => {
      const { analysis, ev } = await visibilityTool(ctx, input.days);
      const s = analysis.summary;
      const summary = s.visibility.delta === null
        ? `Visibility change could not be measured against the previous ${input.days} days: one or both periods lack comparable visibility observations. Current visibility: ${percent(s.visibility.value)}.`
        : `Compared with the previous ${input.days} days: visibility ${signed(s.visibility.delta)} (now ${percent(s.visibility.value)}, previously ${percent(s.visibility.previous)}), citation rate ${signed(s.citationRate.delta)}, recommendation rate ${signed(s.recommendationRate.delta)}, share of voice ${signed(s.shareOfVoice.delta)}.`;
      return {
        summary,
        data: { days: input.days, from: analysis.from, to: analysis.to, summary: s },
        evidence: [{ ...ev, summary }],
        cards: [
          metricsCard("card-comparison-metrics", `Change vs previous ${input.days} days`, analysis, [ev.id]),
        ],
      };
    },
  ),
  analyze_competitors: spec(
    "Compare tracked competitors with the brand on visibility, mentions, share of voice and average position.",
    daysOnly,
    async (ctx, input) => {
      const { analysis, ev } = await visibilityTool(ctx, input.days);
      const summary = `Competitor comparison over ${input.days} days: ` + analysis.brands.map((b) => `${b.name} ${percent(b.visibility)} (${b.mentions} mentions${b.position === null ? "" : `, avg position ${b.position.toFixed(2)}`})`).join("; ") + ".";
      return {
        summary,
        data: { days: input.days, from: analysis.from, to: analysis.to, brands: analysis.brands, prompts: analysis.prompts },
        evidence: [{ ...ev, summary }],
        cards: [comparisonCard("card-competitors", "Competitor visibility", analysis, [ev.id])],
      };
    },
  ),
  analyze_citation_sources: spec(
    "Break down which third-party and first-party sources AI answers cite.",
    z.strictObject({
      days,
      limit: z.number().int().min(1).max(12).default(8),
    }),
    async (ctx, input) => {
      const analysis = await analyzed(ctx, input.days);
      const sources = analysis.sources.slice(0, input.limit);
      const ownDomain = ctx.s.project.domain;
      const ownCited = sources.filter((s) => s.domain === ownDomain || s.domain.endsWith("." + ownDomain)).reduce((n, s) => n + s.answers, 0);
      const summary = `Top cited sources over ${input.days} days across ${analysis.summary.citationSamples} answers with citation coverage: ` + (sources.length ? sources.map((s) => `${s.domain} (${s.type}, ${s.answers} answers, ${s.citations} citations)`).join("; ") : "no citation data recorded") + `. First-party source appearances in the top list: ${ownCited}.`;
      const ev = await snapshotEvidence(ctx, "citation_snapshot", `Citation sources (${input.days} days)`, summary, analysis);
      return {
        summary,
        data: { days: input.days, from: analysis.from, to: analysis.to, sources, pages: analysis.pages.slice(0, input.limit), firstPartyCitedAnswers: ownCited },
        evidence: [ev],
        cards: [
          {
            id: "card-sources",
            kind: "breakdown",
            title: "Where AI answers cite",
            period: periodOf(analysis),
            evidenceIds: [ev.id],
            rows: sources.map((s) => ({
              label: s.domain,
              value: s.answers,
              detail: `${s.type.replace("_", " ")} · ${s.citations} citations · ${s.competitorOnlyAnswers} competitor-only answers · ${percent(s.usage)} usage`,
            })),
            note: `Answers citing each source during ${analysis.from} to ${analysis.to}.`,
          },
        ],
      };
    },
  ),
  identify_citation_gaps: spec(
    "Find prompts where competitors are visible without the brand and where recommendations lack first-party citations.",
    daysOnly,
    async (ctx, input) => {
      const { analysis, ev } = await visibilityTool(ctx, input.days);
      const gaps = analysis.prompts
        .filter((p) => p.competitorGap)
        .sort((a, b) => b.competitorGap!.missingAnswers - a.competitorGap!.missingAnswers)
        .slice(0, 10);
      const summary = `Found ${gaps.length} prompt${gaps.length === 1 ? "" : "s"} where a tracked competitor appears without ${ctx.s.project.domain}. Also, ${analysis.summary.recommendedWithoutFirstPartyCitation} of ${analysis.summary.recommendedWithCitationCoverage} recommended answers with citation coverage lacked a first-party citation.`;
      return {
        summary,
        data: { days: input.days, from: analysis.from, to: analysis.to, gaps, summary: analysis.summary },
        evidence: [{ ...ev, summary }],
        cards: [
          {
            id: "card-gaps",
            kind: "breakdown",
            title: "Prompt coverage gaps",
            period: periodOf(analysis),
            evidenceIds: [ev.id],
            rows: gaps.length
              ? gaps.map((p) => ({
                  label: p.prompt,
                  value: p.competitorGap!.missingAnswers,
                  detail: `${p.competitorGap!.name} (${p.competitorGap!.domain}) appears; ${ctx.s.project.domain} does not · your visibility ${percent(p.visibility)}`,
                }))
              : [{ label: "No competitor-only prompt gaps found", value: 0, detail: "No tracked prompt showed a competitor without your brand in this window." }],
            note: "Missing answers count sampled answers in which the competitor appeared and your brand did not.",
          },
        ],
      };
    },
  ),
  get_keyword_performance: spec(
    "Summarize organic search keyword position movements from dated imports.",
    z.strictObject({}),
    async (ctx) => {
      const imports = await ctx.s.list<ImportSnapshot>("keywords", 4);
      const changes = keywordChanges(imports).slice(0, 10);
      const summary = changes.length
        ? `Keyword movement: ` + changes.map((c) => `"${c.query}" moved from position ${c.previousPosition} (${c.previousDate}) to ${c.position} (${c.date})`).join("; ") + "."
        : "No dated keyword imports are available to compare positions. Import two dated Search Console ranges to measure movement.";
      const ev = imports[0]
        ? evidenceFrom(imports[0], summary)
        : await ctx.evidence("keyword_snapshot", "Keyword performance", summary, { changes });
      return {
        summary,
        data: { changes, imports: imports.map((i) => ({ id: i.id, summary: i.body.summary, observed_at: i.observed_at })) },
        evidence: imports.length ? imports.slice(0, 2).map((i) => evidenceFrom(i, summary)) : [ev],
        cards: [
          {
            id: "card-keywords",
            kind: "breakdown",
            title: "Search keyword movement",
            evidenceIds: [ev.id],
            rows: changes.length
              ? changes.map((c) => ({
                  label: c.query,
                  value: c.position,
                  detail: `Was #${c.previousPosition} on ${c.previousDate}; now #${c.position} on ${c.date} (${c.position - c.previousPosition <= 0 ? "improved" : "declined"} ${Math.abs(c.position - c.previousPosition)}).`,
                }))
              : [{ label: "No dated keyword comparison", value: 0, detail: "Import keyword data for two dated windows to see movement." }],
            note: "Positions are compared only for the same query on two explicitly dated observations.",
          },
        ],
      };
    },
  ),
  get_site_audit: spec(
    "Read the latest completed site audit and summarize crawl, metadata and page-structure issues.",
    z.strictObject({}),
    async (ctx) => {
      const scan = await latestScan(ctx, "scan");
      if (!scan) throw new ApiError(409, "audit_needed", "No completed site audit is available yet.");
      const issues = auditIssues(scan);
      const summary = `Latest site audit (${new Date(scan.observed_at).toISOString().slice(0, 10)}): ${scan.body.summary} Audited ${scan.body.pages.length} pages. Most common issues: ${issues.slice(0, 5).map((i) => `${i.issue} (${i.pages} pages)`).join("; ") || "none recorded"}.`;
      const ev = evidenceFrom(scan, summary);
      return {
        summary,
        data: { id: scan.id, observedAt: scan.observed_at, summary: scan.body.summary, pageCount: scan.body.pages.length, issues, pages: scan.body.pages.slice(0, 20) },
        evidence: [ev],
        cards: [
          {
            id: "card-audit",
            kind: "breakdown",
            title: "Site audit issues",
            evidenceIds: [ev.id],
            rows: issues.length
              ? issues.slice(0, 10).map((i) => ({ label: i.issue, value: i.pages, detail: `Examples: ${i.examples.join(", ")}` }))
              : [{ label: "No issues recorded", value: 0, detail: `${scan.body.pages.length} audited pages had no recorded issues.` }],
            note: `Based on ${scan.body.pages.length} audited pages in the latest completed scan.`,
          },
        ],
      };
    },
  ),
  audit_competitor: spec(
    "Request a fresh site audit for one tracked competitor. Requires human approval before any external capture runs.",
    z.strictObject({ domain: z.string().min(1).max(253) }),
    async (ctx, input) => {
      if (!ctx.s.project.competitors.includes(input.domain))
        throw new ApiError(400, "untracked_domain", "Select a tracked competitor.");
      const existing = (await ctx.s.list<AuditSnapshot>("rival_scan", 10)).filter((r) => r.title.endsWith(input.domain));
      const approval = ctx.approval(
        "audit_competitor",
        `Audit competitor site: ${input.domain}`,
        `Run a fresh site audit for ${input.domain}. This needs your approval before the audit is queued.`,
        { domain: input.domain },
      );
      const summary = `Prepared an approval request to audit ${input.domain}. ${existing.length} previous competitor audit record${existing.length === 1 ? "" : "s"} exist for context.`;
      const ev = existing[0]
        ? evidenceFrom(existing[0], summary)
        : undefined;
      return {
        summary,
        data: { domain: input.domain, existingScans: existing.length, approvalId: approval.id },
        evidence: ev ? [ev] : undefined,
        cards: [
          {
            id: "card-approval-" + approval.id,
            kind: "approval",
            title: approval.title,
            evidenceIds: ev ? [ev.id] : [],
            approvalId: approval.id,
            action: approval.action,
            description: approval.description,
            status: approval.status,
          },
        ],
      };
    },
  ),
  recall_business_experience: spec(
    "Recall relevant confirmed business context, constraints, past decisions and experiment outcomes from project memory.",
    z.strictObject({ query: z.string().trim().min(3).max(600) }),
    async (ctx, input) => {
      const result = await ctx.recall(input.query);
      const summary = result.available
        ? result.units.length
          ? `Recalled ${result.units.length} verified historical item${result.units.length === 1 ? "" : "s"} from project memory: ${result.units.slice(0, 4).map((u) => `${u.category.replaceAll("_", " ")}: ${u.text.slice(0, 160)}`).join(" | ")}.`
          : "No matching historical items were found in project memory."
        : "Historical project memory was unavailable for this investigation.";
      return {
        summary,
        data: { available: result.available, count: result.units.length, units: result.units },
        memories: result.units.slice(0, 12),
      };
    },
  ),
  find_previous_experiments: spec(
    "List previous experiments, their status, measurement criteria and recorded outcomes.",
    z.strictObject({}),
    async (ctx) => {
      const experiments = await ctx.s.list<Experiment>("experiment", 20);
      const summary = experiments.length
        ? `Experiment history (${experiments.length}): ` + experiments.slice(0, 8).map((e) => `${e.title} — ${e.status}${e.body.outcome ? `, ${e.body.outcome.classification}${e.body.outcome.simulated ? " (simulated)" : ""}` : ""}`).join("; ") + "."
        : "No previous experiments are recorded for this workspace.";
      return {
        summary,
        data: { experiments: experiments.map((e) => ({ id: e.id, title: e.title, status: e.status, body: e.body, observed_at: e.observed_at })) },
        evidence: experiments.slice(0, 5).map((e) => evidenceFrom(e, `${e.title} (${e.status})${e.body.outcome ? `: ${e.body.outcome.classification}. ${e.body.outcome.observed}` : ""}`)),
        cards: [
          {
            id: "card-experiments",
            kind: "findings",
            title: "Previous experiments",
            evidenceIds: experiments.slice(0, 5).map((e) => e.id),
            items: experiments.length
              ? experiments.slice(0, 5).map((e) => ({
                  title: `${e.title} · ${e.status}`,
                  detail: e.body.outcome
                    ? `${e.body.outcome.classification}: ${e.body.outcome.observed} Confounders: ${e.body.outcome.confounders}`
                    : `Hypothesis: ${e.body.hypothesis} Criteria: ${e.body.criteria} (${e.body.days} days)`,
                  severity: e.body.outcome?.classification === "unsuccessful" ? "medium" : "low",
                  evidenceIds: [e.id],
                }))
              : [{ title: "No experiments recorded", detail: "There is no experiment history to compare against.", severity: "low", evidenceIds: [] }],
          },
        ],
      };
    },
  ),
  generate_action_plan: spec(
    "Build a ranked, evidence-backed action plan from current visibility, audit, citation and experiment data.",
    z.strictObject({}),
    async (ctx) => {
      const plan = await actionCandidates(ctx);
      const evidenceIds = plan.evidence.map((e) => e.id);
      const summary = `Generated ${plan.items.length} prioritized action${plan.items.length === 1 ? "" : "s"}: ${plan.items.map((a) => a.title).join("; ")}.`;
      return {
        summary,
        data: { items: plan.items },
        evidence: plan.evidence,
        cards: [
          {
            id: "card-actions",
            kind: "actions",
            title: "Recommended actions",
            evidenceIds,
            items: plan.items,
          },
        ],
      };
    },
  ),
  propose_experiment: spec(
    "Propose a measurable experiment with baseline, change, direction, criteria and window. Requires human approval before it enters the experiment log.",
    proposal,
    async (ctx, input) => {
      const p = proposal.parse(input);
      const approval = ctx.approval(
        "propose_experiment",
        `Approve experiment: ${p.title}`,
        `${p.change} on ${p.targetPage}. Measure ${p.direction} against "${p.baseline}" using criteria: ${p.criteria} (${p.days} days).`,
        { experiment: p },
      );
      const summary = `Prepared an approval request for the experiment "${p.title}": ${p.hypothesis} Change ${p.change} on ${p.targetPage}; baseline ${p.baseline}; direction ${p.direction}; criteria ${p.criteria}; ${p.days} days.`;
      return {
        summary,
        data: { proposal: p, approvalId: approval.id },
        cards: [
          {
            id: "card-approval-" + approval.id,
            kind: "approval",
            title: approval.title,
            evidenceIds: [],
            approvalId: approval.id,
            action: approval.action,
            description: approval.description,
            status: approval.status,
          },
          {
            id: "card-experiment-proposal",
            kind: "experiment",
            title: p.title,
            evidenceIds: [],
            experimentId: null,
            body: p,
            status: "proposed",
            note: "Approval is required before this experiment can be tracked.",
          },
        ],
      };
    },
  ),
  evaluate_experiment: spec(
    "Check an experiment's status, criteria and recorded outcome.",
    z.strictObject({ experimentId: z.uuid() }),
    async (ctx, input) => {
      const e = await ctx.s.get<Experiment>("experiment", input.experimentId);
      const outcome = e.body.outcome;
      const summary = `Experiment "${e.title}" is ${e.status}. ${outcome ? `Outcome: ${outcome.classification}${outcome.simulated ? " (simulated)" : ""}. ${outcome.observed} Confounders: ${outcome.confounders}` : `Criteria not yet recorded: ${e.body.criteria}. Evaluation window ${e.body.days} days.`}`;
      return {
        summary,
        data: { id: e.id, status: e.status, body: e.body },
        evidence: [evidenceFrom(e, summary)],
        cards: [
          {
            id: "card-experiment-evaluation",
            kind: "findings",
            title: `Experiment: ${e.title}`,
            evidenceIds: [e.id],
            items: [
              {
                title: outcome ? `${outcome.classification}${outcome.simulated ? " (simulated)" : ""}` : `Status: ${e.status}`,
                detail: outcome ? `${outcome.observed} Confounders: ${outcome.confounders}. Before/after results do not establish causality.` : `Baseline: ${e.body.baseline}. Criteria: ${e.body.criteria}.`,
                severity: outcome?.classification === "unsuccessful" ? "medium" : "low",
                evidenceIds: [e.id],
              },
            ],
          },
        ],
      };
    },
  ),
  record_user_feedback: spec(
    "Record explicit user feedback or a decision about an investigation. Requires confirmation of the feedback text.",
    z.strictObject({
      feedback: z.string().trim().min(3).max(600),
      decision: z.enum(["approved", "rejected"]).optional(),
    }),
    async (ctx, input) => {
      const approval = ctx.approval(
        "record_user_feedback",
        "Confirm feedback for project memory",
        `${input.decision ? `Decision: ${input.decision}. ` : ""}${input.feedback}`,
        { feedback: input.feedback, decision: input.decision },
      );
      const summary = "Prepared a confirmation request to store the supplied feedback in project memory.";
      return {
        summary,
        data: { approvalId: approval.id },
        cards: [
          {
            id: "card-approval-" + approval.id,
            kind: "approval",
            title: approval.title,
            evidenceIds: [],
            approvalId: approval.id,
            action: approval.action,
            description: approval.description,
            status: approval.status,
          },
        ],
      };
    },
  ),
};
export const toolCatalog = toolNames.map((name) => ({
  name,
  description: tools[name].description,
}));
export async function runTool(
  name: ToolName,
  raw: unknown,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const input = tools[name].input.parse(raw ?? {});
  return tools[name].run(ctx, input as never);
}
export { platformLabel, number, percent, signed, evidenceFrom, auditIssues };
