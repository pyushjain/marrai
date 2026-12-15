import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Store, database, syncProject, pool } from "../src/db.ts";
import {
  confirmProfile,
  propose,
  advance,
  complete,
} from "../src/workflows/learning.ts";
import { strategist, validateRefs } from "../src/workflows/strategy.ts";
import {
  bank,
  experience,
  type Experience,
  type MemoryProvider,
} from "../src/providers/memory.ts";
import type { ReasoningProvider } from "../src/providers/reasoning.ts";
import { workOne } from "../src/jobs.ts";
import type { Project, MemoryUnit } from "@marrai/contracts";

class MockMemoryProvider implements MemoryProvider {
  units = new Map<string, Map<string, Experience>>();
  async provision(p: Project) {
    if (!this.units.has(bank(p))) this.units.set(bank(p), new Map());
  }
  async retain(p: Project, e: Experience) {
    await this.provision(p);
    this.units.get(bank(p))!.set(e.sourceId, e);
    return { documentId: e.sourceId };
  }
  async recall(p: Project) {
    return [...(this.units.get(bank(p))?.values() ?? [])].map((e) => ({
      ...e,
      id: e.sourceId,
    })) satisfies MemoryUnit[];
  }
  async reflect() {
    return { text: "fixture hypothesis" };
  }
}
const fixture: ReasoningProvider = {
  async generate(i) {
    const latest = i.memories.at(-1);
    return {
      provider: "fixture",
      model: "test",
      usage: {},
      recommendation: {
        action: latest?.text ?? "Establish baseline",
        rationale: "Test rationale",
        observations: "No search samples",
        historicalLessons: latest?.text ?? "No history",
        evidenceIds: latest ? [latest.sourceId] : [],
        effort: "Small",
        uncertainty: "Low sample",
        alternatives: "Seasonality",
        measurement: "Repeat observations",
        experiment: {
          title: "Comparison page",
          hypothesis: "Clearer comparison may help",
          targetPage: "/compare",
          change: "Add sourced table",
          baseline: "No citations",
          direction: "More citations",
          criteria: "Additional cited responses",
          days: 14,
        },
      },
    };
  },
};
test("unrecognized evidence is rejected", () =>
  assert.throws(() => validateRefs([randomUUID()], [], [])));
test(
  "PostgreSQL: context → fresh recommendation → approval → outcome → durable recall",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const org = "org_" + randomUUID().replaceAll("-", "");
    const p = await syncProject(org, {
      domain: "learning.example",
      competitors: [],
    });
    const s = new Store(p),
      mem = new MockMemoryProvider();
    try {
      assert.equal(
        (await syncProject(org, { domain: p.domain, competitors: [] })).id,
        p.id,
      );
      const prof = {
        brand: "Learning",
        audience: "teams",
        industry: "SaaS",
        goals: "Discovery",
        constraints: "One writer",
        keywords: [],
      };
      await confirmProfile(s, prof);
      await confirmProfile(s, prof);
      const drain = async () => {
        while (
          await workOne({
            retain: async (tx, payload) =>
              mem.retain(tx.project, experience.parse(payload)),
          })
        ) {
          /* drain isolated test DB */
        }
      };
      await drain();
      assert.equal((await mem.recall(p)).length, 1);
      const task = "What should we try next?";
      const first = await strategist(s, task, true, [], mem, fixture);
      const run = await s.add({ kind: "strategy", title: task, body: first });
      const exp = await propose(s, { runId: run.id });
      await assert.rejects(advance(s, exp.id, "running"));
      for (const status of ["approved", "running", "evaluating"])
        await advance(s, exp.id, status);
      const o = {
        classification: "unsuccessful",
        observed: "Citations did not change",
        confounders: "Short study",
        simulated: false,
      };
      await complete(s, exp.id, o);
      await complete(s, exp.id, o);
      await drain();
      const second = await strategist(
        new Store(p),
        task,
        true,
        [],
        mem,
        fixture,
      );
      assert.ok(second.recommendation.evidenceIds.includes(exp.id));
      assert.match(second.recommendation.action, /unsuccessful/);
      assert.deepEqual(
        (await strategist(s, task, false, [], mem, fixture)).memories,
        [],
      );
      const other = { ...p, id: randomUUID() };
      assert.deepEqual(await mem.recall(other), []);
      await assert.rejects(new Store(other).get("experiment", exp.id));
      assert.equal(
        (await mem.recall(p)).filter((m) => m.sourceId === exp.id).length,
        1,
      );
    } finally {
      await database().query("delete from marrai.projects where id=$1", [p.id]);
      await pool.end();
    }
  },
);
