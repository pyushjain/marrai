import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateVisibility,
  type AnalyticsObservation,
  type TrackedBrand,
} from "@marrai/contracts";
import {
  extractRankings,
  normalizeCitation,
  observationFromEntry,
} from "../src/visibility/normalize.ts";
import { analytics, persistFacts } from "../src/visibility/repository.ts";
import { database, pool, Store, syncProject, transaction } from "../src/db.ts";
import { submit, workOne } from "../src/jobs.ts";
import {
  evaluationEvidence,
  investigationEvidence,
} from "../src/workflows/strategy.ts";

const brands: TrackedBrand[] = [
  { id: "a", name: "Acme", domain: "acme.test", own: true },
  { id: "b", name: "Beta", domain: "beta.test", own: false },
];
const now = "2026-12-16T12:00:00Z";
function observation(
  patch: Partial<AnalyticsObservation> = {},
): AnalyticsObservation {
  return {
    id: crypto.randomUUID(),
    promptId: "p",
    prompt: "Best tools?",
    provider: "Bright Data",
    platform: "chatgpt",
    model: "Web interface",
    country: "US",
    origin: "live",
    status: "completed",
    at: now,
    citationsObserved: true,
    mentions: [],
    citations: [],
    ...patch,
  };
}
test("visibility, share, ranks and citations each use their own eligible denominators", () => {
  const report = aggregateVisibility(
    brands,
    [
      observation({
        mentions: [
          { brandId: "a", count: 3, position: 2 },
          { brandId: "b", count: 1, position: 1 },
        ],
        citations: [
          {
            url: "https://acme.test/a",
            domain: "acme.test",
            type: "first_party",
          },
          {
            url: "https://acme.test/a",
            domain: "acme.test",
            type: "first_party",
          },
          {
            url: "https://acme.test/b",
            domain: "acme.test",
            type: "first_party",
          },
        ],
      }),
      observation({ citationsObserved: false }),
      observation({ status: "failed" }),
      observation({
        origin: "synthetic",
        mentions: [{ brandId: "a", count: 100, position: 1 }],
      }),
      observation({ at: "2026-12-08T12:00:00Z", mentions: [] }),
    ],
    { days: 7, origin: "live" },
    now,
  );
  assert.equal(report.summary.visibility.value, 0.5);
  assert.equal(report.summary.visibility.previous, 0);
  assert.equal(report.summary.visibility.delta, 0.5);
  assert.equal(report.summary.shareOfVoice.value, 0.75);
  assert.equal(report.summary.citationRate.value, 1);
  assert.equal(report.summary.citationSamples, 1);
  assert.equal(report.summary.answersWithCitations, 1);
  assert.equal(report.summary.observedCitations, 2);
  assert.equal(report.summary.recommendationRate.value, null);
  assert.equal(report.summary.position.value, 2);
  assert.equal(report.summary.rankedAnswers, 1);
  assert.equal(report.summary.failed, 1);
  assert.equal(report.sources[0].answers, 1);
  assert.equal(report.sources[0].citations, 2);
  assert.equal(report.sources[0].usage, 1);
  assert.equal(report.trend[0].visibility.a, null);
  assert.equal(report.trend.at(-1)!.visibility.a, 0.5);
});
test("filters isolate prompt, market, platform and origin across both periods", () => {
  const rows = [
    observation(),
    observation({ country: "IN" }),
    observation({ platform: "gemini" }),
    observation({ promptId: "other" }),
    observation({ origin: "imported" }),
    observation({ at: "2026-12-17T00:00:00Z" }),
  ];
  const report = aggregateVisibility(
    brands,
    rows,
    {
      days: 30,
      origin: "live",
      platform: "chatgpt",
      country: "US",
      promptId: "p",
    },
    now,
  );
  assert.equal(report.summary.completed, 1);
  assert.equal(report.summary.visibility.value, 0);
  assert.equal(report.summary.position.value, null);
  assert.equal(report.summary.visibility.delta, null);
  assert.deepEqual(report.options.countries, ["IN", "US"]);
  assert.equal(report.recent.length, 1);
});
test("combined analytics includes imported and simulated answers without reclassifying live observations", () => {
  const rows = [
    observation({ origin: "live" }),
    observation({ origin: "synthetic", country: "IN" }),
    observation({ origin: "imported" }),
    observation({ origin: "imported", status: "failed" }),
  ];
  const read = (
    origin: "all" | "combined" | "imported" | "synthetic",
    country?: string,
  ) => aggregateVisibility(brands, rows, { days: 30, origin, country }, now);
  const combined = read("combined");
  assert.equal(read("all").summary.completed, 3);
  assert.equal(read("all").summary.failed, 1);
  assert.equal(read("all", "US").summary.completed, 2);
  assert.equal(combined.summary.completed, 2);
  assert.equal(combined.summary.failed, 1);
  assert.deepEqual(
    new Set(combined.recent.map((r) => r.origin)),
    new Set(["imported", "synthetic"]),
  );
  assert.equal(read("combined", "IN").summary.completed, 1);
  assert.equal(read("imported", "IN").summary.completed, 0);
  assert.equal(read("synthetic", "US").summary.completed, 0);
});
test("explicit brand-list evidence is required for a rank; URL aliases cannot create mentions", () => {
  assert.deepEqual(
    extractRankings("Acme comes before Beta in this prose.", brands),
    [],
  );
  assert.deepEqual(
    extractRankings("1. **Acme** — inbox\n2. **Beta** — help desk", brands).map(
      (r) => r.position,
    ),
    [1, 2],
  );
  assert.deepEqual(extractRankings("1. Acme\n1. Beta", brands), []);
  assert.deepEqual(
    extractRankings("1. Configure Acme\n2. Connect Beta", brands),
    [],
  );
  const r = observationFromEntry(
    {
      id: "r",
      project_id: "p",
      kind: "visibility",
      title: "Tools?",
      provider: "test",
      origin: "live",
      observed_at: now,
      created_at: now,
      status: "completed",
      body: {
        promptId: "p",
        text: "NotAcme links to https://acme.test",
        counts: { "acme.test": 10 },
        citations: [],
        at: now,
      },
    },
    brands,
  );
  assert.deepEqual(r.mentions, []);
  assert.equal(normalizeCitation("javascript:alert(1)"), null);
  assert.equal(
    normalizeCitation("https://acme.test/a?utm_source=test#part")?.url,
    "https://acme.test/a",
  );
});

