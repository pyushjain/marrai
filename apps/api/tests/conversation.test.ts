import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import type { AxiomEvent, AxiomTurn, Entry } from "@marrai/contracts";
import type { NewEntry, Store } from "../src/db.ts";
import type { ConversationProvider } from "../src/providers/reasoning.ts";
import { learningRoutes } from "../src/workflows/routes.ts";
import { conversationRoutes } from "../src/workflows/conversation-routes.ts";
import { answerConversation } from "../src/workflows/conversation.ts";

function fixture(provider: ConversationProvider) {
  const records: (Entry & { dedupe?: string })[] = [];
  const jobs: { id: string; kind: string; payload: object }[] = [];
  const conversations: {
    id: string;
    title: string;
    saved: boolean;
    updated_at: string;
  }[] = [];
  const store = {
    project: { id: randomUUID(), domain: "example.com", profile: {} },
    db: {
      async query(sql: string, args: unknown[]) {
        if (sql.includes("insert into marrai.conversations")) {
          const [projectId, id, title] = args as [string, string, string];
          if (
            !conversations.some(
              (c) => c.id === id && projectId === store.project.id,
            )
          )
            conversations.push({
              id,
              title,
              saved: false,
              updated_at: new Date().toISOString(),
            });
          else {
            const row = conversations.find((c) => c.id === id)!;
            row.updated_at = new Date().toISOString();
          }
          return { rows: [] };
        }
        if (sql.includes("from marrai.conversations c")) {
          const [, query, pattern] = args as [string, string, string];
          const like = new RegExp(
            pattern.slice(1, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "i",
          );
          return {
            rows: conversations
              .map((c) => ({
                ...c,
                updatedAt: c.updated_at,
                turnCount: records.filter(
                  (r) =>
                    r.kind === "axiom_turn" &&
                    r.body.thread === c.id &&
                    r.status,
                ).length,
              }))
              .filter(
                (c) =>
                  !query ||
                  like.test(c.title) ||
                  records.some(
                    (r) =>
                      r.kind === "axiom_turn" &&
                      r.body.thread === c.id &&
                      (String(r.body.question).match(like) ||
                        String(r.body.answer).match(like)),
                  ),
              )
              .sort(
                (a, b) =>
                  Number(b.saved) - Number(a.saved) ||
                  b.updated_at.localeCompare(a.updated_at),
              ),
          };
        }
        if (
          sql.includes("update marrai.conversations set\n           title=")
        ) {
          const [, id, title, saved] = args as [
            string,
            string,
            string | null,
            boolean | null,
          ];
          const row = conversations.find((c) => c.id === id);
          if (!row) return { rows: [] };
          if (title !== null) row.title = title;
          if (saved !== null) row.saved = saved;
          row.updated_at = new Date().toISOString();
          return { rows: [{ ...row, updatedAt: row.updated_at }] };
        }
        if (sql.includes("update marrai.conversations set updated_at=now()"))
          return { rows: [] };
        if (sql.includes("delete from marrai.records")) {
          for (let i = records.length - 1; i >= 0; i--)
            if (
              records[i].kind === "axiom_turn" &&
              records[i].body.thread === args[1]
            )
              records.splice(i, 1);
          return { rows: [] };
        }
        if (sql.includes("delete from marrai.conversations")) {
          const index = conversations.findIndex((c) => c.id === args[1]);
          if (index >= 0) conversations.splice(index, 1);
          return { rows: [] };
        }
        if (sql.includes("set status='running',body=$3")) {
          const row = records.find((r) => r.id === args[1]);
          if (!row) return { rows: [] };
          Object.assign(row, {
            status: "running",
            body: args[2],
            observed_at: new Date().toISOString(),
          });
          return { rows: [row] };
        }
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
        if (sql.includes("insert into marrai.jobs")) {
          jobs.push({
            id: String(args[1]),
            kind: "retain",
            payload: args[2] as object,
          });
          return { rows: [{ lease: randomUUID() }] };
        }
        if (sql.includes("update marrai.jobs"))
          return { rows: [], rowCount: 1 };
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
  learningRoutes(app, async () => store as unknown as Store);
  conversationRoutes(
    app,
    async () => store as unknown as Store,
    (s, messages, onText, _provider, onProgress, options) =>
      answerConversation(s, messages, onText, provider, onProgress, options),
  );
  const path = "/v1/projects/test/conversations/main";
  return {
    app,
    jobs,
    records,
    conversations,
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
      assert.equal(tools.start_investigation, undefined);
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

test("multiple inline tools preserve evidence and approval cards and queue only learned experience", async (t) => {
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
  assert.deepEqual(
    jobs.map((j) => j.kind),
    ["retain"],
  );
  assert.equal(turn.memoryRetention?.status, "queued");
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
  assert.ok(Array.isArray(result.followUps) && result.followUps.length > 0);
  assert.ok(
    Array.isArray(turn.suggestedFollowUps) &&
      turn.suggestedFollowUps.length > 0,
  );
  assert.ok(typeof turn.createdAt === "string");
});

test("chats can be listed, searched, renamed, saved and deleted", async (t) => {
  const { app, records } = fixture(async ({ onText }) => {
    onText("Useful answer.");
    return metadata;
  });
  t.after(() => app.close());
  const id = randomUUID();
  const chatPath = `/v1/projects/test/conversations/${id}`;
  await app.inject({
    method: "POST",
    url: chatPath + "/messages",
    payload: { question: "How is our visibility trending?" },
  });
  const list = (await app.inject("/v1/projects/test/conversations")).json<
    { id: string; title: string; saved: boolean; turnCount: number }[]
  >();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, id);
  assert.equal(list[0].title, "How is our visibility trending?");
  assert.equal(list[0].turnCount, 1);

  const renamed = await app.inject({
    method: "PATCH",
    url: chatPath,
    payload: { title: "Visibility trend review", saved: true },
  });
  assert.equal(renamed.statusCode, 200);
  assert.equal(renamed.json().title, "Visibility trend review");
  assert.equal(renamed.json().saved, true);
  assert.equal(
    (await app.inject("/v1/projects/test/conversations?query=trend")).json()[0]
      .id,
    id,
  );
  assert.equal(
    (await app.inject("/v1/projects/test/conversations?query=missing")).json()
      .length,
    0,
  );
  const deleted = await app.inject({ method: "DELETE", url: chatPath });
  assert.equal(deleted.statusCode, 200);
  assert.equal(records.length, 0);
  assert.equal(
    (await app.inject("/v1/projects/test/conversations")).json().length,
    0,
  );
  assert.equal(
    (await app.inject("/v1/projects/test/conversations/main")).statusCode,
    200,
  );
});

test("a failed response can be retried in place", async (t) => {
  let call = 0;
  const { app, path, records, conversations, send } = fixture(
    async ({ onText }) => {
      if (call++ === 0) throw new Error("provider unavailable");
      onText("Recovered answer.");
      return metadata;
    },
  );
  t.after(() => app.close());
  const events = await send("Summarize the latest audit");
  const failed = events.at(-1);
  assert.ok(failed?.type === "turn");
  assert.equal(failed.turn.status, "failed");
  assert.equal(records.length, 1);
  assert.equal(conversations.length, 1);
  const retried = await app.inject({
    method: "POST",
    url: `${path}/turns/${failed.turn.id}/retry`,
  });
  assert.equal(retried.statusCode, 200, retried.body);
  const retryEvents = retried.body
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AxiomEvent);
  const final = retryEvents.at(-1);
  assert.ok(final?.type === "turn");
  assert.equal(final.turn.id, failed.turn.id);
  assert.equal(final.turn.status, "completed");
  assert.equal(final.turn.answer, "Recovered answer.");
  assert.equal(records.length, 1);
  assert.equal(conversations.length, 1);
});

test("memory OFF omits Hindsight tools, records disabled activity", async (t) => {
  const seenModes: (boolean | undefined)[] = [];
  const { app, jobs, path } = fixture(
    async ({ tools, memoryEnabled, onText }) => {
      seenModes.push(memoryEnabled);
      assert.equal(memoryEnabled, false);
      assert.equal(tools.recall_business_experience, undefined);
      assert.equal(tools.record_user_feedback, undefined);
      assert.ok(tools.get_brand_visibility);
      assert.equal(tools.start_investigation, undefined);
      onText("Stateless recommendation from live workspace data.");
      return metadata;
    },
  );
  t.after(() => app.close());

  const res = await app.inject({
    method: "POST",
    url: path + "/messages",
    payload: {
      question: "Which AI search visibility improvements should we prioritize?",
      memoryEnabled: false,
    },
  });
  assert.equal(res.statusCode, 200, res.body);
  const events = res.body
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AxiomEvent);
  const final = events.at(-1);
  assert.ok(final?.type === "turn");
  assert.equal(final.turn.memoryEnabled, false);
  assert.ok(
    final.turn.memoryActivity?.some((step) => step.phase === "disabled"),
  );
  assert.deepEqual(seenModes, [false]);
  assert.equal(jobs.length, 0);
});

test("on-demand turn comparison runs opposite memory mode and persists diff on the turn", async (t) => {
  const modes: (boolean | undefined)[] = [];
  const { app, path } = fixture(async ({ memoryEnabled, onText }) => {
    modes.push(memoryEnabled);
    onText(
      memoryEnabled
        ? "Focus on comparison landing pages with first-party proof, avoiding the rejected metadata rewrite."
        : "Update site metadata across product pages to improve visibility.",
    );
    return metadata;
  });
  t.after(() => app.close());

  const firstRes = await app.inject({
    method: "POST",
    url: path + "/messages",
    payload: {
      question: "Which AI search visibility improvements should we prioritize?",
      memoryEnabled: false,
    },
  });
  assert.equal(firstRes.statusCode, 200);
  const firstEvents = firstRes.body
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AxiomEvent);
  const turnEvent = firstEvents.at(-1);
  assert.ok(turnEvent?.type === "turn");
  const turnId = turnEvent.turn.id;
  assert.equal(
    modes.length,
    1,
    "Initial message must not auto-run two responses",
  );

  const compareRes = await app.inject({
    method: "POST",
    url: `${path}/turns/${turnId}/compare`,
    payload: {},
  });
  assert.equal(compareRes.statusCode, 200, compareRes.body);
  assert.deepEqual(modes, [false, true]);

  const history = (await app.inject(path)).json<AxiomTurn[]>();
  assert.equal(history[0].comparison?.status, "completed");
  assert.equal(history[0].comparison?.withoutMemory?.memoryEnabled, false);
  assert.equal(history[0].comparison?.withMemory?.memoryEnabled, true);
  assert.ok(
    (history[0].comparison?.diff?.recommendationDifferences.length ?? 0) > 0,
  );
});

test("turn feedback and regenerate update the turn in place", async (t) => {
  let count = 0;
  const { app, path } = fixture(async ({ onText }) => {
    count++;
    onText(`Response v${count}`);
    return metadata;
  });
  t.after(() => app.close());

  const res = await app.inject({
    method: "POST",
    url: path + "/messages",
    payload: { question: "Summarize visibility", memoryEnabled: true },
  });
  const first = res.body
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AxiomEvent)
    .at(-1);
  assert.ok(first?.type === "turn");

  const fb = await app.inject({
    method: "PATCH",
    url: `${path}/turns/${first.turn.id}/feedback`,
    payload: { feedback: "up" },
  });
  assert.equal(fb.statusCode, 200);
  assert.equal(fb.json<AxiomTurn>().feedback, "up");

  const regen = await app.inject({
    method: "POST",
    url: `${path}/turns/${first.turn.id}/regenerate`,
    payload: { memoryEnabled: false },
  });
  assert.equal(regen.statusCode, 200);
  const regenFinal = regen.body
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AxiomEvent)
    .at(-1);
  assert.ok(regenFinal?.type === "turn");
  assert.equal(regenFinal.turn.answer, "Response v2");
  assert.equal(regenFinal.turn.memoryEnabled, false);
});

