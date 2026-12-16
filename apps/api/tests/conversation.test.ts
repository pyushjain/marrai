import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import type { AxiomEvent, AxiomTurn, Entry } from "@marrai/contracts";
import type { NewEntry, Store } from "../src/db.ts";
import type { ConversationProvider } from "../src/providers/reasoning.ts";
import { conversationRoutes } from "../src/workflows/conversation-routes.ts";
import { answerConversation } from "../src/workflows/conversation.ts";

function fixture(provider: ConversationProvider) {
  const records: (Entry & { dedupe?: string })[] = [];
  const jobs: { id: string; kind: string; payload: object }[] = [];
  const store = {
    project: { id: randomUUID(), domain: "example.com", profile: {} },
    db: {
      async query(sql: string, args: unknown[]) {
        if (sql.includes("body->>'thread'=$2"))
          return {
            rows: records.filter(
              (r) => r.kind === "axiom_turn" && r.body.thread === args[1],
            ),
          };
        if (sql.includes("id=any"))
          return {
            rows: records.filter((r) => (args[1] as string[]).includes(r.id)),
          };
        if (sql.includes("count(*)")) return { rows: [{ n: jobs.length }] };
        if (sql.includes("pg_advisory_xact_lock") || sql.includes("for update"))
          return { rows: [] };
        throw Error("Unexpected query: " + sql);
      },
    },
    async list(kind: string) {
      return records.filter((row) => row.kind === kind);
    },
    async atomic<T>(fn: (tx: Store) => Promise<T>) {
      return fn(store as unknown as Store);
    },
    async add(entry: NewEntry) {
      const row = {
        id: randomUUID(),
        project_id: store.project.id,
        kind: entry.kind,
        title: entry.title,
        body: entry.body as Record<string, unknown>,
        status: entry.status ?? "completed",
        origin: "live" as const,
        provider: entry.provider ?? "operator",
        observed_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        dedupe: entry.key,
      };
      records.push(row);
      return row;
    },
    async update(id: string, status: string, body: Record<string, unknown>) {
      const row = records.find((r) => r.id === id)!;
      Object.assign(row, { status, body });
      return row;
    },
    async enqueue(id: string, kind: string, payload: object) {
      jobs.push({ id, kind, payload });
    },
  };
  const app = Fastify();
  conversationRoutes(
    app,
    async () => store as unknown as Store,
    (s, messages, onText, queue) =>
      answerConversation(s, messages, onText, queue, provider),
  );
  const path = "/v1/projects/test/conversations/main";
  return {
    app,
    jobs,
    records,
    path,
    async send(question: string, key = randomUUID()) {
      const response = await app.inject({
        method: "POST",
        url: path + "/messages",
        payload: { question },
        headers: { "idempotency-key": key },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.match(response.headers["content-type"]!, /application\/x-ndjson/);
      return response.body
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as AxiomEvent);
    },
  };
}

const metadata = { model: "test", provider: "fixture", usage: {} };

test("greetings, explanations and contextual follow-ups stream without creating investigation jobs", async (t) => {
  const questions = [
    "hello",
    "Explain share of voice in marketing",
    "Can you give a simpler example?",
    "thanks",
  ];
  const answers = [
    "Hello! How can I help?",
    "Share of voice compares your presence to the market.",
    "Two of ten mentions is a 20% share.",
    "You're welcome.",
  ];
  let call = 0;
  const { app, jobs, records, path, send } = fixture(
    async ({ messages, tools, onText }) => {
      assert.ok(tools.start_investigation);
      assert.deepEqual(
        messages,
        questions
          .slice(0, call + 1)
          .flatMap((content, i) => [
            { role: "user", content },
            ...(i < call ? [{ role: "assistant", content: answers[i] }] : []),
          ]),
      );
      const answer = answers[call++];
      onText(answer.slice(0, 4));
      onText(answer.slice(4));
      return metadata;
    },
  );
  t.after(() => app.close());
  for (const [i, question] of questions.entries()) {
    const key = randomUUID();
    const events = await send(question, key);
    assert.deepEqual(
      events.map((e) => e.type),
      ["turn", "text", "text", "turn"],
    );
    assert.ok(events.at(-1)?.type === "turn");
    assert.equal(
      events
        .filter((e) => e.type === "text")
        .map((e) => e.delta)
        .join(""),
      answers[i],
    );
    assert.equal((await send(question, key)).length, 1);
  }
  const history = (await app.inject(path)).json<AxiomTurn[]>();
  assert.deepEqual(
    history.map((turn) => turn.answer),
    answers,
  );
  assert.ok(history.every((turn) => turn.status === "completed"));
  assert.deepEqual(jobs, []);
  assert.ok(records.every((r) => r.kind === "axiom_turn"));
});

test("only an explicit investigation tool queues work and its result stays in the same chat", async (t) => {
  const task =
    "Analyze visibility, citation gaps and site issues across competitors";
  const { app, jobs, records, path, send } = fixture(
    async ({ tools, onText }) => {
      const execute = tools.start_investigation.execute!;
      const options = { toolCallId: "job", messages: [], context: undefined };
      const result = await execute({ task }, options);
      assert.deepEqual(await execute({ task }, options), result);
      onText("I’ll run the analysis in the background.");
      return metadata;
    },
  );
  t.after(() => app.close());
  await send(task);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].payload, {
    task,
    transcript: [{ role: "user", content: task }],
  });
  const job = records.find(({ id }) => id === jobs[0].id)!;
  job.status = "completed";
  job.body = {
    task,
    summary: "The citation gap is concentrated in comparison prompts.",
  };
  const [turn] = (await app.inject(path)).json<AxiomTurn[]>();
  assert.equal(turn.investigations[0].id, job.id);
  assert.equal(turn.investigations[0].body.summary, job.body.summary);
});

test("multiple inline tools preserve evidence and approval cards without queuing work", async (t) => {
  const options = { toolCallId: "inline", messages: [], context: undefined };
  const { app, records, jobs, path, send } = fixture(
    async ({ tools, onText }) => {
      const audit = await tools.get_site_audit.execute!({}, options);
      assert.match(audit.summary, /Audited 1 pages/);
      const feedback = await tools.record_user_feedback.execute!(
        { feedback: "Prioritize comparison pages." },
        options,
      );
      assert.ok(feedback.data.approvalId);
      onText(
        "The latest audit covered one page. Confirm if you want me to retain your feedback.",
      );
      return metadata;
    },
  );
  t.after(() => app.close());
  const id = randomUUID();
  records.push({
    id,
    project_id: randomUUID(),
    kind: "scan",
    title: "Latest audit",
    status: "completed",
    origin: "live",
    provider: "fixture",
    observed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    body: {
      summary: "Audit completed.",
      pages: [{ url: "https://example.com", issues: [] }],
    },
  });
  await send(
    "Summarize our current site audit and save my decision to prioritize comparison pages.",
  );
  const [turn] = (await app.inject(path)).json<AxiomTurn[]>();
  assert.deepEqual(jobs, []);
  assert.equal(turn.investigations.length, 1);
  const result = turn.investigations[0].body;
  assert.ok(
    Array.isArray(result.cards) &&
      result.cards.some((card) => card.kind === "approval"),
  );
  assert.ok(
    Array.isArray(result.evidence) &&
      result.evidence.some((source) => source.id === id),
  );
  assert.ok(
    Array.isArray(result.approvals) &&
      result.approvals.every((approval) => approval.status === "pending"),
  );
});
