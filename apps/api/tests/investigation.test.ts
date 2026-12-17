import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type {
  Entry,
  InvestigationResult,
  MemoryUnit,
  Project,
} from "@marrai/contracts";
import { buildApp } from "../src/app.ts";
import { Store, database, pool, syncProject } from "../src/db.ts";
import { ApiError } from "../src/errors.ts";
import { workOne } from "../src/jobs.ts";
import type {
  InvestigationPlanInput,
  InvestigationProvider,
  InvestigationSynthesisInput,
} from "../src/providers/reasoning.ts";
import { fallbackPlan, investigateTask } from "../src/workflows/investigation.ts";

after(async () => {
  await pool.end();
});

function fakeProvider(steps: { tool: string; input: Record<string, unknown> }[]) {
  const provider: InvestigationProvider & {
    planInput?: InvestigationPlanInput;
    synthInput?: InvestigationSynthesisInput;
  } = {
    async plan(input) {
      provider.planInput = input;
      return {
        plan: { title: "Investigate project evidence", steps },
        provider: "fixture",
        model: "fixture-plan",
        usage: { inputTokens: 100, outputTokens: 20 },
      };
    },
    async synthesize(input) {
      provider.synthInput = input;
      const evidence = input.evidence[0];
      const memory = input.memories[0];
      const ids = [
        ...(evidence ? [evidence.id] : []),
        ...(memory?.sourceId ? [memory.sourceId] : []),
      ];
      return {
        synthesis: {
          summary: "Grounded summary from recorded project evidence.",
          highlights: ["Measured evidence reviewed"],
          findings: [
            {
              title: "Grounded finding",
              detail: "Details are tied to recorded project evidence.",
              severity: "high",
              evidenceIds: ids,
            },
          ],
          brief: {
            targetPage: "/compare",
            angle: "Sourced comparison",
            outline: ["What changed", "Evidence"],
            notes: "Use only measured claims.",
          },
          followUps: ["Compare with the previous month", "Which page should change first?"],
          evidenceIds: ids,
        },
        provider: "fixture",
        model: "fixture-synthesis",
        usage: { inputTokens: 200, outputTokens: 50, reasoningTokens: 4 },
      };
    },
  };
  return provider;
}
async function seedVisibility(s: Store, p: Project) {
  const prompt = (await s.list("prompt"))[0];
  assert.ok(prompt, "expected initial prompt");
  const now = new Date().toISOString();
  await s.add({
    kind: "visibility",
    title: prompt.title,
    provider: "Bright Data",
    origin: "live",
    key: "fixture-visibility",
    body: {
      promptId: prompt.id,
      prompt: prompt.title,
      provider: "Bright Data",
      model: "Web interface",
      at: now,
      text: "1. **Acme** — Shared inbox\n2. **Beta** — Team support",
      counts: { "acme.test": 1, "beta.test": 1 },
      recommended: null,
      capture: {
        platform: "chatgpt",
        country: "US",
        snapshotId: "sd_fixture",
        citationsObserved: true,
      },
      citations: [
        {
          url: "https://acme.test/a",
          original: "https://acme.test/a",
          domain: "acme.test",
        },
        {
          url: "https://beta.test/b",
          original: "https://beta.test/b",
          domain: "beta.test",
        },
      ],
      linkedSources: [],
    },
  });
  return p;
}
test("fallback router selects a deterministic plan from the question", () => {
  const plan = fallbackPlan("Which citation gaps should we fix in our site audit?");
  assert.ok(!plan.steps.some((step) => step.tool === "get_brand_visibility"));
  const names = plan.steps.map((s) => s.tool);
  assert.ok(names.includes("get_site_audit"));
  assert.ok(names.includes("generate_action_plan") === false);
  assert.ok(names.length <= 5);
  assert.equal(plan.title.length <= 90, true);
});
test(
  "PostgreSQL: investigation orchestrator runs grounded tools, cites evidence and prepares approvals",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const org = "org_" + randomUUID().replaceAll("-", "");
    const p = await syncProject(org, {
      domain: "acme.test",
      competitors: ["beta.test"],
      initialPrompt: "Which support tools should we use?",
    });
    const s = new Store(p);
    try {
      await seedVisibility(s, p);
      const scan = await s.add({
        kind: "scan",
        title: "Latest site audit",
        provider: "fixture",
        status: "completed",
        body: {
          summary: "Two pages need metadata fixes.",
          pages: [
            { url: "https://acme.test/a", status: 200, issues: ["Missing title"] },
            { url: "https://acme.test/b", status: 200, issues: ["Missing title"] },
          ],
        },
      });
      const context = await s.add({
        kind: "context",
        title: "Confirmed constraint",
        body: { summary: "Only one writer is available." },
      });
      const memory: MemoryUnit = {
        id: "memory-1",
        text: "Only one writer is available for content changes.",
        sourceId: context.id,
        category: "constraint",
        at: new Date().toISOString(),
        origin: "live",
      };
      const ai = fakeProvider([
        { tool: "get_brand_visibility", input: { days: 30 } },
        { tool: "analyze_competitors", input: { days: 30 } },
        { tool: "get_site_audit", input: {} },
        { tool: "recall_business_experience", input: { query: "constraints" } },
        { tool: "generate_action_plan", input: {} },
        { tool: "audit_competitor", input: { domain: "beta.test" } },
        { tool: "record_user_feedback", input: { feedback: "Prioritize the comparison page." } },
      ]);
      const result = await investigateTask(s, "How is our AI visibility and what should we fix?", ai, async () => [memory]);
      assert.equal(result.title, "Investigate project evidence");
      assert.equal(result.modelCalls, 2);
      assert.equal(result.usage.inputTokens, 300);
      assert.equal(result.usage.outputTokens, 70);
      assert.equal(result.usage.reasoningTokens, 4);
    assert.equal(result.memoryUsed, true);
    assert.equal(result.memoryRecall, "retrieved");
      assert.deepEqual(result.layout, {
        order: [],
        collapsed: [],
        pinned: ["card-summary"],
      });
      assert.equal(result.memories[0]?.sourceId, context.id);
      assert.ok(result.evidence.some((e) => e.id === scan.id), "audit evidence is retained");
    const kinds = result.cards.map((c) => c.kind);
    assert.ok(result.cards.some((c) => c.kind === "metrics" && c.period?.from && c.period.to));
      for (const kind of ["summary", "findings", "brief", "metrics", "trend", "comparison", "breakdown", "actions", "approval"])
        assert.ok(kinds.includes(kind as never), `missing ${kind} card`);
      assert.equal(result.approvals.length, 2);
      assert.deepEqual(result.approvals.map((a) => a.action).sort(), ["audit_competitor", "record_user_feedback"]);
      assert.ok(result.events.some((e) => e.kind === "approval"));
      assert.ok(result.events.some((e) => e.kind === "completed"));
      const evidenceIds = new Set(result.evidence.map((e) => e.id));
      for (const card of result.cards)
        for (const id of card.evidenceIds)
          assert.ok(
            evidenceIds.has(id) || result.memories.some((m) => m.sourceId === id),
            `card ${card.id} references available evidence`,
          );
      assert.ok(ai.synthInput?.evidence.some((e) => e.id === scan.id));
      assert.equal(ai.synthInput?.memories[0]?.sourceId, context.id);

      const run = await s.add({
        kind: "investigation",
        title: result.title,
        body: result,
      });
      const secondAi = fakeProvider([
        { tool: "get_brand_visibility", input: { days: 30 } },
      ]);
      const second = await investigateTask(
        new Store(p),
        "Summarize visibility again",
        secondAi,
        async () => [],
        run.id,
      );
      assert.equal(second.parentId, run.id);
      assert.equal(secondAi.planInput?.conversation?.question, result.task);
      assert.equal(secondAi.synthInput?.conversation?.summary, result.summary);
    assert.equal(second.modelCalls, 2);
    assert.equal(second.memoryRecall, "not_requested");
    const noMatch = await investigateTask(s, "Which past decisions apply?", fakeProvider([
      { tool: "recall_business_experience", input: { query: "past decisions" } },
    ]), async () => []);
    assert.equal(noMatch.memoryRecall, "no_matches");
      assert.equal(secondAi.planInput?.history[0]?.title, run.title);
      let fallbackCalls = 0;
      const fallbackProvider: InvestigationProvider = {
        async plan() {
          fallbackCalls++;
          throw new Error("malformed model output");
        },
        synthesize: (input) => {
          const base = fakeProvider([]);
          return base.synthesize(input);
        },
      };
      const routed = await investigateTask(
        s,
        "Which site audit issues should we fix?",
        fallbackProvider,
        async () => [],
      );
      assert.equal(fallbackCalls, 1);
      assert.equal(routed.modelCalls, 1);
      assert.equal(routed.provider, "fixture");
      assert.ok(routed.events.some((e) => e.label === "Reviewed the latest site audit"));
      await assert.rejects(
        investigateTask(
          s,
          "Check visibility",
          {
            async plan() {
              throw new ApiError(503, "temporarily_unavailable", "AI unavailable");
            },
            synthesize: () => Promise.reject(new Error("not called")),
          },
          async () => [],
        ),
        (error: unknown) =>
          error instanceof ApiError &&
          error.code === "temporarily_unavailable",
      );
    } finally {
      await database().query("delete from marrai.projects where id=$1", [p.id]);
    }
  },
);
test(
  "PostgreSQL REST: investigation queue, approval idempotency, feedback and tenant isolation",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const org = "org_" + randomUUID().replaceAll("-", "");
    const other = "org_" + randomUUID().replaceAll("-", "");
    const app = await buildApp({
      verify: async (h) => {
        if (h !== "Bearer test") throw new ApiError(401, "unauthorized", "Invalid");
        return "u";
      },
      member: async (_, v) => {
        if (![org, other].includes(v))
          throw new ApiError(403, "forbidden", "Wrong org");
      },
      metadata: async (v) => ({
        domain: v === org ? "acme.test" : "other.test",
        competitors: v === org ? ["beta.test"] : [],
        initialPrompt: v === org ? "Which support tools should we use?" : "Other prompt",
      }),
      organizations: async () => [org, other],
    });
    const root = "/v1/projects/" + org;
    const otherRoot = "/v1/projects/" + other;
    const headers = { authorization: "Bearer test" };
    const storeFor = async (v: string) => new Store((await database().query<Project>("select * from marrai.projects where org_id=$1", [v])).rows[0]);
    const processJobs = async (ai: InvestigationProvider, recall: () => Promise<MemoryUnit[]>) => {
      const table = {
        retain: async () => ({}),
        investigation: async (s: Store, payload: Record<string, unknown>) =>
          investigateTask(s, String(payload.task), ai, recall),
      };
      while (await workOne(table as never)) {
        /* drain isolated test jobs */
      }
    };
    try {
      for (const v of [org, other]) {
        const res = await app.inject({
          method: "POST",
          url: "/v1/projects",
          headers,
          payload: { organizationId: v },
        });
        assert.equal(res.statusCode, 200);
      }
      const invalid = await app.inject({
        method: "POST",
        url: root + "/investigations",
        headers,
        payload: { task: "" },
      });
      assert.equal(invalid.statusCode, 400);
      const queued = await app.inject({
        method: "POST",
        url: root + "/investigations",
        headers,
        payload: { task: "Show my AI visibility and record my feedback: prioritize the comparison page." },
      });
      assert.equal(queued.statusCode, 200);
      const invId = queued.json().id as string;
      assert.equal(queued.json().status, "queued");
      assert.equal(
        (await app.inject({ url: `${otherRoot}/investigations/${invId}`, headers })).statusCode,
        404,
      );
      assert.equal(
        (await app.inject({ method: "PATCH", url: `${otherRoot}/investigations/${invId}`, headers, payload: { title: "Stolen" } })).statusCode,
        404,
      );
      const orgStore = await storeFor(org);
      await seedVisibility(orgStore, orgStore.project);
      const ai = fakeProvider([
        { tool: "get_brand_visibility", input: { days: 30 } },
        { tool: "audit_competitor", input: { domain: "beta.test" } },
        { tool: "record_user_feedback", input: { feedback: "Prioritize the comparison page." } },
      ]);
      await processJobs(ai, async () => []);
      const row = (await app.inject({ url: `${root}/investigations/${invId}`, headers })).json() as Entry<InvestigationResult>;
      assert.equal(row.status, "completed");
      assert.equal(row.body.cards[0].kind, "summary");
      assert.equal(row.body.approvals.length, 2);
      const snapshot = (await app.inject({ url: root + "/workspace", headers })).json();
      assert.equal(snapshot.investigations.length, 1);
      assert.ok(snapshot.investigationSuggestions.some((s: { id: string }) => s.id === "suggestion-visibility"));
      const renamed = await app.inject({
        method: "PATCH",
        url: `${root}/investigations/${invId}`,
        headers,
        payload: { title: "Visibility review", saved: true, layout: { order: ["card-summary"], collapsed: ["card-trend"], pinned: ["card-summary"] } },
      });
      assert.equal(renamed.statusCode, 200);
      assert.equal(renamed.json().title, "Visibility review");
      assert.equal(renamed.json().body.saved, true);
      assert.deepEqual(renamed.json().body.layout.pinned, ["card-summary"]);
      assert.equal(
        (await app.inject({ method: "PATCH", url: `${root}/investigations/${invId}`, headers, payload: {} })).statusCode,
        400,
      );
      const feedbackApproval = row.body.approvals.find((a) => a.action === "record_user_feedback")!;
      const auditApproval = row.body.approvals.find((a) => a.action === "audit_competitor")!;
      assert.equal(
        (await app.inject({
          method: "POST",
          url: `${otherRoot}/investigations/${invId}/approvals/${feedbackApproval.id}`,
          headers,
          payload: { decision: "approved" },
        })).statusCode,
        404,
      );
      const approved = await app.inject({
        method: "POST",
        url: `${root}/investigations/${invId}/approvals/${feedbackApproval.id}`,
        headers,
        payload: { decision: "approved", reason: "Save the feedback." },
      });
      assert.equal(approved.statusCode, 200);
      const decided = approved.json() as Entry<InvestigationResult>;
      const approval = decided.body.approvals.find((a) => a.id === feedbackApproval.id)!;
      assert.equal(approval.status, "approved");
      assert.ok(approval.resultId);
      assert.equal(decided.body.cards.find((c) => c.kind === "approval" && c.approvalId === feedbackApproval.id)?.kind, "approval");
      const replay = await app.inject({
        method: "POST",
        url: `${root}/investigations/${invId}/approvals/${feedbackApproval.id}`,
        headers,
        payload: { decision: "approved" },
      });
      assert.equal(replay.statusCode, 200);
      assert.equal(replay.json().body.approvals.find((a: { id: string }) => a.id === feedbackApproval.id).resultId, approval.resultId);
      assert.equal(
        (await app.inject({
          method: "POST",
          url: `${root}/investigations/${invId}/approvals/${feedbackApproval.id}`,
          headers,
          payload: { decision: "rejected" },
        })).statusCode,
        409,
      );
      const saved = (await orgStore.list("feedback")).filter((e) => e.id === approval.resultId);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].body.feedback, "Prioritize the comparison page.");
      const rejected = await app.inject({
        method: "POST",
        url: `${root}/investigations/${invId}/approvals/${auditApproval.id}`,
        headers,
        payload: { decision: "rejected", reason: "Not now." },
      });
      assert.equal(rejected.statusCode, 200);
      assert.equal(rejected.json().body.approvals.find((a: { id: string }) => a.id === auditApproval.id).status, "rejected");
      assert.equal((await orgStore.list("rival_scan")).length, 0);

      const second = await app.inject({
        method: "POST",
        url: root + "/investigations",
        headers,
        payload: { task: "Audit our competitor" },
      });
      assert.equal(second.statusCode, 200);
      const secondId = second.json().id as string;
      const auditAi = fakeProvider([{ tool: "audit_competitor", input: { domain: "beta.test" } }]);
      await processJobs(auditAi, async () => []);
      const auditRow = (await app.inject({ url: `${root}/investigations/${secondId}`, headers })).json() as Entry<InvestigationResult>;
      assert.equal(auditRow.status, "completed");
      const audit = auditRow.body.approvals[0];
      const queuedAudit = await app.inject({
        method: "POST",
        url: `${root}/investigations/${secondId}/approvals/${audit.id}`,
        headers,
        payload: { decision: "approved" },
      });
      assert.equal(queuedAudit.statusCode, 200);
      const auditResultId = queuedAudit.json().body.approvals[0].resultId as string;
      const replayAudit = await app.inject({
        method: "POST",
        url: `${root}/investigations/${secondId}/approvals/${audit.id}`,
        headers,
        payload: { decision: "approved" },
      });
      assert.equal(replayAudit.json().body.approvals[0].resultId, auditResultId);
      const rivals = await orgStore.list("rival_scan");
      assert.equal(rivals.filter((r) => r.id === auditResultId).length, 1);
      const jobs = await database().query<{ n: number }>(
        "select count(*)::int as n from marrai.jobs where project_id=$1 and kind='rival_scan'",
        [orgStore.project.id],
      );
      assert.equal(jobs.rows[0].n, 1);

      const feedback = await app.inject({
        method: "POST",
        url: `${root}/investigations/${invId}/feedback`,
        headers,
        payload: { decision: "approved", reason: "Useful action plan." },
      });
      assert.equal(feedback.statusCode, 200);
      assert.equal(feedback.json().body.investigationId, invId);
      assert.equal(
        (await app.inject({
          method: "POST",
          url: `${otherRoot}/investigations/${invId}/feedback`,
          headers,
          payload: { decision: "approved", reason: "Wrong workspace." },
        })).statusCode,
        404,
      );
      assert.deepEqual(new Set((await orgStore.list("feedback")).map((e) => e.id)), new Set([approval.resultId, feedback.json().id]));
    } finally {
      await app.close();
      await database().query("delete from marrai.projects where org_id=any($1::text[])", [[org, other]]);
    }
  },
);
