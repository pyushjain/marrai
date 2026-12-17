import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Project } from "@marrai/contracts";

test("official Hindsight client sends stable source documents, reads returned units, reflects and rejects unconfirmed ingestion", async () => {
  const p: Project = {
    id: crypto.randomUUID(),
    org_id: "org_test",
    domain: "test.example",
    competitors: [],
    profile: {},
    demo: true,
  };
  const sourceId = crypto.randomUUID();
  const bankId = `marrai-demo-${p.id}`;
  const bankPath = `/v1/default/banks/${bankId}`;
  let asyncOnly = false;
  let inferenceOnly = false;
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    requests.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== "Bearer local-test-only") {
      res.writeHead(401);
      res.end("{}");
      return;
    }
    if (inferenceOnly) {
      res.writeHead(403);
      res.end(
        JSON.stringify({
          detail:
            "This API key is scoped to the inference API and cannot access the Hindsight Cloud API.",
        }),
      );
    } else if (
      req.method === "GET" &&
      req.url === "/v1/default/banks?limit=1"
    ) {
      res.end(JSON.stringify({ banks: [{ bank_id: bankId }] }));
    } else if (req.method === "PUT" && req.url === bankPath) {
      assert.match(body.reflect_mission, /persistent AI search/);
      assert.equal(body.mission, body.reflect_mission);
      assert.equal(body.name, "test.example — Axiom Memory");
      assert.deepEqual(body.disposition, {
        skepticism: 4,
        literalism: 3,
        empathy: 3,
      });
      res.end(JSON.stringify({ bank_id: bankId }));
    } else if (
      req.url?.startsWith(bankPath + "/directives") ||
      req.url?.startsWith(bankPath + "/mental-models")
    ) {
      if (req.method === "GET") {
        if (req.url.includes("detail=content")) {
          res.writeHead(501);
          res.end("{}");
        } else res.end(JSON.stringify({ items: [], total: 0 }));
      } else {
        if (req.url.includes("mental-models")) {
          assert.equal(body.trigger.refresh_after_consolidation, true);
          assert.ok(body.source_query);
        } else {
          assert.equal(body.is_active, true);
          assert.ok(body.content);
        }
        res.end(JSON.stringify(body));
      }
    } else if (req.method === "POST" && req.url === `${bankPath}/memories`) {
      assert.equal(body.items[0].document_id, sourceId);
      assert.equal(body.items[0].metadata.sourceId, sourceId);
      assert.equal(body.items[0].update_mode, "replace");
      assert.equal(body.async, false);
      const item = body.items[0];
      assert.ok(
        Object.values(item.metadata).every((v) => typeof v === "string"),
      );
      assert.ok(item.tags.includes("domain:test.example"));
      if (
        ["competitor_event", "visibility_observation"].includes(
          item.metadata.category,
        )
      ) {
        assert.match(item.context, /Objective external/);
        assert.equal(item.content, "Only one writer.");
      } else {
        assert.match(item.context, /assistant .*Axiom/);
        assert.match(item.content, /^I /);
      }
      res.end(
        JSON.stringify({
          success: true,
          bank_id: bankId,
          items_count: 1,
          async: asyncOnly,
        }),
      );
    } else if (
      req.method === "POST" &&
      req.url === `${bankPath}/memories/recall`
    ) {
      assert.deepEqual(body.types, ["experience", "observation", "world"]);
      assert.equal(body.budget, "mid");
      assert.equal(body.max_tokens, 2400);
      res.end(
        JSON.stringify({
          results: [
            {
              id: "belief",
              type: "observation",
              text: "A small team.",
              context: "Consolidated",
            },
            {
              id: "measurement",
              type: "world",
              document_id: "external",
              text: "An observation.",
            },
            {
              id: "fact-1",
              type: "experience",
              document_id: sourceId,
              text: "Only one writer.",
              metadata: { category: "constraint", origin: "synthetic" },
            },
          ],
        }),
      );
    } else if (req.url?.startsWith(bankPath + "/memories/list")) {
      const type = new URL(req.url, "http://localhost").searchParams.get(
        "type",
      );
      res.end(
        JSON.stringify({
          total: 1,
          items: [{ id: type, text: "Bank unit", fact_type: type }],
        }),
      );
    } else if (req.method === "POST" && req.url === `${bankPath}/reflect`)
      res.end(JSON.stringify({ text: "A smaller change may fit the budget." }));
    else {
      res.writeHead(404);
      res.end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  process.env.HINDSIGHT_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/default/`;
  process.env.HINDSIGHT_API_KEY = "local-test-only";
  process.env.HINDSIGHT_BANK_PREFIX = "marrai";
  try {
    const { memory, probeMemory, bankLive } =
      await import("../src/providers/memory.ts");
    const { statuses } = await import("../src/providers/status.ts");
    const e = {
      sourceId,
      text: "Only one writer.",
      origin: "synthetic",
      category: "constraint",
      at: new Date().toISOString(),
    } as const;
    await probeMemory();
    await memory.provision(p);
    assert.equal((await memory.retain(p, e)).documentId, sourceId);
    for (const category of [
      "competitor_event",
      "visibility_observation",
      "user_feedback",
      "business_context",
      "decision",
      "learned_insight",
    ] as const)
      await memory.retain(p, { ...e, category });
    const [belief, world, unit] = await memory.recall(
      p,
      "What budget applies?",
    );
    assert.equal(belief.factType, "observation");
    assert.equal(belief.sourceId, undefined);
    assert.equal(belief.context, "Consolidated");
    assert.equal(world.factType, "world");
    assert.equal(world.sourceId, undefined);
    assert.equal(unit.factType, "experience");
    assert.equal(unit.sourceId, sourceId);
    assert.equal(
      requests.filter((v) => v.startsWith("POST " + bankPath + "/directives"))
        .length,
      3,
    );
    assert.equal(
      requests.filter((v) =>
        v.startsWith("POST " + bankPath + "/mental-models"),
      ).length,
      2,
    );
    const live = await bankLive(p);
    assert.equal(live.units.length, 3);
    assert.equal(live.counts.observation, 1);
    assert.equal(live.counts.mentalModels, null);
    assert.equal(await bankLive(p), live);
    assert.equal(unit.score, undefined);
    assert.match((await memory.reflect(p, "What change fits?")).text, /budget/);
    asyncOnly = true;
    await assert.rejects(memory.retain(p, e));
    await memory.provision(p);
    assert.equal(requests.filter((r) => r.startsWith("PUT")).length, 1);
    inferenceOnly = true;
    for (const run of [
      probeMemory,
      () => memory.provision({ ...p, id: crypto.randomUUID() }),
      () => memory.retain(p, e),
      () => memory.recall(p, "What budget applies?"),
      () => memory.reflect(p, "What change fits?"),
    ]) {
      await assert.rejects(run, {
        code: "authentication_failed",
        message: /inference-only key.*HINDSIGHT_API_KEY/,
      });
    }
    assert.equal(
      statuses().find((status) => status.provider === "hindsight")?.status,
      "authentication_failed",
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
