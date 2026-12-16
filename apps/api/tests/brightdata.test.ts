import test, { after } from "node:test";
import assert from "node:assert/strict";
import type { Project } from "@marrai/contracts";
import {
  capturedVisibility,
  captureVisibility,
} from "../src/providers/brightdata.ts";
import { configured, statuses } from "../src/providers/status.ts";
import { config } from "../src/config.ts";
import { database, pool, Store, syncProject } from "../src/db.ts";
import { submit, workOne } from "../src/jobs.ts";

after(() => pool.end());

const project = {
  domain: "site.example",
  competitors: ["rival.example"],
  profile: { brand: "Example Site" },
} as Project;
const prompt = "Which providers deliver well?";
const raw = [
  {
    timestamp: "2026-12-04T09:30:00Z",
    answer_text: "Example Site and rival are options.",
    answer_text_markdown: "Example Site and **rival** are options.",
    web_search_triggered: true,
    citations: [
      { url: "https://site.example/products?utm_source=example" },
      { url: "https://site.example/products" },
      { url: "https://unseen.example/", cited: false },
    ],
    links_attached: [
      { url: "https://rival.example/" },
      "javascript:alert(1)",
      { url: "https://site.example/products" },
    ],
  },
];

test("Bright Data capture distinguishes inline citations from other visible links", () => {
  const result = capturedVisibility(
    raw,
    { platform: "chatgpt", country: "US", prompt },
    "sd_trial",
    project,
    "id",
  );
  assert.equal(result.counts[project.domain], 1);
  assert.equal(result.counts["rival.example"], 1);
  assert.deepEqual(
    result.citations.map((source) => source.url),
    ["https://site.example/products"],
  );
  assert.deepEqual(
    result.linkedSources?.map((source) => source.url),
    ["https://rival.example/"],
  );
  assert.equal(result.recommended, null);
  assert.equal(result.capture?.searched, true);
  assert.equal(result.capture?.citationsObserved, true);
  assert.equal(result.capture?.country, "US");
  const missing = capturedVisibility(
    [{ answer_text: "Gemini answer" }],
    { platform: "gemini", prompt },
    "sd_trial",
    project,
    "id",
  );
  assert.equal(missing.capture?.citationsObserved, false);
  assert.throws(
    () =>
      capturedVisibility(
        [{ error: "blocked" }],
        { platform: "chatgpt", prompt },
        "sd_trial",
        project,
        "id",
      ),
    { code: "no_answer" },
  );
});

test("submitted Bright Data snapshots can resume without another billable trigger", async (t) => {
  const previous = configured.brightdata;
  configured.brightdata = true;
  t.after(() => {
    configured.brightdata = previous;
  });
  const calls: string[] = [];
  let snapshots = 0;
  let reservations = 0;
  let saved: string | undefined;
  const fetcher: typeof fetch = async (input, options) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    if (url.pathname.endsWith("/trigger")) {
      assert.equal(url.searchParams.get("dataset_id"), "gd_mcswdt6z2elth3zqr2");
      assert.deepEqual(JSON.parse(String(options?.body)), [
        { url: "https://google.com/aimode", prompt, country: "IN", hl: "en" },
      ]);
      return Response.json({ snapshot_id: "sd_trial" });
    }
    if (url.pathname.includes("/progress/"))
      return Response.json({ status: "ready" });
    snapshots++;
    return snapshots === 1
      ? new Response(null, { status: 503 })
      : Response.json(raw);
  };
  const controls = {
    reserveCapture: async () => {
      reservations++;
    },
    checkpoint: async (snapshot: string) => {
      saved = snapshot;
    },
    fetcher,
  };
  const input = { platform: "google_ai_mode" as const, country: "IN", prompt };
  await assert.rejects(
    captureVisibility(input, project, "id", undefined, false, controls),
    { code: "temporarily_unavailable" },
  );
  assert.equal(saved, "sd_trial");
  assert.equal(
    (await captureVisibility(input, project, "id", saved, true, controls))
      .capture?.platform,
    "google_ai_mode",
  );
  assert.equal(reservations, 1);
  assert.equal(calls.filter((path) => path.endsWith("/trigger")).length, 1);
});

