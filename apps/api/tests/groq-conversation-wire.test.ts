import assert from "node:assert/strict";
import test from "node:test";
import { tool } from "ai";
import { z } from "zod";
import { config } from "../src/config.ts";
import { converse } from "../src/providers/reasoning.ts";
import { configured } from "../src/providers/status.ts";
import { groqTpmLimiter } from "../src/providers/token-budget.ts";

type RequestBody = {
  tools?: unknown[];
  tool_choice?: string;
  messages: { role: string; content: unknown }[];
};

function stream(...chunks: unknown[]) {
  return new Response(
    chunks.map((chunk) => "data: " + JSON.stringify(chunk) + "\n\n").join("") +
      "data: [DONE]\n\n",
    { headers: { "content-type": "text/event-stream" } },
  );
}

function lookup(tokens: number, id = "lookup-1") {
  return stream({
    choices: [
      {
        index: 0,
        delta: {
          tool_calls: [
            {
              index: 0,
              id,
              type: "function",
              function: { name: "get_brand_visibility", arguments: "{}" },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
    x_groq: {
      usage: {
        prompt_tokens: tokens,
        completion_tokens: 30,
        total_tokens: tokens + 30,
      },
    },
  });
}

const answer = () =>
  stream({
    choices: [
      {
        index: 0,
        delta: { content: "The report covers 37 answers." },
        finish_reason: "stop",
      },
    ],
  });
const conflict = {
  error: {
    message: "Tool choice is none, but model called a tool",
    type: "invalid_request_error",
  },
};

function fixture(t: test.TestContext, responses: Response[]) {
  const previous = {
    key: config.GROQ_API_KEY,
    model: config.GROQ_MODEL,
    configured: configured.groq,
  };
  configured.groq = true;
  config.GROQ_API_KEY = "local-test-only";
  config.GROQ_MODEL = "openai/gpt-oss-120b";
  groqTpmLimiter.reset();
  t.after(() => {
    config.GROQ_API_KEY = previous.key;
    config.GROQ_MODEL = previous.model;
    configured.groq = previous.configured;
    groqTpmLimiter.reset();
  });
  const requests: RequestBody[] = [];
  const output: string[] = [];
  const execute = t.mock.fn(async () => ({
    summary: "37 answers analyzed",
    count: 37,
  }));
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      const response = responses.shift();
      assert.ok(response, "Unexpected Groq request");
      return response;
    },
  );
  const run = () =>
    converse({
      domain: "example.com",
      profile: {},
      messages: [{ role: "user", content: "How many answers did we analyze?" }],
      tools: {
        get_brand_visibility: tool({ inputSchema: z.object({}), execute }),
      },
      recalledContext: "[EXPERIENCE] Limit work to six hours.",
      onText: (delta) => output.push(delta),
    });
  return { requests, output, execute, run };
}

function checkFinal(body: RequestBody) {
  assert.equal(body.tools, undefined);
  assert.equal(body.tool_choice, undefined);
  const prompt = JSON.stringify(body.messages);
  assert.match(prompt, /37 answers analyzed/);
  assert.match(prompt, /six hours/);
  assert.match(prompt, /How many answers/);
  assert.doesNotMatch(prompt, /call record_user_feedback/);
}

test("Groq final synthesis removes tool definitions and choice while keeping evidence", async (t) => {
  const { requests, run, execute, output } = fixture(t, [
    lookup(5700),
    answer(),
  ]);
  await run();
  assert.equal(requests.length, 2);
  assert.equal(requests[0].tool_choice, "auto");
  assert.equal(execute.mock.callCount(), 1);
  checkFinal(requests[1]);
  assert.deepEqual(output, ["The report covers 37 answers."]);
});

test("four tool rounds end with a text-only Groq request", async (t) => {
  const { requests, run, output } = fixture(t, [
    ...Array.from({ length: 4 }, (_, i) => lookup(500, "call-" + i)),
    answer(),
  ]);
  await run();
  assert.equal(requests.length, 5);
  assert.ok(
    requests.slice(0, 4).every((request) => request.tool_choice === "auto"),
  );
  checkFinal(requests[4]);
  assert.deepEqual(output, ["The report covers 37 answers."]);
});

test("Groq stream tool-choice rejection recovers once without replaying tools", async (t) => {
  const { requests, run, execute, output } = fixture(t, [
    lookup(500),
    stream(conflict),
    answer(),
  ]);
  await run();
  assert.equal(requests.length, 3);
  assert.equal(execute.mock.callCount(), 1);
  checkFinal(requests[2]);
  assert.deepEqual(output, ["The report covers 37 answers."]);
});

test("a partially streamed answer is never duplicated on a tool conflict", async (t) => {
  const { requests, run, output } = fixture(t, [
    stream(
      { choices: [{ index: 0, delta: { content: "Already streamed." } }] },
      conflict,
    ),
  ]);
  await assert.rejects(run);
  assert.equal(requests.length, 1);
  assert.deepEqual(output, ["Already streamed."]);
});
