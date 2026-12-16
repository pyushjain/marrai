import type {
  Entry,
  InvestigationResult,
  StrategyResult,
  VisibilityAnalytics,
} from "@marrai/contracts";

// Assemble a read-only investigation from the existing fictional preview data.
// The charts use the same observations and analytics as the demo Visibility tab.
export function demoInvestigation({
  analytics,
  audit,
  example,
}: {
  analytics: VisibilityAnalytics;
  audit: Entry<{ summary: string }>;
  example: StrategyResult;
}): InvestigationResult {
  const { from, to, query, summary, brands, trend, sources } = analytics;
  const percent = (n: number | null) =>
    n === null ? "unavailable" : `${(n * 100).toFixed(1)}%`;
  const change = (n: number | null) =>
    n === null
      ? "no comparison"
      : `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)} pp vs prior period`;
  const period = { from, to, origin: query.origin };
  const [answer] = example.evidence;
  const evidence = [
    answer,
    {
      id: audit.id,
      title: audit.title,
      at: audit.observed_at,
      kind: audit.kind,
      origin: audit.origin,
      summary: audit.body.summary,
    },
  ];
  const recommendation = example.recommendation;
  const title = "RelayNest visibility and citation opportunities";
  const text = `RelayNest appears in ${summary.mentionedAnswers} of ${summary.completed} sample answers (${percent(summary.visibility.value)} visibility). ${summary.citedAnswers} of ${summary.citationSamples} answers with citation coverage cite RelayNest’s own site. The next test: retest a sourced comparison table and track whether citations improve.`;
  const approvalId = "preview-experiment-review";
  const at = "2026-12-16T18:00:00.000Z";
  return {
    title,
    task: "Where does RelayNest appear in AI search, and what should we test next?",
    summary: text,
    highlights: [],
    evidence,
    memories: example.memories,
    memoryUsed: example.memories.length > 0,
    events: [],
    followUps: [],
    layout: { order: [], collapsed: [], pinned: [] },
    provider: "Illustration",
    model: "scripted example",
    usage: {},
    latencyMs: 0,
    modelCalls: 0,
    saved: true,
    approvals: [
      {
        id: approvalId,
        action: "propose_experiment",
        title: "Review the comparison table test",
        description: recommendation.experiment.change,
        payload: { experiment: recommendation.experiment },
        status: "pending",
        createdAt: at,
      },
    ],
    cards: [
      {
        id: "card-summary",
        kind: "summary",
        title,
        text,
        highlights: [],
        evidenceIds: recommendation.evidenceIds,
      },
      {
        id: "card-metrics",
        kind: "metrics",
        title: "Measured AI visibility",
        period,
        evidenceIds: [],
        items: [
          {
            label: "Visibility",
            value: percent(summary.visibility.value),
            note: `${change(summary.visibility.delta)} · ${summary.mentionedAnswers} of ${summary.completed} answers`,
          },
          {
            label: "Citation rate",
            value: percent(summary.citationRate.value),
            note: `${change(summary.citationRate.delta)} · ${summary.citationSamples} citation-eligible answers`,
          },
          {
            label: "Recommendation rate",
            value: percent(summary.recommendationRate.value),
            note: `${change(summary.recommendationRate.delta)} · ${summary.recommendationSamples} labeled answers`,
          },
          {
            label: "Share of voice",
            value: percent(summary.shareOfVoice.value),
            note: change(summary.shareOfVoice.delta),
          },
        ],
      },
      {
        id: "card-trend",
        kind: "trend",
        title: "Visibility over time",
        period,
        evidenceIds: [],
        brands: brands.map(({ id, name }) => ({ id, name })),
        points: trend.map(({ at, visibility }) => ({ at, values: visibility })),
        note: "Daily visibility across the simulated answer sample.",
      },
      {
        id: "card-competitors",
        kind: "comparison",
        title: "Competitor visibility",
        period,
        evidenceIds: [],
        rows: brands.map(
          ({ name, domain, visibility, delta, mentions, position }) => ({
            name,
            domain,
            visibility,
            delta,
            mentions,
            position,
          }),
        ),
        note: "Four tracked brands in the sample cohort.",
      },
      {
        id: "card-findings",
        kind: "findings",
        title: "Key findings",
        evidenceIds: evidence.map((s) => s.id),
        items: [
          {
            title: "Visibility is higher than first-party citation coverage",
            detail:
              "An answer can mention RelayNest without linking to its site. Review captured links before deciding which pages to improve.",
            severity: "high",
            evidenceIds: [answer.id],
          },
          {
            title: "Review crawl and page issues before publishing",
            detail: audit.body.summary,
            severity: "medium",
            evidenceIds: [audit.id],
          },
        ],
      },
      {
        id: "card-actions",
        kind: "actions",
        title: "Recommended actions",
        evidenceIds: recommendation.evidenceIds,
        items: [
          {
            id: "preview-action",
            title: recommendation.action,
            rationale: recommendation.rationale,
            effort: recommendation.effort,
            confidence: recommendation.uncertainty,
            experiment: recommendation.experiment,
            evidenceIds: recommendation.evidenceIds,
          },
        ],
      },
      {
        id: "card-sources",
        kind: "breakdown",
        title: "Where AI answers cite",
        period,
        evidenceIds: [answer.id],
        rows: sources
          .slice(0, 5)
          .map((s) => ({
            label: s.domain,
            value: s.answers,
            detail: `${s.citations} citations in the sample`,
          })),
        note: "Answers can cite multiple domains.",
      },
      {
        id: "card-experiment",
        kind: "experiment",
        title: recommendation.experiment.title,
        experimentId: null,
        body: recommendation.experiment,
        status: "proposed",
        note: "This fictional example shows a proposed experiment.",
        evidenceIds: recommendation.evidenceIds,
      },
      {
        id: "card-approval",
        kind: "approval",
        title: "Review the comparison table test",
        action: "propose_experiment",
        approvalId,
        status: "pending",
        description: recommendation.experiment.change,
        evidenceIds: [],
      },
    ],
  };
}
