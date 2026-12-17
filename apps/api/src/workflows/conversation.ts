import { randomUUID } from "node:crypto";
import { logger } from "../logger.ts";
import { modelSummaries } from "../providers/memory.ts";
import {
  investigationResult,
  toolNames,
  type AxiomArtifact,
  type AxiomUiBlock,
  type Evidence,
  type InvestigationApproval,
  type InvestigationCard,
  type MemoryActivityStep,
  type MemoryAttribution,
  type MemoryUnit,
  type ToolName,
} from "@marrai/contracts";
import { tool, type ToolSet } from "ai";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { converse, type ConversationMessage } from "../providers/reasoning.ts";
import { configured } from "../providers/status.ts";
import {
  truncateToTokens,
  compactMemoriesForPrompt,
  compactToolResultForModel,
} from "../providers/token-budget.ts";
import { executeTool, toolContext } from "./investigation.ts";
import { groundedRecall } from "./strategy.ts";
import { tools } from "./tools.ts";
import {
  buildGenerativeUi,
  enrichMemories,
  prioritize,
  plainTextSummary,
  isConstraintMemory,
  isOutcomeMemory,
  isUnsuccessfulMemory,
  type ToolRecord,
} from "./ui-builder.ts";

export interface AnswerOptions {
  memoryEnabled?: boolean;
  turnId?: string;
  onMemoryActivity?: (step: MemoryActivityStep) => void;
  recall?: (s: Store, query: string) => Promise<MemoryUnit[]>;
}

const TRIVIAL_MESSAGE_RE =
  /^(hi|hello|hey|thanks|thank you|ok|okay|cool|got it|bye)[!.?,\s]*$/i;

