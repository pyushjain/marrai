import { randomUUID } from "node:crypto";
import {
  investigationLayout,
  investigationResult,
  toolNames,
  type Evidence,
  type InvestigationApproval,
  type InvestigationCard,
  type InvestigationEvent,
  type InvestigationResult,
  type MemoryUnit,
  type ToolName,
} from "@marrai/contracts";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import {
  investigationProvider,
  type InvestigationProvider,
  type InvestigationUsage,
} from "../providers/reasoning.ts";
import { groundedRecall } from "./strategy.ts";
import {
  toolCatalog,
  runTool,
  type ToolContext,
  type ToolOutput,
} from "./tools.ts";

const friendly: Record<ToolName, string> = {
  get_brand_visibility: "Measured AI visibility",
  compare_visibility_periods: "Compared against the previous period",
  analyze_competitors: "Compared tracked competitors",
  analyze_citation_sources: "Analyzed citation sources",
  identify_citation_gaps: "Identified prompt coverage gaps",
  get_keyword_performance: "Checked keyword movements",
  get_site_audit: "Reviewed the latest site audit",
  audit_competitor: "Prepared a competitor audit request",
  recall_business_experience: "Recalled confirmed business context",
  find_previous_experiments: "Reviewed previous experiments",
  generate_action_plan: "Prioritized recommended actions",
  propose_experiment: "Prepared an experiment proposal",
  evaluate_experiment: "Evaluated experiment status",
  record_user_feedback: "Prepared a feedback confirmation",
};
const memoryCodes = [
  "not_configured",
  "authentication_failed",
  "quota_or_rate_limited",
  "temporarily_unavailable",
  "unsupported_capability",
];
const toolTimeout = (name: ToolName) =>
  name === "recall_business_experience" ? 20000 : 5000;

