import test from "node:test";
import assert from "node:assert/strict";
import { SearchConsoleCsvProvider } from "../src/providers/rankings.ts";
import { normalizeCitation } from "../src/providers/visibility.ts";
import { reports } from "../src/workflows/signals.ts";
import type { Entry, Visibility, Project } from "@marrai/contracts";
test("GSC parses quoted queries and weights CTR; multi-query position is withheld", () => {
  const p = new SearchConsoleCsvProvider(),
    a = p.parse(
      'Top queries,Clicks,Impressions,CTR,Position\n"a,b",2,10,20%,3\nc,1,90,1.11%,9',
    );
  assert.equal(a.ctr, 0.03);
  assert.equal(a.position, null);
  assert.equal(a.rows[0].query, "a,b");
  assert.throws(() =>
    p.parse("Date,Clicks,Impressions,Position\n2026-02-30,1,9,2"),
  );
  assert.equal(
    p.parse(
      "Date,Clicks,Impressions,Position\n2026-01-01,2,10,2\n2026-01-02,1,90,4",
    ).position,
    3.8,
  );
});
test("citation normalization retains originals and ignores fragments/tracking", () => {
  const u = "https://Example.com/article?utm_source=x&q=y#abc";
  assert.deepEqual(normalizeCitation(u), {
    original: u,
    url: "https://example.com/article?q=y",
    domain: "example.com",
  });
  assert.equal(normalizeCitation("javascript:void(0)"), null);
});
test("provider-specific denominators exclude failed responses and ambiguous recommendations", () => {
  const p = { domain: "a.test", competitors: ["b.test"] } as Project;
  const base = {
    provider: "probe",
    model: "one",
    counts: { "a.test": 1, "b.test": 3 },
    citations: [
      { url: "https://a.test", domain: "a.test" },
      { url: "https://a.test/article", domain: "a.test" },
    ],
    recommended: null,
  };
  const rows = [
    { body: base, status: "completed" },
    {
      body: { ...base, recommended: false, counts: {}, citations: [] },
      status: "completed",
    },
    { body: { provider: "probe", model: "one" }, status: "failed" },
  ].map((r) => ({
    ...r,
    observed_at: "2026-01-01",
    origin: "live",
  })) as Entry<Visibility>[];
  const [g] = reports(p, rows);
  assert.equal(g.visibility, 0.5);
  assert.equal(g.n, 2);
  assert.equal(g.attempted, 3);
  assert.equal(g.recommendation, 0);
  assert.equal(g.eligibleRecommendations, 1);
  assert.equal(g.competitors[1].share, 0.75);
  assert.deepEqual(g.trend, [
    {
      at: "2026-01-01",
      mentions: 1,
      responses: 2,
      cited: 1,
      brandCount: 1,
      totalCount: 4,
      classified: 1,
      recommended: 0,
    },
  ]);
});

test("Bright Data trends distinguish markets and unavailable citation data", () => {
  const project: Project = {
    id: "project",
    org_id: "org_example",
    domain: "a.test",
    competitors: [],
    profile: {},
    demo: false,
  };
  const base = {
    promptId: "question",
    prompt: "Which tool is best?",
    provider: "Bright Data",
    model: "model A",
    counts: { "a.test": 1 },
    citations: [],
    recommended: null,
  };
  const makeRow = (
    country: string,
    day: string,
    citationsObserved: boolean,
  ): Entry<Visibility> => ({
    id: country + day,
    project_id: project.id,
    kind: "visibility",
    title: base.prompt,
    provider: base.provider,
    status: "completed",
    origin: "live",
    created_at: day,
    observed_at: day,
    body: {
      ...base,
      at: day,
      text: "a.test is an option.",
      summary: "Mentioned a.test",
      model: day.endsWith("02") ? "model B" : base.model,
      capture: {
        platform: "chatgpt",
        country,
        snapshotId: "sd_test",
        citationsObserved,
      },
    },
  });
  const series = reports(project, [
    makeRow("US", "2026-01-01", false),
    makeRow("US", "2026-01-02", true),
    makeRow("IN", "2026-01-02", true),
  ]);
  assert.equal(series.length, 2);
  assert.equal(series[0].n, 2);
  assert.equal(series[0].trend[0].citationSamples, 0);
  assert.equal(series[0].trend[1].citationSamples, 1);
  assert.deepEqual(series[0].changes, []);
});