test("Bright Data trigger 400s explain known rejections without exposing echoed inputs", async (t) => {
  const previous = configured.brightdata;
  configured.brightdata = true;
  t.after(() => {
    configured.brightdata = previous;
  });
  const cases = [
    {
      response: Response.json(
        {
          code: "validation_error",
          line: JSON.stringify({ prompt }),
          errors: [
            ["country", `Invalid country for ${prompt}`],
            [prompt, "Invalid field"],
          ],
        },
        { status: 400 },
      ),
      detail: "The country was rejected. Try another country.",
    },
    {
      response: new Response("This dataset is not allowed for API", {
        status: 400,
      }),
      detail:
        "This scraper is not enabled for API access on the Bright Data account.",
    },
    {
      response: new Response(prompt, { status: 400 }),
      detail: "Bright Data did not provide a recognized reason.",
    },
  ];
  for (const { response, detail } of cases) {
    let requests = 0;
    await assert.rejects(
      captureVisibility(
        { platform: "chatgpt", prompt, country: "IN" },
        project,
        "id",
        undefined,
        false,
        {
          reserveCapture: async () => {},
          checkpoint: async () => assert.fail("No snapshot was created"),
          fetcher: async () => {
            requests++;
            return response;
          },
        },
      ),
      {
        code: "capture_rejected",
        message: `Bright Data rejected the ChatGPT capture (HTTP 400). ${detail}`,
      },
    );
    assert.equal(requests, 1);
  }
});

test(
  "PostgreSQL: shared capture reservations and memory source records survive worker completion",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const org = "org_" + crypto.randomUUID().replaceAll("-", "");
    const before = config.BRIGHTDATA_MONTHLY_CAPTURE_LIMIT;
    config.BRIGHTDATA_MONTHLY_CAPTURE_LIMIT = 1;
    try {
      const stored = await syncProject(org, {
        domain: project.domain,
        competitors: project.competitors,
      });
      const store = new Store(stored);
      const tracked = await store.add({
        kind: "prompt",
        title: prompt,
        status: "active",
        body: { prompt },
      });
      const payload = {
        promptId: tracked.id,
        prompt,
        provider: "Bright Data",
        platform: "chatgpt",
        country: "US",
      };
      const first = await submit(store, "visibility", prompt, payload);
      const second = await submit(
        store,
        "visibility",
        prompt + " again",
        payload,
      );
      const handlers = {
        visibility: async (
          _store: Store,
          _payload: Record<string, unknown>,
          task: Parameters<import("../src/jobs.ts").Handler>[2],
        ) => {
          await task.reserveCapture();
          await task.checkpoint({ snapshotId: "sd_durable" });
          return capturedVisibility(
            raw,
            { platform: "chatgpt", prompt, country: "US" },
            "sd_durable",
            project,
            tracked.id,
          );
        },
      };
      await workOne(handlers);
      await workOne(handlers);
      const captured = await store.get<import("@marrai/contracts").Visibility>(
        "visibility",
        first.id,
      );
      const rejected = await store.get<{ error: string }>(
        "visibility",
        second.id,
      );
      assert.equal(captured.status, "completed");
      assert.equal(captured.body.capture?.snapshotId, "sd_durable");
      assert.equal(rejected.status, "failed");
      assert.match(rejected.body.error, /capture budget/);
      const jobs = await database().query(
        "select kind,payload from marrai.jobs where project_id=$1 and source_id=$2 order by kind",
        [stored.id, first.id],
      );
      assert.equal(jobs.rows[0].kind, "retain");
      assert.equal(jobs.rows[0].payload.category, "visibility_observation");
      assert.equal(jobs.rows[0].payload.sourceId, first.id);
      assert.equal(jobs.rows[1].payload.snapshotId, "sd_durable");
      assert.ok(jobs.rows[1].payload.brightDataReservedAt);
    } finally {
      config.BRIGHTDATA_MONTHLY_CAPTURE_LIMIT = before;
      await database().query("delete from marrai.projects where org_id=$1", [
        org,
      ]);
    }
  },
);

