import assert from "node:assert/strict";
import test from "node:test";
import {
  TOKEN_BUDGET,
  GroqTpmLimiter,
  budgetConversation,
  compactToolResultForModel,
  estimateTokens,
  extractRetryAfterMs,
  isRateLimitError,
} from "../src/providers/token-budget.ts";

test("default Groq token budget adheres to 8,000 total / 6,000 input / 1,500 output / 500 buffer", () => {
  assert.equal(TOKEN_BUDGET.maxTotal, 8_000);
  assert.equal(TOKEN_BUDGET.maxInput, 6_000);
  assert.equal(TOKEN_BUDGET.maxOutput, 1_500);
  assert.equal(TOKEN_BUDGET.safetyBuffer, 500);
});

test("budgetConversation preserves the latest question and compacts older turns without mutating input", () => {
  const original = Array.from({ length: 18 }, (_, i) => ({
    role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: `Turn ${i}: ${"detailed visibility commentary ".repeat(65)}`,
  }));
  const latest =
    "Which AI search visibility improvements should we prioritize?";
  original.push({ role: "user", content: latest });
  const snapshot = structuredClone(original);

  const budgeted = budgetConversation({
    system: "You are Axiom, a marketing advisor.",
    workspaceContext: JSON.stringify({ domain: "attio.com" }),
    messages: original,
  });

  assert.deepEqual(
    original,
    snapshot,
    "Caller message array must not be mutated",
  );
  assert.equal(budgeted.messages.at(-1)?.content, latest);
  assert.ok(
    budgeted.omittedCount > 0,
    "Older turns should be omitted under budget",
  );
  assert.ok(
    budgeted.estimatedInputTokens <= TOKEN_BUDGET.maxInput,
    `Expected input <= ${TOKEN_BUDGET.maxInput}, got ${budgeted.estimatedInputTokens}`,
  );
  assert.ok(
    budgeted.estimatedInputTokens +
      budgeted.maxOutputTokens +
      TOKEN_BUDGET.safetyBuffer <=
      TOKEN_BUDGET.maxTotal,
  );
});

test("compactToolResultForModel strips oversized arrays while retaining concise summary", () => {
  const large = {
    summary: "Audited 50 pages with 4 recurring issues.",
    data: {
      observedAt: "2026-12-16T00:00:00Z",
      pageCount: 50,
      issues: Array.from({ length: 12 }, (_, i) => ({
        issue: `Issue ${i}`,
        pages: i + 1,
      })),
      pages: Array.from({ length: 50 }, (_, i) => ({
        url: `https://example.com/page-${i}`,
        html: "x".repeat(500),
      })),
    },
  };
  const compact = compactToolResultForModel("get_site_audit", large, 500);
  assert.ok(estimateTokens(compact) <= 500);
  assert.equal(
    "pages" in ((compact.data as Record<string, unknown>) ?? {}),
    false,
  );
});

test("GroqTpmLimiter tracks sliding-window usage and reconciles actual tokens", async () => {
  const limiter = new GroqTpmLimiter({
    tpmLimit: 8_000,
    windowMs: 60_000,
    maxWaitMs: 500,
  });
  const entry = await limiter.acquire(2_400);
  assert.equal(limiter.currentUsage(), 2_400);
  limiter.reconcile(entry, 1_150);
  assert.equal(limiter.currentUsage(), 1_150);
});

test("rate-limit detection and retry-after parsing recognize Groq headers and messages", () => {
  assert.equal(
    isRateLimitError({ statusCode: 429, message: "Too Many Requests" }),
    true,
  );
  assert.equal(
    isRateLimitError(
      new Error("Rate limit reached for tokens per minute (TPM)"),
    ),
    true,
  );
  assert.equal(
    extractRetryAfterMs({ responseHeaders: { "retry-after": "3" } }),
    3000,
  );
  assert.equal(
    extractRetryAfterMs(new Error("Please try again in 4.5s.")),
    4500,
  );
});

test("capacity wait expiry cannot reserve past the TPM ceiling", async () => {
  const limiter = new GroqTpmLimiter({ maxWaitMs: 0 });
  await limiter.acquire(7800);
  await assert.rejects(limiter.acquire(400), { statusCode: 429 });
  assert.equal(limiter.currentUsage(), 7800);
});

test("prompt compaction gives each returned Hindsight network room", async () => {
  const { compactMemoriesForPrompt } =
    await import("../src/providers/token-budget.ts");
  const input = (
    [
      "experience",
      "experience",
      "experience",
      "experience",
      "observation",
      "world",
    ] as const
  ).map((factType, i) => ({
    id: String(i),
    factType,
    context: "extraction instructions ".repeat(12),
    text: "evidence ".repeat(150),
    origin: "live",
    at: null,
    category: "unknown",
  }));
  const compact = compactMemoriesForPrompt(input, 850);
  assert.deepEqual(
    compact.slice(0, 3).map((m) => m.factType),
    ["experience", "observation", "world"],
  );
  assert.ok(estimateTokens(compact) <= 850);
});
