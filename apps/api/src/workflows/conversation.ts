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
) {
  const started = Date.now();
  const evidence = new Map<string, Evidence>();
  const memories = new Map<string, MemoryUnit>();
  const approvals: InvestigationApproval[] = [];
  const cards: InvestigationCard[] = [];
  const context = toolContext(s, evidence, approvals);
  const invoked = new Map<string, Promise<unknown>>();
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
          followUps: [],
          layout: { order: [], collapsed: [], pinned: [] },
          ...metadata,
          latencyMs: Date.now() - started,
          modelCalls: 1,
          memoryUsed: memories.size > 0,
        })
      : undefined;
  return { answer, artifact };
}