import { plainTextSummary } from "../src/workflows/ui-builder.ts";
import { memory } from "../src/providers/memory.ts";
test("ordinary questions retrieve native memories before Groq, greetings skip recall", async () => {
  const s = {
    project: { id: randomUUID(), domain: "example.com", profile: {} },
  } as Store;
  let calls = 0;
  for (const question of ["hello!", "How do we stack up?"]) {
    await answerConversation(
      s,
      [{ role: "user", content: question }],
      () => {},
      async (input) => {
        assert.equal(input.tools.start_investigation, undefined);
        if (question.startsWith("How"))
          assert.match(input.recalledContext!, /\[OBSERVATION\]/);
        else assert.equal(input.recalledContext, undefined);
        input.onText("A reply.");
        return metadata;
      },
      undefined,
      {
        recall: async () => {
          calls++;
          return [
            {
              id: "native",
              text: "New lesson",
              category: "unknown",
              origin: "unknown",
              at: null,
              factType: "observation",
            },
          ];
        },
      },
    );
  }
  assert.equal(calls, 1);
});
test("plain artifact summary excludes raw markdown tables", () => {
  assert.equal(
    plainTextSummary(
      "# **Revenue**\n| Name | Value |\n| --- | --- |\n| x | y |\nSee [proof](https://example.com) and _check_ `counts`.",
    ),
    "Revenue See proof and check counts.",
  );
});
test("saving feedback writes a real source and waits for ingestion", async (t) => {
  const { app, path, send, records } = fixture(async ({ onText }) => {
    onText("Compare the two plans.");
    return metadata;
  });
  t.after(() => app.close());
  t.mock.method(memory, "provision", async () => {});
  const retain = t.mock.method(memory, "retain", async () => ({
    confirmedAt: new Date().toISOString(),
  }));
  await send("Which plan?");
  const turn = records.find((r) => r.kind === "axiom_turn")!;
  const res = await app.inject({
    method: "PATCH",
    url: path + "/turns/" + turn.id + "/feedback",
    payload: { feedback: "down", note: "No budget." },
  });
  assert.equal(res.json().memoryRetention.status, "retained");
  assert.equal(
    records.find((r) => r.kind === "feedback")?.id,
    retain.mock.calls[0].arguments[1]!.sourceId,
  );
  assert.match(
    retain.mock.calls[0].arguments[1]!.text,
    /^I .*rejected.*No budget/,
  );
});

test("manual saves report queued status without a receipt when retention fails", async (t) => {
  const { app, records, jobs } = fixture(async () => metadata);
  t.after(() => app.close());
  t.mock.method(memory, "provision", async () => {});
  t.mock.method(memory, "retain", async () => {
    throw Error("Unavailable");
  });
  const response = await app.inject({
    method: "POST",
    url: "/v1/projects/test/memory/experiences",
    payload: { category: "constraint", title: "Budget", text: "One writer." },
  });
  assert.equal(response.statusCode, 202, response.body);
  assert.equal(response.json().receipt, null);
  assert.equal(response.json().sourceId, records[0].id);
  assert.equal(jobs[0].id, records[0].id);
});
