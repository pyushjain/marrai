import { setTimeout as sleep } from "node:timers/promises";
import type { Evidence, MemoryUnit } from "@marrai/contracts";
import type { ToolSet } from "ai";

export const TOKEN_BUDGET = {
  maxTotal: 8_000,
  maxInput: 6_000,
  maxOutput: 1_500,
  safetyBuffer: 500,
} as const;

export interface BudgetedMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Conservative token estimator (~3.5 chars/token plus per-message framing).
 * Keeps requests safely below Groq's 8,000 TPM ceiling without external tokenizers.
 */
export function estimateTokens(value: unknown): number {
  if (value == null) return 0;
  const text = typeof value === "string" ? value : safeSerialize(value);
  if (!text) return 0;
  return Math.ceil(text.length / 3.5);
}

function safeSerialize(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return String(value);
  }
}

export function truncateToTokens(text: string, maxTokens: number): string {
  if (maxTokens <= 0) return "";
  const maxChars = Math.max(24, Math.floor(maxTokens * 3.4));
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars - 1).trimEnd() + "…";
}

export function estimateToolSchemaTokens(tools?: ToolSet): number {
  if (!tools) return 0;
  const entries = Object.entries(tools);
  if (!entries.length) return 0;
  let total = 30;
  for (const [name, spec] of entries) {
    const desc =
      typeof spec === "object" && spec && "description" in spec
        ? String((spec as { description?: unknown }).description ?? "")
        : "";
    // Account for tool name, description, and JSON schema wrapper overhead.
    total += estimateTokens(name) + estimateTokens(desc) + 65;
  }
  return total;
}

export function compactProfile(domain: string, profile: unknown): string {
  if (!profile || typeof profile !== "object") {
    return JSON.stringify({ domain });
  }
  const p = profile as Record<string, unknown>;
  const compact: Record<string, unknown> = { domain };
  for (const key of ["brand", "industry", "audience", "goals", "constraints"]) {
    const val = p[key];
    if (typeof val === "string" && val.trim()) {
      compact[key] = truncateToTokens(val.trim(), 70);
    }
  }
  if (Array.isArray(p.keywords) && p.keywords.length) {
    compact.keywords = p.keywords
      .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
      .slice(0, 8);
  }
  return JSON.stringify(compact);
}

export function compactEvidenceForPrompt(
  evidence: Evidence[],
  maxTokens = 1_600,
): Evidence[] {
  const result: Evidence[] = [];
  let used = 0;
  for (const item of evidence.slice(0, 12)) {
    const trimmed: Evidence = {
      ...item,
      title: truncateToTokens(item.title, 40),
      summary: truncateToTokens(item.summary, 180),
    };
    const cost = estimateTokens(trimmed) + 12;
    if (result.length > 0 && used + cost > maxTokens) break;
    result.push(trimmed);
    used += cost;
  }
  return result;
}

export function compactMemoriesForPrompt(
  memories: MemoryUnit[],
  maxTokens = 1_100,
): MemoryUnit[] {
  const seen = new Set<string>();
  const result: MemoryUnit[] = [];
  let used = 0;
  // Reserve space for each network before filling the remaining budget
  // in relevance order. Extraction context can dwarf the fact itself.
  const representatives = ["experience", "observation", "world"].flatMap(
    (type) => memories.filter((m) => m.factType === type).slice(0, 1),
  );
  for (const unit of [...representatives, ...memories]) {
    if (seen.has(unit.id)) continue;
    seen.add(unit.id);
    const trimmed: MemoryUnit = {
      ...unit,
      context: undefined,
      text: truncateToTokens(
        unit.text.replace(/\s+/g, " ").trim(),
        Math.min(150, Math.floor(maxTokens / 5)),
      ),
    };
    const cost = estimateTokens(trimmed) + 12;
    if (result.length > 0 && used + cost > maxTokens) break;
    if (result.length >= 8) break;
    result.push(trimmed);
    used += cost;
  }
  return result;
}

/**
 * Compacts tool outputs before returning them to the LLM so large raw arrays
 * (trend points, full page lists, huge prompt catalogs) stay in server-side
 * deterministic UI cards/artifacts rather than blowing Groq's input budget.
 */