async function learnedContext(s: Store) {
  const summaries = await modelSummaries(s.project, async () => {
    const result = await s.db.query<{ text: string }>(
      "select body->>'hypothesis' as text from marrai.records where project_id=$1 and kind='memory_activity' and body ? 'hypothesis' order by observed_at desc limit 1",
      [s.project.id],
    );
    return result.rows[0]?.text;
  });
  return summaries.length
    ? "[MENTAL MODELS / REFLECTION] " +
        truncateToTokens(
          summaries.map((t) => truncateToTokens(t, 155)).join("\n"),
          330,
        )
    : "";
}
export async function answerConversation(
  s: Store,
  messages: ConversationMessage[],
  onText: (delta: string) => void,
  provider = converse,
  onProgress: (
    label: string,
    kind?: "tool" | "memory" | "rate_limit" | "thinking",
  ) => void = () => {},
  options: AnswerOptions = {},
) {
  const started = Date.now();
  const memoryEnabled = options.memoryEnabled !== false;
  const evidence = new Map<string, Evidence>();
  const memories = new Map<string, MemoryUnit>();
  const approvals: InvestigationApproval[] = [];
  const cards: InvestigationCard[] = [];
  const toolRecords: ToolRecord[] = [];
  const memoryActivity: MemoryActivityStep[] = [];

  const emitMemoryStep = (
    phase: MemoryActivityStep["phase"],
    label: string,
    status: MemoryActivityStep["status"],
    detail?: string,
    count?: number,
  ) => {
    const step: MemoryActivityStep = {
      id: `mem-${memoryActivity.length + 1}-${randomUUID().slice(0, 8)}`,
      phase,
      label,
      status,
      at: new Date().toISOString(),
      ...(detail ? { detail } : {}),
      ...(count !== undefined ? { count } : {}),
    };
    memoryActivity.push(step);
    options.onMemoryActivity?.(step);
    return step;
  };

  const recallFn = options.recall ?? groundedRecall;
  const effectiveRecall = memoryEnabled ? recallFn : async () => [];
  const context = toolContext(s, evidence, approvals, effectiveRecall);
  const invoked = new Map<string, Promise<unknown>>();
  const labels: Record<ToolName, string> = {
    get_brand_visibility: "Reviewing search visibility",
    compare_visibility_periods: "Comparing visibility trends over time",
    analyze_competitors: "Comparing competitor performance",
    analyze_citation_sources: "Analyzing citation sources",
    identify_citation_gaps: "Identifying citation and prompt gaps",
    get_keyword_performance: "Checking organic keyword movement",
    get_site_audit: "Reviewing latest technical site audit",
    audit_competitor: "Preparing competitor audit request",
    recall_business_experience: "Retrieving relevant business memories",
    generate_action_plan: "Preparing prioritized recommendations",
    record_user_feedback: "Preparing confirmed learning for retention",
  };

  const latestQuestion = messages.at(-1)?.content ?? "";
  let preRecalledContext = "";
  let preRecallDone = false;

  const recordRecallPhases = (units: MemoryUnit[], available: boolean) => {
    if (!available) {
      emitMemoryStep(
        "unavailable",
        "Project memory temporarily unavailable",
        "unavailable",
        "Answered from live workspace evidence without historical recall.",
      );
      return;
    }
    if (!units.length) {
      emitMemoryStep(
        "completed",
        "Checked project memory — no prior records matched",
        "completed",
        undefined,
        0,
      );
      return;
    }
    const outcomes = units.filter((u) => isOutcomeMemory(u.category, u.text));
    const preferences = units.filter((u) =>
      isConstraintMemory(u.category, u.text),
    );
    const unsuccessful = units.filter((u) => isUnsuccessfulMemory(u.text));

    if (outcomes.length) {
      emitMemoryStep(
        "reviewing_outcomes",
        "Reviewing previous optimization outcomes",
        "completed",
        `${outcomes.length} historical outcome${outcomes.length === 1 ? "" : "s"} found`,
        outcomes.length,
      );
    }
    if (preferences.length) {
      emitMemoryStep(
        "checking_preferences",
        "Checking confirmed preferences & constraints",
        "completed",
        `${preferences.length} confirmed constraint${preferences.length === 1 ? "" : "s"}`,
        preferences.length,
      );
    }
    if (unsuccessful.length) {
      emitMemoryStep(
        "identifying_unsuccessful",
        "Identifying previously unsuccessful strategies",
        "completed",
        `${unsuccessful.length} past tactic${unsuccessful.length === 1 ? "" : "s"} flagged to avoid`,
        unsuccessful.length,
      );
    }
    emitMemoryStep(
      "applying_context",
      "Applying historical context",
      "completed",
      `${units.length} ${units.length === 1 ? "memory" : "memories"} retrieved for this response`,
      units.length,
    );
  };

  if (!memoryEnabled) {
    emitMemoryStep(
      "disabled",
      "Persistent memory disabled for this turn",
      "skipped",
      "Answering from current conversation and workspace data only.",
      0,
    );
  } else if (
    (options.recall || configured.hindsight) &&
    !TRIVIAL_MESSAGE_RE.test(latestQuestion.trim())
  ) {
    onProgress("Retrieving relevant business memories", "memory");
    emitMemoryStep(
      "retrieving",
      "Retrieving relevant business memories",
      "running",
    );
    try {
      const [recalled, summary] = await Promise.all([
        recallFn(s, latestQuestion.slice(-1000)),
        configured.hindsight
          ? learnedContext(s).catch((err) => {
              logger.warn(
                { err, projectId: s.project.id },
                "Hindsight summary unavailable",
              );
              return "";
            })
          : "",
      ]);
      preRecallDone = true;
      const units = prioritize(recalled);
      for (const unit of units) memories.set(unit.id, unit);
      recordRecallPhases(units, true);
      const lines = compactMemoriesForPrompt(units, 850).map(
        (u) =>
          `[${u.factType === "world" ? "WORLD FACT" : (u.factType?.toUpperCase() ?? "MEMORY")}] ${u.category.replaceAll("_", " ")} · ${u.origin} ${u.at?.slice(0, 10) ?? ""} — ${u.text}`,
      );
      preRecalledContext = [...lines, summary].filter(Boolean).join("\n");
    } catch (err) {
      logger.warn(
        { err, projectId: s.project.id },
        "Hindsight pre-recall failed",
      );
      recordRecallPhases([], false);
    }
  } else if (!TRIVIAL_MESSAGE_RE.test(latestQuestion.trim())) {
    memoryActivity.push({
      id: randomUUID(),
      at: new Date().toISOString(),
      phase: "unavailable",
      status: "unavailable",
      label: "Hindsight is not configured.",
    });
  }

  const permittedTools = memoryEnabled
    ? toolNames
    : toolNames.filter(
        (name) =>
          name !== "recall_business_experience" &&
          name !== "record_user_feedback",
      );

  const available: ToolSet = {};
  for (const name of permittedTools) {
    available[name] = tool({
      description: tools[name].description,
      inputSchema: tools[name].input,
      execute: (input) => {
        const key = JSON.stringify([name, input]);
        const previous = invoked.get(key);
        if (previous) return previous;
        const work = run(name, input);
        invoked.set(key, work);
        return work;
      },
    });
  }

  async function run(name: ToolName, input: unknown) {
    if (invoked.size >= 8) return { error: "Inline tool limit reached." };
    if (
      !memoryEnabled &&
      (name === "recall_business_experience" || name === "record_user_feedback")
    ) {
      return {
        error: "Persistent memory is disabled for this turn.",
      };
    }

    // Avoid a redundant Hindsight round-trip if real recall already ran for this turn.
    if (name === "recall_business_experience" && preRecallDone) {
      const units = [...memories.values()];
      return compactToolResultForModel(name, {
        summary: units.length
          ? `Already retrieved ${units.length} relevant business memories for this turn.`
          : "Checked project memory; no matching historical records were found.",
        data: { available: true, count: units.length },
        memories: units,
      });
    }

    const kind =
      name === "recall_business_experience" || name === "record_user_feedback"
        ? "memory"
        : "tool";
    onProgress(labels[name], kind);

    if (name === "recall_business_experience") {
      emitMemoryStep(
        "retrieving",
        "Retrieving relevant business memories",
        "running",
      );
    }

    try {
      const result = await executeTool(name, input, context);
      toolRecords.push({
        tool: name,
        summary: result.summary,
        data: result.data,
      });
      for (const source of result.evidence ?? [])
        evidence.set(source.id, source);
      for (const memory of result.memories ?? [])
        memories.set(memory.id, memory);
      for (const card of result.cards ?? []) {
        cards.push(
          cards.some((c) => c.id === card.id)
            ? { ...card, id: `${card.id}-${cards.length}` }
            : card,
        );
      }
      if (name === "recall_business_experience") {
        recordRecallPhases(
          result.memories ?? [],
          result.data.available !== false,
        );
      }
      if (name === "record_user_feedback") {
        emitMemoryStep(
          "saving_learning",
          "Prepared confirmed learning for retention",
          "completed",
          "Awaiting your approval below before saving to Hindsight memory.",
        );
      }
      return compactToolResultForModel(name, {
        summary: result.summary,
        data: result.data,
        memories: result.memories,
      });
    } catch (error) {
      if (name === "recall_business_experience") {
        recordRecallPhases([], false);
      }
      return {
        error:
          error instanceof ApiError
            ? error.message
            : "The requested data could not be retrieved.",
      };
    }
  }

  let answer = "";
  const metadata = await provider({
    domain: s.project.domain,
    profile: s.project.profile,
    messages,
    tools: available,
    memoryEnabled,
    recalledContext: preRecalledContext || undefined,
    onProgress,
    onText(delta) {
      answer += delta;
      onText(delta);
    },
  });

  if (!answer.trim() && !cards.length)
    throw new ApiError(
      502,
      "empty_response",
      "Axiom returned an empty response. Try again.",
    );

  // Resolve real source record titles for attributed Hindsight memories.
  const sourceTitles = new Map<string, string>();
  const memoryList = prioritize([...memories.values()]);
  if (memoryList.some((m) => m.sourceId)) {
    const sourceIds = [
      ...new Set(memoryList.flatMap((m) => (m.sourceId ? [m.sourceId] : []))),
    ];
    for (const ev of evidence.values()) sourceTitles.set(ev.id, ev.title);
    try {
      const rows = await s.db.query<{ id: string; title: string }>(
        "select id,title from marrai.records where project_id=$1 and id=any($2::uuid[])",
        [s.project.id, sourceIds],
      );
      for (const r of rows.rows) {
        if (r.id && r.title) sourceTitles.set(r.id, r.title);
      }
    } catch {
      // Minimal test stores may not implement this lookup; fallback titles apply cleanly.
    }
  }

  const attributedMemories: MemoryAttribution[] = memoryEnabled
    ? enrichMemories(memoryList, answer, sourceTitles)
    : [];

  const task = latestQuestion.slice(-1000);
  const artifact =
    cards.length || evidence.size || memories.size || approvals.length
      ? investigationResult.parse({
          task: task.length >= 3 ? task : "Chat response",
          title: task.slice(0, 120),
          summary: answer.slice(0, 4000),
          highlights: [],
          cards: cards.slice(0, 24),
          events: [],
          evidence: [...evidence.values()].slice(0, 40),
          memories: memoryEnabled ? [...memories.values()].slice(0, 20) : [],
          approvals,
          followUps: followUps(evidence, memories, cards, memoryEnabled),
          layout: { order: [], collapsed: [], pinned: [] },
          ...metadata,
          latencyMs: Date.now() - started,
          modelCalls: 1,
          memoryUsed: memoryEnabled && memories.size > 0,
          memoryEnabled,
          memoryRecall: !memoryEnabled
            ? "disabled"
            : memories.size > 0
              ? "retrieved"
              : memoryActivity.some((step) => step.phase === "unavailable")
                ? "unavailable"
                : preRecallDone
                  ? "no_matches"
                  : "not_requested",
        })
      : undefined;

  const generatedUi = buildGenerativeUi({
    question: task,
    answer,
    domain: s.project.domain,
    cards,
    toolRecords,
    evidence: [...evidence.values()],
    memories: attributedMemories,
    approvals,
    turnId: options.turnId,
  });

  // Do not convert pending approvals into confirmed business decisions.
  const pendingApproval = toolRecords.some(
    (t) => t.tool === "record_user_feedback",
  );
  const analysis = toolRecords
    .filter(
      (t) =>
        !["record_user_feedback", "recall_business_experience"].includes(
          t.tool,
        ),
    )
    .map((t) => t.summary)
    .join(" ");
  const topic = pendingApproval
    ? "workspace evidence"
    : plainTextSummary(latestQuestion, 180);
  const lesson =
    plainTextSummary(pendingApproval ? analysis : answer, 500) ||
    plainTextSummary(analysis, 400);
  return {
    answer,
    learning:
      memoryEnabled &&
      !TRIVIAL_MESSAGE_RE.test(latestQuestion.trim()) &&
      lesson &&
      (analysis ||
        /\b(recommend|prioriti[sz]e|should|start with|publish|focus on|next steps?|action plan|test|avoid|build|optimi[sz]e)\b/i.test(
          answer,
        ))
        ? `I analyzed ${topic} for ${s.project.domain} on ${new Date().toISOString().slice(0, 10)}. I reported the following (no outcome verified): ${lesson}`
        : undefined,
    artifact,
    memoryEnabled,
    memoryActivity,
    memories: attributedMemories,
    uiBlocks: generatedUi.blocks as AxiomUiBlock[],
    artifacts: generatedUi.artifacts as AxiomArtifact[],
    latencyMs: Date.now() - started,
    evidenceCount: evidence.size,
    suggestedFollowUps: artifact
      ? artifact.followUps
      : generalFollowUps(answer, memoryEnabled),
  };
}

