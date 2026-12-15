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
      experiment: { change: "Update comparison table" },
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
