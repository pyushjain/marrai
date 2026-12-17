import test from "node:test";
import assert from "node:assert/strict";
import { score, tasks } from "../src/evaluation/benchmark.ts";
import {
  demoStore,
  fictional,
  seed,
  seedMemory,
} from "../src/evaluation/demo.ts";
import { database, pool, syncProject } from "../src/db.ts";
import { config } from "../src/config.ts";
test("benchmark distinguishes retrieval, citation validity and absent labels", () => {
  const run = {
    recommendation: {
      evidenceIds: ["known", "absent"],
      action: "Update comparison table",
    },
    memories: [{ sourceId: "known" }],
    evidence: [],
    latencyMs: 140,
    usage: { inputTokens: 27 },
  };
  assert.equal(score(run, ["known"]).historicalSourceRecall, 1);
  assert.equal(score(run, ["known"]).evidenceValidity, 0.5);
  assert.equal(score(run, null).historicalCitationAccuracy, null);
  assert.equal(tasks.length, 10);
});
test(
  "PostgreSQL: repeat seeding preserves source IDs; memory seed is separate and tenant-guarded",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    config.DEMO_MODE = true;
    config.DEMO_ORG_ID = "org_" + crypto.randomUUID().replaceAll("-", "");
    const p = await syncProject(config.DEMO_ORG_ID, fictional);
    try {
      const s = await demoStore();
      await seed(s);
      const first = await s.list("visibility");
      await seed(s);
      assert.equal(first.length, 35);
      assert.deepEqual(
        (await s.list("visibility")).map((r) => r.id),
        first.map((r) => r.id),
      );
      const count = async () =>
        Number(
          (
            await s.db.query(
              "select count(*) as n from marrai.jobs where project_id=$1",
              [p.id],
            )
          ).rows[0].n,
        );
      assert.equal(await count(), 0);
      await seedMemory(s);
      await seedMemory(s);
      assert.equal(await count(), 7);
      config.DEMO_ORG_ID = "org_other";
      await assert.rejects(seedMemory(s));
    } finally {
      await database().query("delete from marrai.projects where id=$1", [p.id]);
      await pool.end();
    }
  },
);

import Fastify from "fastify";
import { benchmarkRoutes, type paired } from "../src/evaluation/benchmark.ts";
import type { Store, NewEntry } from "../src/db.ts";
test("inline concurrent benchmarks persist one completed result without a queue", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  let writes = 0,
    runs = 0;
  const store = {
    project: { id: crypto.randomUUID() },
    add: async (e: NewEntry) => {
      writes++;
      return { ...e, status: e.status ?? "completed" };
    },
  } as unknown as Store;
  benchmarkRoutes(
    app,
    async () => store,
    async () => {
      runs++;
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { on: { provider: "groq" } } as Awaited<ReturnType<typeof paired>>;
    },
  );
  const post = () =>
    app.inject({
      method: "POST",
      url: "/v1/projects/test/benchmark",
      payload: { task: "Which action?" },
    });
  const responses = await Promise.all([post(), post()]);
  for (const response of responses)
    assert.equal(response.json().status, "completed");
  assert.equal(writes, 1);
  assert.equal(runs, 1);
});

test("comparison counts recalled networks and quotes only supported changes", async () => {
  const { buildComparisonDiff, enrichMemories } =
    await import("../src/workflows/ui-builder.ts");
  const answer =
    "Avoid metadata rewrites because they failed. Stay within six hours of marketing capacity.";
  const units = enrichMemories(
    [
      {
        id: "world",
        factType: "world",
        text: "Competitor expanded.",
        origin: "live",
        at: null,
        category: "competitor_event",
      },
      {
        id: "lesson",
        factType: "experience",
        text: "Metadata rewrites failed.",
        origin: "live",
        at: null,
        category: "learned_insight",
      },
      {
        id: "limit",
        factType: "observation",
        text: "Six hours of marketing capacity.",
        origin: "unknown",
        at: null,
        category: "constraint",
      },
    ],
    answer,
    new Map(),
  );
  assert.equal(units[0].id, "lesson");
  const off = {
    answer: "Rewrite all pages.",
    memoryEnabled: false,
    memoriesUsed: 0,
    evidenceCount: 0,
    latencyMs: 1,
  };
  const on = {
    ...off,
    memoryEnabled: true,
    memories: units,
    answer,
    memoriesUsed: 3,
  };
  const d = buildComparisonDiff(off, on);
  assert.equal(d.recalledExperiencesCount, 1);
  assert.equal(d.recalledObservationsCount, 1);
  assert.equal(d.recalledWorldFactsCount, 1);
  assert.equal(d.avoidedPitfalls?.length, 1);
  assert.equal(d.respectedConstraints.length, 1);
  assert.deepEqual(
    buildComparisonDiff(off, { ...on, answer: off.answer }).avoidedPitfalls,
    [],
  );
});
