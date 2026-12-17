import { randomUUID } from "node:crypto";
import {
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
  type ConversationMessage,
} from "../providers/reasoning.ts";
import { groundedRecall } from "./strategy.ts";
import { hash } from "./learning.ts";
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
  generate_action_plan: "Prioritized recommended actions",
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

export function fallbackPlan(task: string, memoryEnabled = true) {
  const steps: {
    tool: ToolName;
    input: Record<string, unknown>;
    purpose: string;
  }[] = [];
  const add = (
    tool: ToolName,
    input: Record<string, unknown>,
    purpose: string,
  ) => {
    if (steps.length < 5 && !steps.some((s) => s.tool === tool))
      steps.push({ tool, input, purpose });
  };
  if (/visibility|share of voice|recommendation rate/i.test(task))
    add("get_brand_visibility", { days: 30 }, "Measure current visibility.");
  if (
    /change|trend|month|week|period|compare|since|improv|declin|drop|gain/i.test(
      task,
    )
  )
    add(
      "compare_visibility_periods",
      { days: 30 },
      "Compare with the preceding period.",
    );
  if (/competitor|rival|outrank|versus|\bvs\b|against/i.test(task))
    add("analyze_competitors", { days: 30 }, "Compare tracked competitors.");
  if (/citation|source|cite|link|reference/i.test(task))
    add(
      "analyze_citation_sources",
      { days: 30 },
      "See which sources answers cite.",
    );
  if (/gap|missing|prompt|question|absent|lose|losing/i.test(task))
    add(
      "identify_citation_gaps",
      { days: 30 },
      "Find prompts where competitors appear without you.",
    );
  if (/keyword|search console|organic/i.test(task))
    add("get_keyword_performance", {}, "Review keyword position movement.");
  if (/audit|site|technical|page|index|crawl/i.test(task))
    add("get_site_audit", {}, "Review the latest site audit.");
  if (/action plan|prioritize|recommendations|next steps/i.test(task))
    add(
      "generate_action_plan",
      {},
      "Prioritize actions backed by project evidence.",
    );
  if (
    memoryEnabled &&
    /memory|history|previous|learn|constraint|budget|past|decision|earlier/i.test(
      task,
    )
  )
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
export function toolContext(
  s: Store,
  evidence: Map<string, Evidence>,
  approvals: InvestigationApproval[],
  recall = groundedRecall,
  onApproval?: (title: string, description: string) => void,
): ToolContext {
  return {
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
        createdAt: new Date().toISOString(),
      };
      approvals.push(approval);
      onApproval?.(title, description);
      return approval;
    },
    async evidence(kind, title, summary, body, origin) {
      const row = await s.add({
        kind,
        title,
        body: { ...body, summary },
        origin: origin ?? (s.project.demo ? "synthetic" : "live"),
        provider: "Marrai analytics",
        key: hash({ kind, summary, body }),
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
}
export function executeTool(name: ToolName, input: unknown, ctx: ToolContext) {
  return timeout(toolTimeout(name), friendly[name], runTool(name, input, ctx));
}

export async function investigateTask(
  s: Store,
  task: string,
  ai: InvestigationProvider = investigationProvider,
  recall: (s: Store, query: string) => Promise<MemoryUnit[]> = groundedRecall,
  parentId?: string,
  transcript?: ConversationMessage[],
  memoryEnabled = true,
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
  event(
    "started",
    "Started investigation",
    `Question: ${task}${memoryEnabled ? "" : " (Memory OFF)"}`,
  );

  const history = (await s.list<InvestigationResult>("investigation", 5))
    .filter((r) => r.status === "completed")
    .map((r) => ({ title: r.title, summary: r.body.summary.slice(0, 400) }));
  const parent = parentId
    ? await s.get<InvestigationResult>("investigation", parentId)
    : undefined;
  const conversation = parent && {
    question: parent.body.task,
    summary: parent.body.summary.slice(0, 1200),
  };
  const allowedTools = memoryEnabled
    ? toolCatalog
    : toolCatalog.filter(
        (t) =>
          t.name !== "recall_business_experience" &&
          t.name !== "record_user_feedback",
      );
  const planInput = {
    domain: s.project.domain,
    task,
    profile: s.project.profile as Record<string, unknown>,
    tools: allowedTools,
    history,
    conversation,
    transcript,
    memoryEnabled,
  };
  let planned: Awaited<ReturnType<InvestigationProvider["plan"]>>;
  try {
    planned = await ai.plan(planInput);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Validation failures from the model plan use the deterministic router.
    planned = {
      plan: fallbackPlan(task, memoryEnabled),
      provider: "router",
      model: "deterministic",
      usage: {},
    };
  }
  let plan = planned.plan;
  if (
    !plan ||
    !Array.isArray(plan.steps) ||
    plan.steps.some(
      (step) =>
        !toolNames.includes(step.tool as ToolName) ||
        (!memoryEnabled &&
          (step.tool === "recall_business_experience" ||
            step.tool === "record_user_feedback")) ||
        !step.input ||
        typeof step.input !== "object",
    )
  ) {
    plan = fallbackPlan(task, memoryEnabled);
    planned = { ...planned, plan };
  }
  let memoryUsed = false;
  let memoryRecall: InvestigationResult["memoryRecall"] = memoryEnabled
    ? "not_requested"
    : "disabled";
  const effectiveRecall = memoryEnabled ? recall : async () => [];
  const ctx = toolContext(
    s,
    evidence,
    approvals,
    effectiveRecall,
    (title, description) =>
      event("approval", `Approval needed: ${title}`, description),
  );
  const results: {
    tool: string;
    summary: string;
    data: Record<string, unknown>;
  }[] = [];
  const seen = new Set<string>();
  for (const [index, step] of plan.steps.slice(0, 8).entries()) {
    const name = step.tool as ToolName;
    if (
      !memoryEnabled &&
      (name === "recall_business_experience" || name === "record_user_feedback")
    )
      continue;
    const key = `${name}:${JSON.stringify(step.input ?? {})}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const output: ToolOutput = await executeTool(name, step.input, ctx);
      results.push({ tool: name, summary: output.summary, data: output.data });
      for (const e of output.evidence ?? []) evidence.set(e.id, e);
      if (memoryEnabled && output.memories?.length) {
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
      event(
        "tool",
        name === "recall_business_experience"
          ? "Checked for relevant past experience"
          : friendly[name],
        output.summary.slice(0, 600),
      );
      for (const card of output.cards ?? []) {
        if (cards.some((c) => c.id === card.id)) {
          cards.push({ ...card, id: `${card.id}-${index}` });
        } else cards.push(card);
      }
    } catch (error) {
      if (
        name === "recall_business_experience" &&
        memoryRecall === "not_requested"
      )
        memoryRecall = "unavailable";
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
  if (plan.steps.length && !results.length)
    throw new ApiError(
      502,
      "investigation_empty",
      "No project evidence could be analyzed for this question. Try again or broaden the question.",
    );
  const evidenceList = [...evidence.values()].slice(0, 40);
  if (memories.length > 20) memories.length = 20;
  const synthesis = await ai.synthesize({
    conversation,
    transcript,
    domain: s.project.domain,
    task,
    planTitle: plan.title,
    toolResults: results,
    evidence: evidenceList,
    memories: memoryEnabled ? memories : [],
    memoryEnabled,
  });
  const allowed = new Set([
    ...evidenceList.map((e) => e.id),
    ...memories.flatMap((m) => (m.sourceId ? [m.sourceId] : [])),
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
        ...new Set(synthesis.synthesis.findings.flatMap((f) => f.evidenceIds)),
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
    ...(parentId ? { parentId } : {}),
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
    memoryEnabled,
    memoryRecall,
  });
  return result;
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
  const [visibility, scans] = await Promise.all([
    s.db
      .query<{ n: number }>(
        "select count(*)::int as n from marrai.visibility_responses where project_id=$1 and status='completed'",
        [s.project.id],
      )
      .then((r) => r.rows[0]?.n ?? 0),
    s.list("scan", 1),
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
      prompt:
        "How do we compare with tracked competitors, and where are we losing?",
      reason: "Tracked brands and competitor scans",
    });
  const scan = scans[0];
  if (scan?.status === "completed")
    suggestions.push({
      id: "suggestion-audit",
      title: "Turn the latest audit into actions",
      prompt:
        "What should we fix from our latest site audit, and what should we test next?",
      reason: `Audit from ${new Date(scan.observed_at).toISOString().slice(0, 10)}`,
    });
  if (suggestions.length < 4)
    suggestions.push({
      id: "suggestion-citations",
      title: "Find citation gaps",
      prompt:
        "Which prompts have competitor-only visibility or lack first-party citations?",
      reason: "Citation and prompt coverage",
    });
  return suggestions.slice(0, 4);
}