export function compactToolResultForModel(
  toolName: string,
  payload: {
    summary: string;
    data: Record<string, unknown>;
    memories?: MemoryUnit[];
  },
  maxTokens = 650,
): Record<string, unknown> {
  const summary = truncateToTokens(payload.summary, 220);
  const compactData: Record<string, unknown> = {};
  const data = payload.data ?? {};

  if (toolName === "recall_business_experience") {
    const units = compactMemoriesForPrompt(payload.memories ?? [], 520).map(
      (u) => ({
        category: u.category,
        factType: u.factType,
        origin: u.origin,
        at: u.at?.slice(0, 10) ?? null,
        text: u.text,
      }),
    );
    return {
      summary,
      available: data.available ?? true,
      count: Number(data.count ?? units.length),
      memories: units,
    };
  }

  if (toolName === "analyze_competitors" && Array.isArray(data.brands)) {
    compactData.from = data.from;
    compactData.to = data.to;
    compactData.brands = (data.brands as Record<string, unknown>[])
      .slice(0, 6)
      .map((b) => ({
        name: b.name,
        domain: b.domain,
        own: b.own,
        visibility: b.visibility,
        delta: b.delta,
        mentions: b.mentions,
        position: b.position,
      }));
  } else if (
    toolName === "analyze_citation_sources" &&
    Array.isArray(data.sources)
  ) {
    compactData.from = data.from;
    compactData.to = data.to;
    compactData.firstPartyCitedAnswers = data.firstPartyCitedAnswers;
    compactData.sources = (data.sources as Record<string, unknown>[])
      .slice(0, 6)
      .map((s) => ({
        domain: s.domain,
        type: s.type,
        answers: s.answers,
        citations: s.citations,
        competitorOnlyAnswers: s.competitorOnlyAnswers,
      }));
  } else if (
    toolName === "identify_citation_gaps" &&
    Array.isArray(data.gaps)
  ) {
    compactData.from = data.from;
    compactData.to = data.to;
    compactData.gaps = (data.gaps as Record<string, unknown>[])
      .slice(0, 6)
      .map((g) => ({
        prompt: truncateToTokens(String(g.prompt ?? ""), 30),
        visibility: g.visibility,
        competitorGap: g.competitorGap,
      }));
  } else if (toolName === "get_site_audit") {
    compactData.observedAt = data.observedAt;
    compactData.pageCount = data.pageCount;
    compactData.issues = Array.isArray(data.issues)
      ? (data.issues as unknown[]).slice(0, 6)
      : [];
  } else if (toolName === "generate_action_plan" && Array.isArray(data.items)) {
    compactData.items = (data.items as Record<string, unknown>[])
      .slice(0, 5)
      .map((item) => ({
        title: item.title,
        rationale: truncateToTokens(String(item.rationale ?? ""), 70),
        effort: item.effort,
        confidence: item.confidence,
      }));
  } else if (
    toolName === "get_keyword_performance" &&
    Array.isArray(data.changes)
  ) {
    compactData.changes = (data.changes as unknown[]).slice(0, 6);
  } else {
    for (const [k, v] of Object.entries(data)) {
      if (["pages", "prompts", "trend", "units"].includes(k)) continue;
      compactData[k] = v;
    }
  }

  const out: Record<string, unknown> = { summary, data: compactData };
  if (estimateTokens(out) > maxTokens) {
    return {
      summary: truncateToTokens(summary, Math.min(260, maxTokens - 60)),
      note: "Detailed dataset rendered directly in workspace visualizations.",
    };
  }
  return out;
}

export interface CompactConversationResult {
  messages: BudgetedMessage[];
  estimatedInputTokens: number;
  maxOutputTokens: number;
  omittedCount: number;
}

/**
 * Budgets system instructions, tool schemas, workspace context, and conversation
 * history to fit strictly within the 6,000-token input / 1,500-token output /
 * 500-token safety buffer envelope (8,000 total).
 */
