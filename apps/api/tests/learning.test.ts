import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Store, database, syncProject, pool } from "../src/db.ts";
import { confirmProfile } from "../src/workflows/learning.ts";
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
        evidenceIds: latest?.sourceId ? [latest.sourceId] : [],
        effort: "Small",
        uncertainty: "Low sample",
        alternatives: "Seasonality",
        measurement: "Repeat observations",
      },
    };
  },
};
test("unrecognized evidence is rejected", () =>
  assert.throws(() => validateRefs([randomUUID()], [], [])));
test(
  "PostgreSQL: confirmed constraints are deduplicated and recalled by a fresh strategist session",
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
      const [context] = await s.list("context");
      const result = await strategist(
        new Store(p),
        task,
        true,
        [],
        mem,
        fixture,
      );
      assert.deepEqual(result.recommendation.evidenceIds, [context.id]);
      assert.match(result.recommendation.action, /One writer/);
      assert.deepEqual(
        (await strategist(s, task, false, [], mem, fixture)).memories,
        [],
      );
      const other = { ...p, id: randomUUID() };
      assert.deepEqual(await mem.recall(other), []);
      await assert.rejects(new Store(other).get("context", context.id));
    } finally {
      await database().query("delete from marrai.projects where id=$1", [p.id]);
      await pool.end();
    }
  },
);

test("grounded recall preserves native memories and excludes unverified document sources", async () => {
  const { groundedRecall } = await import("../src/workflows/strategy.ts");
  const project = {
    id: randomUUID(),
    demo: false,
    domain: "example.com",
    profile: {},
    org_id: "org_test",
    competitors: [],
  };
  const sourceId = randomUUID(),
    foreign = randomUUID();
  const store = {
    project,
    db: {
      async query(sql: string, values: unknown[]) {
        assert.match(sql, /project_id=\$1/);
        assert.deepEqual(values, [project.id, [sourceId, foreign]]);
        return { rows: [{ id: sourceId }] };
      },
    },
  } as unknown as Store;
  const base = {
    text: "Historical lesson",
    category: "unknown",
    origin: "unknown",
    at: null,
  };
  const mem: MemoryProvider = {
    provision: async () => {},
    retain: async () => ({}),
    reflect: async () => ({ text: "" }),
    recall: async () => [
      { ...base, id: "experience", factType: "experience" },
      { ...base, id: "belief", factType: "observation" },
      { ...base, id: "world", sourceId, factType: "world" },
      { ...base, id: "foreign", sourceId: foreign, factType: "experience" },
    ],
  };
  const units = await groundedRecall(store, "Which experiments worked?", mem);
  assert.deepEqual(
    units.map((m) => m.id),
    ["experience", "belief", "world"],
  );
  validateRefs([], [], units.slice(0, 2));
});