test(
  "PostgreSQL: transactional facts, idempotent backfill, job results, full history, and tenant foreign keys",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const p = await syncProject(
      "org_" + crypto.randomUUID().replaceAll("-", ""),
      {
        domain: "acme.test",
        competitors: ["beta.test"],
        initialPrompt: "Which support tools should we use?",
      },
    );
    const other = await syncProject(
      "org_" + crypto.randomUUID().replaceAll("-", ""),
      { domain: "other.test", competitors: [] },
    );
    const s = new Store(p);
    try {
      const prompt = (await s.list("prompt"))[0];
      const body = {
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
            url: "https://acme.test/a?utm_source=one",
            original: "https://acme.test/a?utm_source=one",
            domain: "acme.test",
          },
          {
            url: "https://acme.test/a",
            original: "https://acme.test/a",
            domain: "acme.test",
          },
        ],
        linkedSources: [
          {
            url: "https://beta.test/other",
            original: "https://beta.test/other",
            domain: "beta.test",
          },
        ],
      };
      const queued = await submit(s, "visibility", prompt.title, {
        promptId: prompt.id,
        prompt: prompt.title,
        provider: "Bright Data",
        platform: "chatgpt",
        country: "US",
      });
      assert.equal(
        (await analytics(s.db, p, { days: 30, origin: "live" })).summary
          .pending,
        1,
      );
      await workOne({ visibility: async () => body });
      const row = await s.get("visibility", queued.id);
      await transaction((db) => persistFacts(db, p, row));
      await transaction((db) => persistFacts(db, p, row));
      const read = await analytics(s.db, p, { days: 30, origin: "live" }, now);
      assert.equal(read.summary.completed, 1);
      assert.equal(read.summary.position.value, 1);
      assert.equal(read.summary.citationRate.value, 1);
      assert.equal(read.pages.length, 1);
      assert.equal(read.pages[0].url, "https://acme.test/a");
      assert.equal(
        (
          await s.db.query(
            "select count(*)::int as n from marrai.response_citations where project_id=$1",
            [p.id],
          )
        ).rows[0].n,
        2,
      );
      assert.deepEqual(
        (
          await s.db.query(
            "select result from marrai.jobs where project_id=$1 and source_id=$2 and kind='visibility'",
            [p.id, row.id],
          )
        ).rows[0].result,
        { responseId: row.id },
      );
      const foreignBrand = (
        await s.db.query(
          "select id from marrai.tracked_brands where project_id=$1",
          [other.id],
        )
      ).rows[0].id;
      await assert.rejects(
        s.db.query(
          "insert into marrai.brand_mentions(project_id,response_id,brand_id,occurrences,method) values($1,$2,$3,1,'alias_match')",
          [p.id, row.id, foreignBrand],
        ),
        { code: "23503" },
      );
      assert.equal(
        (await analytics(s.db, other, { days: 30, origin: "live" }, now))
          .summary.completed,
        0,
      );
      await s.atomic(async (tx) => {
        for (let i = 0; i < 301; i++)
          await tx.add({
            kind: "visibility",
            title: prompt.title,
            body,
            at: now,
          });
      });
      const full = await analytics(s.db, p, { days: 30, origin: "live" }, now);
      assert.equal(full.summary.completed, 302);
      assert.equal(full.recent.length, 25);
      assert.equal(full.pages[0].answers, 302);
      const observed = { ...body, recommended: true, citations: [] };
      const gap = await s.add({
        kind: "visibility",
        title: prompt.title,
        body: observed,
        at: now,
      });
      const panelGap = await s.add({
        kind: "visibility",
        title: "Simulated visibility",
        body: observed,
        at: now,
        origin: "synthetic",
      });
      await s.add({ kind: "visibility", title: prompt.title, origin: "imported", at: now, body });
      await s.add({
        kind: "visibility",
        title: "Unmeasured citations",
        body: {
          ...observed,
          capture: { ...observed.capture, citationsObserved: false },
        },
        at: now,
      });
      const current = await s.add({
        kind: "crm_current",
        title: "Evaluation snapshot",
        body: { summary: "Current study observation" },
        at: now,
      });
      const audit = await s.add({
        kind: "scan",
        title: "Audit Acme",
        body: { summary: "One page inspected" },
        origin: "synthetic",
        at: now,
      });
      const evidence = await investigationEvidence(
        s,
        "Explain recommendations without citations",
      );
      const [snapshot, example] = evidence;
      assert.equal(snapshot.kind, "visibility_summary");
      assert.match(
        snapshot.summary,
        /306 complete;.*Recommended 3\/3 labeled; 2\/2 recommended answers with citation coverage had no first-party citation/,
      );
      assert.ok([gap.id, panelGap.id].includes(example.id));
      assert.equal(example.origin, example.id === gap.id ? gap.origin : panelGap.origin);
      assert.ok(evidence.some((item) => item.id === audit.id));
      assert.equal(
        (
          await investigationEvidence(
            s,
            "Explain recommendations without citations",
          )
        )[0].id,
        snapshot.id,
      );
      assert.deepEqual(
        (await evaluationEvidence(s)).map((item) => item.id),
        [current.id],
      );
      assert.deepEqual(
        await investigationEvidence(
          new Store(other),
          "Explain recommendations",
        ),
        [],
      );
      const metrics = await analytics(s.db, p, { days: 30 }, now);
      assert.equal(metrics.query.origin, "all");
      assert.deepEqual(
        new Set(metrics.options.origins),
        new Set(["live", "synthetic", "imported"]),
      );
      assert.equal(metrics.summary.completed, 306);
      assert.equal(metrics.summary.recommendedAnswers, 3);
      assert.equal(metrics.summary.recommendedWithCitationCoverage, 2);
      assert.equal(metrics.summary.recommendedWithoutFirstPartyCitation, 2);

      const otherStore = new Store(other);
      const tracked = await otherStore.add({
        kind: "prompt",
        title: prompt.title,
        body: {},
      });
      const historicalDate = "2026-10-03T12:00:00Z";
      await otherStore.add({
        kind: "visibility",
        title: prompt.title,
        origin: "imported",
        at: historicalDate,
        body: { ...body, promptId: tracked.id, at: historicalDate },
      });
      await otherStore.add({
        kind: "visibility",
        title: prompt.title,
        origin: "synthetic",
        at: now,
        body: { ...body, promptId: tracked.id },
      });
      const historical = await analytics(s.db, other, { days: 30 }, now);
      assert.equal(historical.query.origin, "all");
      assert.equal(historical.to, now.slice(0, 10));
      assert.equal(historical.summary.completed, 1);
      await s.update(prompt.id, "archived", prompt.body);
      assert.equal(
        (
          await s.db.query(
            "select status from marrai.tracked_prompts where project_id=$1 and id=$2",
            [p.id, prompt.id],
          )
        ).rows[0].status,
        "archived",
      );
      await assert.rejects(
        s.add({
          kind: "visibility",
          title: "Invalid evidence",
          body: { ...body, text: "" },
        }),
      );
      assert.equal(
        (
          await s.db.query(
            "select count(*)::int as n from marrai.records where project_id=$1 and title='Invalid evidence'",
            [p.id],
          )
        ).rows[0].n,
        0,
      );
    } finally {
      await database().query(
        "delete from marrai.projects where id=any($1::uuid[])",
        [[p.id, other.id]],
      );
      await pool.end();
    }
  },
);