export function fallbackPlan(task: string) {
  const steps: { tool: ToolName; input: Record<string, unknown>; purpose: string }[] = [
    {
      tool: "get_brand_visibility",
      input: { days: 30 },
      purpose: "Establish the current measured baseline.",
    },
  ];
  const add = (tool: ToolName, input: Record<string, unknown>, purpose: string) => {
    if (steps.length < 5 && !steps.some((s) => s.tool === tool))
      steps.push({ tool, input, purpose });
  };
  if (/change|trend|month|week|period|compare|since|improv|declin|drop|gain/i.test(task))
    add("compare_visibility_periods", { days: 30 }, "Compare with the preceding period.");
  if (/competitor|rival|outrank|versus|\bvs\b|against/i.test(task))
    add("analyze_competitors", { days: 30 }, "Compare tracked competitors.");
  if (/citation|source|cite|link|reference/i.test(task))
    add("analyze_citation_sources", { days: 30 }, "See which sources answers cite.");
  if (/gap|missing|prompt|question|absent|lose|losing/i.test(task))
    add("identify_citation_gaps", { days: 30 }, "Find prompts where competitors appear without you.");
  if (/keyword|search console|organic/i.test(task))
    add("get_keyword_performance", {}, "Review keyword position movement.");
  if (/audit|site|technical|page|index|crawl/i.test(task))
    add("get_site_audit", {}, "Review the latest site audit.");
  if (/memory|history|previous|learn|constraint|budget|past|decision|experiment|earlier/i.test(task))
    add(
      "recall_business_experience",
      { query: task.slice(0, 500) },
      "Recall relevant confirmed context and history.",
    );
  return {
    title: task.length > 90 ? task.slice(0, 90).trimEnd() + "…" : task,
    steps,
  };
}
async function timeout<T>(ms: number, label: string, work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new ApiError(
                504,
                "tool_timeout",
                `${label} took too long and was skipped.`,
              ),
            ),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export async function investigateTask(
  s: Store,
  task: string,
  ai: InvestigationProvider = investigationProvider,
  recall: (s: Store, query: string) => Promise<MemoryUnit[]> = groundedRecall,
): Promise<InvestigationResult> {
  const started = Date.now();
  const events: InvestigationEvent[] = [];
  const evidence = new Map<string, Evidence>();
  const memories: MemoryUnit[] = [];
  const approvals: InvestigationApproval[] = [];
  const cards: InvestigationCard[] = [];
  const at = () => new Date().toISOString();
  const event = (
    kind: InvestigationEvent["kind"],
    label: string,
    detail?: string,
  ) => events.push({ at: at(), kind, label, ...(detail ? { detail } : {}) });
  event("started", "Started investigation", `Question: ${task}`);

  const history = (await s.list<InvestigationResult>("investigation", 5))
    .filter((r) => r.status === "completed")
    .map((r) => ({ title: r.title, summary: r.body.summary.slice(0, 400) }));
  const planInput = {
    domain: s.project.domain,
    task,
    profile: s.project.profile as Record<string, unknown>,
    tools: toolCatalog,
    history,
  };
  let planned: Awaited<ReturnType<InvestigationProvider["plan"]>>;
  try {
    planned = await ai.plan(planInput);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Validation failures from the model plan use the deterministic router.
    planned = {
      plan: fallbackPlan(task),
      provider: "router",
      model: "deterministic",
      usage: {},
    };
  }
  let plan = planned.plan;
  if (
    !plan ||
    !Array.isArray(plan.steps) ||
    !plan.steps.length ||
    plan.steps.some(
      (step) =>
        !toolNames.includes(step.tool as ToolName) ||
        !step.input ||
        typeof step.input !== "object",
    )
  ) {
    plan = fallbackPlan(task);
    planned = { ...planned, plan };
  }
  let memoryUsed = false;
  let memoryRecall: InvestigationResult["memoryRecall"] = "not_requested";
  const ctx: ToolContext = {
    s,
    now: new Date(),
    approvals,
    approval(action, title, description, payload) {
      const approval: InvestigationApproval = {
        id: randomUUID(),
        action,
        title,
        description,
        payload,
        status: "pending",
        createdAt: at(),
      };
      approvals.push(approval);
      event("approval", `Approval needed: ${title}`, description);
      return approval;
    },
    async evidence(kind, title, summary, body, origin) {
      const row = await s.add({
        kind,
        title,
        body: { ...body, summary },
        origin: origin ?? (s.project.demo ? "synthetic" : "live"),
        provider: "Marrai analytics",
        key: `${s.project.id}:${kind}:${summary}`,
      });
      const e: Evidence = {
        id: row.id,
        kind: row.kind,
        title: row.title,
        summary,
        at: new Date(row.observed_at).toISOString(),
        origin: row.origin,
      };
      evidence.set(e.id, e);
      return e;
    },
    async recall(query) {
      try {
        const units = await recall(s, query);
        return { units, available: true };
      } catch (error) {
        if (error instanceof ApiError && memoryCodes.includes(error.code))
          return { units: [], available: false };
        throw error;
      }
    },
  };
  const results: {
    tool: string;
    summary: string;
    data: Record<string, unknown>;
  }[] = [];
  const seen = new Set<string>();
  const steps = plan.steps.slice(0, 8);
  const ensureActionPlan = !steps.some(
    (step) => step.tool === "generate_action_plan",
  );
  const ordered = ensureActionPlan
    ? [
        ...steps,
        {
          tool: "generate_action_plan" as ToolName,
          input: {},
          purpose: "Build a prioritized action plan from the collected evidence.",
        },
      ]
    : steps;
  for (const [index, step] of ordered.entries()) {
    const name = step.tool as ToolName;
    const key = `${name}:${JSON.stringify(step.input ?? {})}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const output: ToolOutput = await timeout(
        toolTimeout(name),
        friendly[name],
        runTool(name, step.input, ctx),
      );
      results.push({ tool: name, summary: output.summary, data: output.data });
      for (const e of output.evidence ?? []) evidence.set(e.id, e);
      if (output.memories?.length) {
        const known = new Set(memories.map((m) => m.id));
        for (const m of output.memories)
          if (!known.has(m.id)) {
            memories.push(m);
            known.add(m.id);
          }
        memoryUsed = true;
      }
      if (name === "recall_business_experience") {
        if (output.memories?.length) memoryRecall = "retrieved";
        else if (memoryRecall !== "retrieved") {
          if (output.data.available === true) memoryRecall = "no_matches";
          else if (memoryRecall !== "no_matches") memoryRecall = "unavailable";
        }
      }
      event("tool", name === "recall_business_experience" ? "Checked for relevant past experience" : friendly[name], output.summary.slice(0, 600));
      for (const card of output.cards ?? []) {
        if (cards.some((c) => c.id === card.id)) {
          cards.push({ ...card, id: `${card.id}-${index}` });
        } else cards.push(card);
      }
    } catch (error) {
      if (name === "recall_business_experience" && memoryRecall === "not_requested") memoryRecall = "unavailable";
      events.push({
        at: at(),
        kind: "tool",
        label: friendly[name],
        detail:
          error instanceof ApiError
            ? error.message
            : "This analysis could not be completed and was skipped.",
      });
    }
  }
  if (!results.length)
    throw new ApiError(
      502,
      "investigation_empty",
      "No project evidence could be analyzed for this question. Try again or broaden the question.",
    );
  const evidenceList = [...evidence.values()].slice(0, 40);
  if (memories.length > 20) memories.length = 20;
  const synthesis = await ai.synthesize({
    domain: s.project.domain,
    task,
    planTitle: plan.title,
    toolResults: results,
    evidence: evidenceList,
    memories,
  });
  const allowed = new Set([
    ...evidenceList.map((e) => e.id),
    ...memories.map((m) => m.sourceId),
  ]);
  const refs = [
    ...synthesis.synthesis.evidenceIds,
    ...synthesis.synthesis.findings.flatMap((f) => f.evidenceIds),
  ];
  if (refs.some((id) => !allowed.has(id)))
    throw new ApiError(
      502,
      "invalid_evidence",
      "The investigation cited an unavailable source. Run it again.",
    );
  if (allowed.size && !refs.length)
    throw new ApiError(
      502,
      "invalid_evidence",
      "The investigation did not cite available project evidence. Run it again.",
    );
  const summaryCard: InvestigationCard = {
    id: "card-summary",
    kind: "summary",
    title: plan.title,
    text: synthesis.synthesis.summary,
    highlights: synthesis.synthesis.highlights,
    evidenceIds: [...new Set(synthesis.synthesis.evidenceIds)],
  };
  const synthesisCards: InvestigationCard[] = [summaryCard];
  if (synthesis.synthesis.findings.length)
    synthesisCards.push({
      id: "card-findings",
      kind: "findings",
      title: "Key findings",
      evidenceIds: [
        ...new Set(
          synthesis.synthesis.findings.flatMap((f) => f.evidenceIds),
        ),
      ],
      items: synthesis.synthesis.findings.map((f) => ({
        title: f.title,
        detail: f.detail,
        severity: f.severity,
        evidenceIds: f.evidenceIds,
      })),
    });
  if (synthesis.synthesis.brief)
    synthesisCards.push({
      id: "card-brief",
      kind: "brief",
      title: "Content brief",
      evidenceIds: [...new Set(synthesis.synthesis.evidenceIds)],
      ...synthesis.synthesis.brief,
    });
  const allCards = [...synthesisCards, ...cards].slice(0, 24);
  const followUps = (
    synthesis.synthesis.followUps.length
      ? synthesis.synthesis.followUps
      : [
          "Compare this with the previous period",
          "Which competitor is gaining visibility?",
          "What should we do next?",
        ]
  ).slice(0, 4);
  const usage = (u: InvestigationUsage[]) => ({
    inputTokens: u.reduce((n, x) => n + (x.inputTokens ?? 0), 0) || undefined,
    outputTokens: u.reduce((n, x) => n + (x.outputTokens ?? 0), 0) || undefined,
    reasoningTokens:
      u.reduce((n, x) => n + (x.reasoningTokens ?? 0), 0) || undefined,
  });
  event("completed", "Investigation ready", `${allCards.length} result cards`);
  const result: InvestigationResult = investigationResult.parse({
    task,
    title: plan.title,
    summary: synthesis.synthesis.summary,
    highlights: synthesis.synthesis.highlights,
    cards: allCards,
    events,
    evidence: evidenceList,
    memories,
    approvals,
    followUps,
    layout: { order: [], collapsed: [], pinned: ["card-summary"] },
    provider: synthesis.provider,
    model: synthesis.model,
    usage: usage([planned.usage, synthesis.usage]),
    latencyMs: Date.now() - started,
    modelCalls: planned.provider === "router" ? 1 : 2,
    memoryUsed,
    memoryRecall,
  });
  return result;
}
export function layoutOf(body: InvestigationResult) {
  return investigationLayout.parse(body.layout ?? {});
}
export async function updateApprovalCard(
  body: InvestigationResult,
  approvalId: string,
  status: InvestigationApproval["status"],
  resultId?: string,
) {
  const approvals = body.approvals.map((a) =>
    a.id === approvalId
      ? {
          ...a,
          status,
          decidedAt: new Date().toISOString(),
          ...(resultId ? { resultId } : {}),
        }
      : a,
  );
  const cards = body.cards.map((card) =>
    card.kind === "approval" && card.approvalId === approvalId
      ? { ...card, status }
      : card,
  );
  return { ...body, approvals, cards };
}
export async function investigationSuggestions(s: Store) {
  const [visibility, scans, experiments] = await Promise.all([
    s.db
      .query<{ n: number }>("select count(*)::int as n from marrai.visibility_responses where project_id=$1 and status='completed'", [s.project.id])
      .then((r) => r.rows[0]?.n ?? 0),
    s.list("scan", 1),
    s.list("experiment", 10),
  ]);
  const suggestions: {
    id: string;
    title: string;
    prompt: string;
    reason: string;
  }[] = [];
  if (visibility)
    suggestions.push({
      id: "suggestion-visibility",
      title: "Summarize AI visibility this month",
      prompt: `How is ${s.project.domain} performing in AI search over the last 30 days, and what changed?`,
      reason: "Based on your completed AI answers",
    });
  if ((await s.list("rival_scan", 1)).length || visibility)
    suggestions.push({
      id: "suggestion-competitors",
      title: "Compare against competitors",
      prompt: "How do we compare with tracked competitors, and where are we losing?",
      reason: "Tracked brands and competitor scans",
    });
  const scan = scans[0];
  if (scan?.status === "completed")
    suggestions.push({
      id: "suggestion-audit",
      title: "Turn the latest audit into actions",
      prompt: "What should we fix from our latest site audit, and what should we test next?",
      reason: `Audit from ${new Date(scan.observed_at).toISOString().slice(0, 10)}`,
    });
  const active = experiments.find((e) => !["completed", "cancelled"].includes(e.status));
  if (active)
    suggestions.push({
      id: "suggestion-experiment",
      title: `Review experiment: ${active.title}`,
      prompt: `Evaluate our experiment "${active.title}" and recommend the next step.`,
      reason: `Experiment is ${active.status}`,
    });
  if (suggestions.length < 4)
    suggestions.push({
      id: "suggestion-citations",
      title: "Find citation gaps",
      prompt: "Which prompts have competitor-only visibility or lack first-party citations?",
      reason: "Citation and prompt coverage",
    });
  return suggestions.slice(0, 4);
}