function generalFollowUps(answer: string, memoryEnabled: boolean) {
  if (/how|what|why|explain|example|mean/i.test(answer)) {
    return [
      "How does this apply to our AI search visibility?",
      "Which improvements should we prioritize next?",
    ];
  }
  return memoryEnabled
    ? [
        "Which AI search visibility improvements should we prioritize?",
        "Show our competitor performance and citation gaps",
      ]
    : [
        "Which AI search visibility improvements should we prioritize?",
        "Compare our visibility against tracked competitors",
      ];
}

function followUps(
  evidence: Map<string, Evidence>,
  memories: Map<string, MemoryUnit>,
  cards: InvestigationCard[],
  memoryEnabled: boolean,
) {
  const suggestions: string[] = [];
  const kinds = new Set([...evidence.values()].map((e) => e.kind));
  const cardKinds = new Set(cards.map((card) => card.kind));
  if (cardKinds.has("approval"))
    suggestions.push("What decisions are still waiting for confirmation?");
  if (kinds.has("visibility") || kinds.has("visibility_snapshot"))
    suggestions.push("Which competitors are beating us on citations?");
  if (kinds.has("scan"))
    suggestions.push("Which site issues should we fix first?");
  if (kinds.has("keywords"))
    suggestions.push("Which keywords are closest to ranking higher?");
  if (memoryEnabled && memories.size)
    suggestions.push("Show a timeline of our past decisions and constraints");
  if (!suggestions.length)
    suggestions.push("Turn this into a prioritized 30-day action plan");
  return [...new Set(suggestions)].slice(0, 3);
}