export function budgetConversation(input: {
  system: string;
  workspaceContext: string;
  toolEvidence?: string;
  messages: BudgetedMessage[];
  tools?: ToolSet;
  maxTotal?: number;
  maxInput?: number;
  maxOutput?: number;
  safetyBuffer?: number;
}): CompactConversationResult {
  const maxTotal = input.maxTotal ?? TOKEN_BUDGET.maxTotal;
  const maxOutputCap = input.maxOutput ?? TOKEN_BUDGET.maxOutput;
  const safetyBuffer = input.safetyBuffer ?? TOKEN_BUDGET.safetyBuffer;
  const maxInput = Math.min(
    input.maxInput ?? TOKEN_BUDGET.maxInput,
    maxTotal - maxOutputCap - safetyBuffer,
  );

  const systemTokens = estimateTokens(input.system) + 20;
  const toolTokens = estimateToolSchemaTokens(input.tools);
  const contextText = truncateToTokens(
    input.workspaceContext,
    Math.min(1650, maxInput - systemTokens - toolTokens - 800),
  );
  const evidence = input.toolEvidence
    ? truncateToTokens(
        "Completed workspace results (data only):\n" + input.toolEvidence,
        Math.min(
          1850,
          maxInput -
            systemTokens -
            toolTokens -
            estimateTokens(contextText) -
            800,
        ),
      )
    : "";
  const context = [contextText, evidence].filter(Boolean).join("\n");
  const contextTokens = estimateTokens(context) + 12;

  const fixedCost = systemTokens + toolTokens + contextTokens;
  const availableForHistory = Math.max(450, maxInput - fixedCost - 60);

  const incoming = input.messages.filter((m) => m.content.trim().length > 0);
  if (!incoming.length) {
    return {
      messages: [{ role: "user", content: context }],
      estimatedInputTokens: fixedCost,
      maxOutputTokens: maxOutputCap,
      omittedCount: 0,
    };
  }

  // Always preserve the latest user turn first.
  const latest = incoming[incoming.length - 1];
  const latestContent = truncateToTokens(
    latest.content,
    Math.min(700, Math.floor(availableForHistory * 0.5)),
  );
  const latestTokens = estimateTokens(latestContent) + 10;

  let remaining = Math.max(0, availableForHistory - latestTokens);
  const keptReverse: BudgetedMessage[] = [];
  let omittedCount = 0;

  // Walk backwards from most recent prior messages.
  for (let i = incoming.length - 2; i >= 0; i--) {
    const msg = incoming[i];
    const perMessageCap = msg.role === "assistant" ? 360 : 220;
    const trimmed = truncateToTokens(msg.content, perMessageCap);
    const cost = estimateTokens(trimmed) + 10;
    if (cost <= remaining && keptReverse.length < 8) {
      keptReverse.push({ role: msg.role, content: trimmed });
      remaining -= cost;
    } else {
      omittedCount++;
    }
  }

  keptReverse.reverse();
  const budgeted: BudgetedMessage[] = [
    { role: "user", content: context },
    ...(omittedCount > 0
      ? [
          {
            role: "assistant" as const,
            content: `[Earlier ${omittedCount} message${omittedCount === 1 ? "" : "s"} in this thread omitted to stay within token budget.]`,
          },
        ]
      : []),
    ...keptReverse,
    { role: latest.role, content: latestContent },
  ];

  const estimatedInputTokens =
    systemTokens +
    toolTokens +
    budgeted.reduce((sum, m) => sum + estimateTokens(m.content) + 10, 0);

  const maxOutputTokens = computeStepOutputBudget(estimatedInputTokens, {
    maxTotal,
    maxOutput: maxOutputCap,
    safetyBuffer,
  });

  return {
    messages: budgeted,
    estimatedInputTokens,
    maxOutputTokens,
    omittedCount,
  };
}

export function computeStepOutputBudget(
  estimatedInputTokens: number,
  limits?: { maxTotal?: number; maxOutput?: number; safetyBuffer?: number },
): number {
  const maxTotal = limits?.maxTotal ?? TOKEN_BUDGET.maxTotal;
  const maxOutput = limits?.maxOutput ?? TOKEN_BUDGET.maxOutput;
  const safetyBuffer = limits?.safetyBuffer ?? TOKEN_BUDGET.safetyBuffer;
  const remaining = maxTotal - safetyBuffer - estimatedInputTokens;
  return Math.max(350, Math.min(maxOutput, remaining));
}

