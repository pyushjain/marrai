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
      assert.match(body.reflect_mission, /source-grounded/);
      res.end(JSON.stringify({ bank_id: bankId }));
    } else if (req.method === "POST" && req.url === `${bankPath}/memories`) {
      assert.equal(body.items[0].document_id, sourceId);
      assert.equal(body.items[0].metadata.sourceId, sourceId);
      assert.equal(body.items[0].update_mode, "replace");
      assert.equal(body.async, false);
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
    )
      res.end(
        JSON.stringify({
          results: [
            {
              id: "fact-1",
              document_id: sourceId,
              text: "Only one writer.",
              metadata: { category: "constraint", origin: "synthetic" },
            },
          ],
        }),
      );
    else if (req.method === "POST" && req.url === `${bankPath}/reflect`)
      res.end(
        JSON.stringify({ text: "A smaller experiment may fit the budget." }),
      );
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
    const { memory, probeMemory } = await import("../src/providers/memory.ts");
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
    const [unit] = await memory.recall(p, "What budget applies?");
    assert.equal(unit.sourceId, sourceId);
    assert.equal(unit.score, undefined);
    assert.match(
      (await memory.reflect(p, "What experiment fits?")).text,
      /budget/,
    );
    asyncOnly = true;
    await assert.rejects(memory.retain(p, e));
    assert.deepEqual(requests, [
      "GET /v1/default/banks?limit=1",
      `PUT ${bankPath}`,
      `POST ${bankPath}/memories`,
      `POST ${bankPath}/memories/recall`,
      `POST ${bankPath}/reflect`,
      `POST ${bankPath}/memories`,
    ]);

    inferenceOnly = true;
    for (const run of [
      probeMemory,
      () => memory.provision(p),
      () => memory.retain(p, e),
      () => memory.recall(p, "What budget applies?"),
      () => memory.reflect(p, "What experiment fits?"),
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