test(
  "PostgreSQL: slow snapshots keep polling, expire, and preserve the error retry budget",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async (t) => {
    const previous = configured.brightdata;
    configured.brightdata = true;
    t.after(() => {
      configured.brightdata = previous;
    });
    const stored = await syncProject(
      "org_" + crypto.randomUUID().replaceAll("-", ""),
      {
        domain: project.domain,
        competitors: project.competitors,
        initialPrompt: prompt,
      },
    );
    const store = new Store(stored);
    try {
      const tracked = (await store.list("prompt"))[0];
      const payload = {
        promptId: tracked.id,
        prompt,
        provider: "Bright Data",
        platform: "chatgpt",
        country: "US",
      };
      let triggers = 0;
      let polls = 0;
      let downloads = 0;
      const fetcher: typeof fetch = async (input) => {
        const path = new URL(String(input)).pathname;
        if (path.endsWith("/trigger")) {
          triggers++;
          return Response.json({ snapshot_id: "sd_slow" });
        }
        if (path.includes("/progress/"))
          return Response.json({ status: ++polls < 5 ? "running" : "ready" });
        return ++downloads === 1
          ? new Response(null, { status: 202 })
          : Response.json(raw);
      };
      const handlers = {
        visibility: async (
          _store: Store,
          p: Record<string, unknown>,
          task: Parameters<import("../src/jobs.ts").Handler>[2],
        ) =>
          captureVisibility(
            { platform: "chatgpt", prompt, country: "US" },
            stored,
            tracked.id,
            p.snapshotId as string | undefined,
            Boolean(p.brightDataReservedAt),
            {
              reserveCapture: task.reserveCapture,
              checkpoint: (snapshotId) => task.checkpoint({ snapshotId }),
              fetcher,
            },
          ),
      };
      const queued = await submit(store, "visibility", prompt, payload);
      const job = async (sourceId: string) =>
        (
          await store.db.query(
            "select *,available_at>now() as deferred from marrai.jobs where project_id=$1 and source_id=$2 and kind='visibility'",
            [stored.id, sourceId],
          )
        ).rows[0];
      const wake = (sourceId: string) =>
        store.db.query(
          "update marrai.jobs set available_at=now() where project_id=$1 and source_id=$2 and kind='visibility'",
          [stored.id, sourceId],
        );
      for (let i = 0; i < 5; i++) {
        await workOne(handlers);
        const waiting = await job(queued.id);
        assert.equal(waiting.status, "queued");
        assert.equal(waiting.attempts, 0);
        assert.equal(waiting.error, null);
        assert.equal(waiting.result, null);
        assert.equal(waiting.deferred, true);
        assert.equal(waiting.payload.snapshotId, "sd_slow");
        assert.ok(waiting.payload.brightDataReservedAt);
        const response = (
          await store.db.query(
            "select status,error from marrai.visibility_responses where project_id=$1 and id=$2",
            [stored.id, queued.id],
          )
        ).rows[0];
        assert.equal(response.status, "queued");
        assert.equal(response.error, null);
        assert.equal(
          (await store.get("visibility", queued.id)).body.error,
          undefined,
        );
        assert.equal(
          statuses().find((p) => p.provider === "brightdata")?.status,
          "operational",
        );
        await wake(queued.id);
      }
      await workOne(handlers);
      assert.equal((await job(queued.id)).status, "completed");
      assert.deepEqual((await job(queued.id)).result, {
        responseId: queued.id,
      });
      assert.equal(triggers, 1);
      await store.db.query(
        "delete from marrai.jobs where project_id=$1 and kind='retain'",
        [stored.id],
      );

      polls = 0;
      const expired = await submit(store, "visibility", prompt, {
        ...payload,
        snapshotId: "sd_expired",
        brightDataReservedAt: new Date(Date.now() - 31 * 60_000).toISOString(),
      });
      await workOne(handlers);
      const timedOut = await job(expired.id);
      assert.equal(timedOut.status, "failed");
      assert.match(timedOut.error, /within 30 minutes/);
      assert.equal(triggers, 1);

      const unstable = await submit(store, "visibility", prompt, {
        ...payload,
        snapshotId: "sd_unstable",
        brightDataReservedAt: new Date().toISOString(),
      });
      let requests = 0;
      const failing = {
        visibility: async (
          _store: Store,
          _p: Record<string, unknown>,
          task: Parameters<import("../src/jobs.ts").Handler>[2],
        ) =>
          captureVisibility(
            { platform: "chatgpt", prompt },
            stored,
            tracked.id,
            "sd_unstable",
            true,
            {
              reserveCapture: async () =>
                assert.fail("Must reuse the existing snapshot"),
              checkpoint: (snapshotId) => task.checkpoint({ snapshotId }),
              fetcher: async () =>
                ++requests === 2
                  ? Response.json({ status: "running" })
                  : new Response(null, { status: 503 }),
            },
          ),
      };
      for (const attempts of [1, 1, 2]) {
        await workOne(failing);
        assert.equal((await job(unstable.id)).status, "queued");
        assert.equal((await job(unstable.id)).attempts, attempts);
        await wake(unstable.id);
      }
      await workOne(failing);
      assert.equal((await job(unstable.id)).status, "failed");
      assert.equal((await job(unstable.id)).attempts, 3);
    } finally {
      await database().query("delete from marrai.projects where id=$1", [
        stored.id,
      ]);
    }
  },
);
