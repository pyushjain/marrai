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
  let accepted = false;
  const paths: string[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    paths.push(req.url!);
    const bankId = `marrai-demo-${p.id}`;
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== "Bearer local-test-only") {
      res.writeHead(401);
      res.end("{}");
      return;
    }
    if (req.url?.endsWith("/memories")) {
      assert.equal(body.items[0].document_id, sourceId);
      assert.equal(body.items[0].metadata.sourceId, sourceId);
      assert.equal(body.async, false);
      res.end(
        JSON.stringify({
          success: true,
          bank_id: bankId,
          items_count: 1,
          async: accepted,
        }),
      );
    } else if (req.url?.endsWith("/recall"))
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
    else if (req.url?.endsWith("/reflect"))
      res.end(
        JSON.stringify({ text: "A smaller experiment may fit the budget." }),
      );
    else res.end(JSON.stringify({ bank_id: bankId }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  process.env.HINDSIGHT_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  process.env.HINDSIGHT_API_KEY = "local-test-only";
  process.env.HINDSIGHT_BANK_PREFIX = "marrai";
  try {
    const { memory, bank } = await import("../src/providers/memory.ts");
    const e = {
      sourceId,
      text: "Only one writer.",
      origin: "synthetic",
      category: "constraint",
      at: new Date().toISOString(),
    } as const;
    await memory.provision(p);
    assert.equal((await memory.retain(p, e)).documentId, sourceId);
    const [unit] = await memory.recall(p, "What budget applies?");
    assert.equal(unit.sourceId, sourceId);
    assert.equal(unit.score, undefined);
    assert.match(
      (await memory.reflect(p, "What experiment fits?")).text,
      /budget/,
    );
    accepted = true;
    await assert.rejects(memory.retain(p, e));
    assert.ok(
      paths.every((path) => path.startsWith(`/v1/default/banks/${bank(p)}`)),
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
