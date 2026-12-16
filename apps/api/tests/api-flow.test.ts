import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.ts";
import { database, openProject, pool, Store } from "../src/db.ts";
import { ApiError } from "../src/errors.ts";
import { workOne } from "../src/jobs.ts";

test(
  "REST: bootstrap, import, read snapshot, queue audit and isolate records across workspaces",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const org = "org_" + crypto.randomUUID().replaceAll("-", ""),
      other = "org_" + crypto.randomUUID().replaceAll("-", "");
    const app = await buildApp({
      verify: async (h) => {
        if (h !== "Bearer test")
          throw new ApiError(401, "unauthorized", "Invalid");
        return "u";
      },
      member: async (_, v) => {
        if (![org, other].includes(v))
          throw new ApiError(403, "forbidden", "Wrong org");
      },
      metadata: async () => ({ domain: "example.com", competitors: [] }),
      organizations: async () => [org, other],
    });
    const root = "/v1/projects/" + org,
      headers = { authorization: "Bearer test" };
    try {
      for (const v of [org, other])
        assert.equal(
          (
            await app.inject({
              method: "POST",
              url: "/v1/projects",
              headers,
              payload: { organizationId: v },
            })
          ).statusCode,
          200,
        );
      const imported = await app.inject({
        method: "POST",
        url: root + "/keywords/import",
        headers,
        payload: {
          csv: "Query,Date,Clicks,Impressions,Position\ncomparison,2026-01-01,3,90,5\ncomparison,2026-01-02,5,100,4",
        },
      });
      assert.equal(imported.statusCode, 200);
      const snap = (
        await app.inject({ url: root + "/workspace", headers })
      ).json();
      assert.equal(snap.imports[0].origin, "imported");
      assert.equal(snap.keywordChanges[0].previousPosition, 5);
      assert.ok(!("experiments" in snap));
      assert.equal((await app.inject({ method: "POST", url: root + "/experiments", headers })).statusCode, 404);
      const store = new Store(await openProject(org));
      const approvalId = crypto.randomUUID();
      const legacy = await store.add({
        kind: "investigation",
        title: "Past investigation",
        body: {
          cards: [
            { id: "keep", kind: "summary", text: "Original findings" },
            { id: "plan", kind: "experiment" },
            { id: "review", kind: "approval", action: "propose_experiment", approvalId },
          ],
          approvals: [{ id: approvalId, action: "propose_experiment", status: "pending" }],
        },
      });
      const url = `${root}/investigations/${legacy.id}`;
      const reopened = (await app.inject({ url, headers })).json().body;
      assert.deepEqual(reopened.cards, [{ id: "keep", kind: "summary", text: "Original findings" }]);
      assert.deepEqual(reopened.approvals, []);
      assert.equal((await app.inject({ method: "POST", url: `${url}/approvals/${approvalId}`, headers, payload: { decision: "approved" } })).statusCode, 404);
      assert.deepEqual((await store.get("investigation", legacy.id)).body, legacy.body);
      assert.equal(
        (
          await app.inject({
            url: `/v1/projects/${other}/records/${imported.json().id}`,
            headers,
          })
        ).statusCode,
        404,
      );
      const scan = (
        await app.inject({
          method: "POST",
          url: root + "/scans",
          headers,
          payload: {},
        })
      ).json();
      await workOne({
        scan: async () => ({
          summary: "Fixture audit",
          pages: [],
          provider: "fixture",
        }),
      });
      assert.equal(
        (await app.inject({ url: root + "/scans/" + scan.id, headers })).json()
          .status,
        "completed",
      );
      const runs = "/strategist/runs";
      const queued = await app.inject({
        method: "POST",
        url: root + runs,
        headers,
        payload: { task: "Explain the first-party citation gap" },
      });
      assert.equal(queued.statusCode, 200);
      const path = runs + "/" + queued.json().id;
      const payload = { title: "Citation investigation" };
      assert.equal(
        (
          await app.inject({
            method: "PATCH",
            url: `/v1/projects/${other}${path}`,
            headers,
            payload,
          })
        ).statusCode,
        404,
      );
      assert.equal(
        (
          await app.inject({
            method: "PATCH",
            url: root + path,
            headers,
            payload,
          })
        ).statusCode,
        200,
      );
      assert.equal(
        (await app.inject({ url: root + path, headers })).json().title,
        payload.title,
      );
    } finally {
      await app.close();
      await database().query(
        "delete from marrai.projects where org_id=any($1)",
        [[org, other]],
      );
      await pool.end();
    }
  },
);
