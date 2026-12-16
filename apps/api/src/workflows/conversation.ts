import { z } from "zod";
import {
  investigationResult,
  question,
  toolNames,
  type Evidence,
  type InvestigationApproval,
  type InvestigationCard,
  type MemoryUnit,
  type ToolName,
} from "@marrai/contracts";
import { tool, type ToolSet } from "ai";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { converse, type ConversationMessage } from "../providers/reasoning.ts";
import { executeTool, toolContext } from "./investigation.ts";
import { tools } from "./tools.ts";

export async function answerConversation(
  s: Store,
  messages: ConversationMessage[],
  onText: (delta: string) => void,
  queue: (task: string) => Promise<string>,
  provider = converse,
  onProgress: (label: string) => void = () => {},
) {
  const started = Date.now();
  const evidence = new Map<string, Evidence>();
  const memories = new Map<string, MemoryUnit>();
  const approvals: InvestigationApproval[] = [];
  const cards: InvestigationCard[] = [];
  const context = toolContext(s, evidence, approvals);
  const invoked = new Map<string, Promise<unknown>>();
  const labels: Record<ToolName, string> = {
    get_brand_visibility: "Checking AI visibility",
    compare_visibility_periods: "Comparing visibility over time",
    analyze_competitors: "Reviewing competitors",
    analyze_citation_sources: "Reviewing citation sources",
    identify_citation_gaps: "Finding citation gaps",
    get_keyword_performance: "Checking keyword performance",
    get_site_audit: "Reading the latest site audit",
    audit_competitor: "Preparing a competitor audit",
    recall_business_experience: "Recalling business experience",
    generate_action_plan: "Drafting an action plan",
    record_user_feedback: "Recording your feedback",
  };
  const available: ToolSet = {};
  for (const name of toolNames) {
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
    onProgress(labels[name]);
    try {
      const result = await executeTool(name, input, context);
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
      return {
        summary: result.summary,
        data: result.data,
        memories: result.memories,
      };
    } catch (error) {
      return {
        error:
          error instanceof ApiError
            ? error.message
            : "The requested data could not be retrieved.",
      };
    }
  }
  let job: Promise<string> | undefined;
  let queued = false;
  available.start_investigation = tool({
    description:
      "Run a substantial multi-stage workspace analysis in the background. Use for deep evidence synthesis across several areas. Simple lookups, conversational follow-ups, and explanations should be handled inline.",
    inputSchema: z.object({
      task: question.describe(
        "Self-contained analysis request, including relevant constraints from the conversation.",
      ),
    }),
    execute: async ({ task }) => {
      onProgress("Starting a deeper analysis in the background");
      job ??= queue(task);
      try {
        const investigationId = await job;
        queued = true;
        return { status: "queued", investigationId };
      } catch (error) {
        return {
          error:
            error instanceof ApiError
              ? error.message
              : "The analysis could not be scheduled.",
        };
      }
    },
  });
  let answer = "";
  const metadata = await provider({
    domain: s.project.domain,
    profile: s.project.profile,
    messages,
    tools: available,
    onProgress,
    onText(delta) {
      answer += delta;
      onText(delta);
    },
  });
  if (!answer.trim() && !queued && !cards.length)
    throw new ApiError(
      502,
      "empty_response",
      "Axiom returned an empty response. Try again.",
    );
  const task = messages.at(-1)!.content;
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
          memories: [...memories.values()].slice(0, 20),
          approvals,
          followUps: followUps(evidence, memories, cards),
          layout: { order: [], collapsed: [], pinned: [] },
          ...metadata,
          latencyMs: Date.now() - started,
          modelCalls: 1,
          memoryUsed: memories.size > 0,
        })
      : undefined;
  return {
    answer,
    artifact,
    suggestedFollowUps: artifact ? artifact.followUps : generalFollowUps(answer),
  };
}

function generalFollowUps(answer: string) {
  return /how|what|why|explain|example|mean/i.test(answer)
    ? ["How does this apply to our workspace?", "Can you give a concrete example?"]
    : ["What should we look at next?"];
}

function followUps(
  evidence: Map<string, Evidence>,
  memories: Map<string, MemoryUnit>,
  cards: InvestigationCard[],
) {
  const suggestions: string[] = [];
  const kinds = new Set([...evidence.values()].map((e) => e.kind));
  const cardKinds = new Set(cards.map((card) => card.kind));
  if (cardKinds.has("approval"))
    suggestions.push("What decisions are still waiting for confirmation?");
  if (kinds.has("visibility"))
    suggestions.push("Which competitors gained citation share?");
  if (kinds.has("scan"))
    suggestions.push("Which site issues should we fix first?");
  if (kinds.has("keywords"))
    suggestions.push("Which keywords are closest to ranking higher?");
  if (memories.size) suggestions.push("Which recalled decisions matter most here?");
  suggestions.push("What should we investigate next?");
  return [...new Set(suggestions)].slice(0, 3);
}