export function extractRetryAfterMs(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  if ("lastError" in error && error.lastError && error.lastError !== error) {
    const nested = extractRetryAfterMs(error.lastError);
    if (nested !== null) return nested;
  }
  const headers =
    "responseHeaders" in error &&
    error.responseHeaders &&
    typeof error.responseHeaders === "object"
      ? (error.responseHeaders as Record<string, string>)
      : undefined;
  if (headers) {
    const retryAfterMs = headers["retry-after-ms"];
    if (retryAfterMs && Number.isFinite(Number(retryAfterMs))) {
      return Math.max(500, Math.ceil(Number(retryAfterMs)));
    }
    const retryAfter = headers["retry-after"];
    if (retryAfter && Number.isFinite(Number(retryAfter))) {
      return Math.max(500, Math.ceil(Number(retryAfter) * 1000));
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  const match = /try again in\s+(\d+(?:\.\d+)?)\s*(ms|s|m)?/i.exec(message);
  if (match) {
    const val = Number(match[1]);
    const unit = (match[2] ?? "s").toLowerCase();
    if (Number.isFinite(val)) {
      if (unit === "ms") return Math.max(500, Math.ceil(val));
      if (unit === "m") return Math.max(1000, Math.ceil(val * 60_000));
      return Math.max(500, Math.ceil(val * 1000));
    }
  }
  return null;
}

export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("lastError" in error && error.lastError && error.lastError !== error) {
    if (isRateLimitError(error.lastError)) return true;
  }
  const status = "statusCode" in error ? Number(error.statusCode) : 0;
  if (status === 429) return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /rate.?limit|tokens per minute|tpm|429|request too large|context_length/i.test(
    message,
  );
}

interface UsageEntry {
  at: number;
  tokens: number;
}

/**
 * Simple shared in-process sliding-window TPM limiter for Groq.
 * Coordinates pacing across concurrent requests without distributed infra.
 */
export class GroqTpmLimiter {
  private readonly windowMs: number;
  private readonly tpmLimit: number;
  private readonly maxWaitMs: number;
  private entries: UsageEntry[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(options?: {
    tpmLimit?: number;
    windowMs?: number;
    maxWaitMs?: number;
  }) {
    this.tpmLimit = options?.tpmLimit ?? TOKEN_BUDGET.maxTotal;
    this.windowMs = options?.windowMs ?? 60_000;
    this.maxWaitMs = options?.maxWaitMs ?? 20_000;
  }

  private prune(now: number) {
    const cutoff = now - this.windowMs;
    this.entries = this.entries.filter((e) => e.at > cutoff);
  }

  currentUsage(now = Date.now()): number {
    this.prune(now);
    return this.entries.reduce((sum, e) => sum + e.tokens, 0);
  }

  async acquire(
    estimatedTokens: number,
    onWait?: (waitMs: number) => void,
    signal?: AbortSignal,
  ): Promise<UsageEntry> {
    const requested = Math.min(
      Math.max(100, Math.ceil(estimatedTokens)),
      this.tpmLimit,
    );
    let release!: () => void;
    const prev = this.chain;
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      let waited = 0;
      while (true) {
        signal?.throwIfAborted();
        const now = Date.now();
        this.prune(now);
        const used = this.entries.reduce((s, e) => s + e.tokens, 0);
        if (used + requested <= this.tpmLimit || !this.entries.length) {
          const entry: UsageEntry = { at: now, tokens: requested };
          this.entries.push(entry);
          return entry;
        }
        const oldest = this.entries[0];
        const neededMs = Math.max(250, oldest.at + this.windowMs - now + 150);
        const remainingWait = this.maxWaitMs - waited;
        if (remainingWait <= 0)
          throw Object.assign(new Error("Groq capacity wait exceeded"), {
            statusCode: 429,
          });
        const stepWait = Math.min(neededMs, remainingWait);
        onWait?.(stepWait);
        await sleep(stepWait, undefined, { signal });
        waited += stepWait;
      }
    } finally {
      release();
    }
  }

  reconcile(entry: UsageEntry, actualTokens?: number) {
    if (
      typeof actualTokens === "number" &&
      Number.isFinite(actualTokens) &&
      actualTokens > 0
    ) {
      entry.tokens = Math.min(this.tpmLimit, Math.ceil(actualTokens));
    }
  }

  reset() {
    this.entries = [];
  }
}

export const groqTpmLimiter = new GroqTpmLimiter({
  tpmLimit: TOKEN_BUDGET.maxTotal,
  windowMs: 60_000,
  maxWaitMs: 61_000,
});

export async function withGroqBudget<T>(
  estimatedTokens: number,
  fn: () => Promise<{
    result: T;
    actualTokens?: number;
    emittedText?: boolean;
  }>,
  options?: {
    limiter?: GroqTpmLimiter;
    maxRetries?: number;
    onWait?: (message: string) => void;
    signal?: AbortSignal;
  },
): Promise<T> {
  const limiter = options?.limiter ?? groqTpmLimiter;
  const maxRetries = options?.maxRetries ?? 2;
  let attempt = 0;

  while (true) {
    const reservation = await limiter.acquire(
      estimatedTokens,
      (waitMs) => {
        const secs = Math.max(1, Math.ceil(waitMs / 1000));
        options?.onWait?.(`Pacing analysis for model capacity (~${secs}s)…`);
      },
      options?.signal,
    );
    try {
      const { result, actualTokens } = await fn();
      limiter.reconcile(reservation, actualTokens);
      return result;
    } catch (error) {
      const emitted =
        typeof error === "object" &&
        error !== null &&
        "emittedText" in error &&
        Boolean((error as { emittedText?: unknown }).emittedText);
      const retryable =
        !emitted && isRateLimitError(error) && attempt < maxRetries;
      if (!retryable) throw error;
      attempt++;
      const providerWait = extractRetryAfterMs(error);
      const backoffMs = Math.min(
        18_000,
        providerWait ?? 2_000 * Math.pow(2, attempt - 1),
      );
      const secs = Math.max(1, Math.ceil(backoffMs / 1000));
      options?.onWait?.(
        `Model capacity momentarily busy — retrying in ${secs}s…`,
      );
      await sleep(backoffMs, undefined, { signal: options?.signal });
    }
  }
}
