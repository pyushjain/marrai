// Shared by the API and the explicitly synthetic demo. All rates are fractions.
export type AnalyticsOrigin = "live" | "imported" | "synthetic";
export type SourceType =
  "first_party" | "competitor" | "community" | "reference" | "other";
export interface TrackedBrand {
  id: string;
  domain: string;
  name: string;
  own: boolean;
}
export interface AnalyticsObservation {
  id: string;
  promptId: string;
  prompt: string;
  provider: string;
  platform: string;
  model: string;
  country: string;
  origin: AnalyticsOrigin;
  status: "queued" | "running" | "completed" | "failed";
  at: string;
  citationsObserved: boolean;
  recommended?: boolean | null;
  mentions: { brandId: string; count: number; position: number | null }[];
  citations: { url: string; domain: string; type: SourceType }[];
}
export interface AnalyticsQuery {
  days: 7 | 30 | 90;
  platform?: string;
  country?: string;
  promptId?: string;
  origin: AnalyticsOrigin | "combined" | "all"; // Query scopes; individual observations keep their origin.
}
export interface AnalyticsMetric {
  value: number | null;
  previous: number | null;
  delta: number | null;
}
export interface VisibilityAnalytics {
  query: AnalyticsQuery;
  from: string;
  to: string;
  updatedAt: string | null;
  options: {
    platforms: { id: string; label: string }[];
    countries: string[];
    origins: AnalyticsOrigin[];
  };
  summary: {
    visibility: AnalyticsMetric;
    citationRate: AnalyticsMetric;
    recommendationRate: AnalyticsMetric;
    shareOfVoice: AnalyticsMetric;
    position: AnalyticsMetric;
    completed: number;
    pending: number;
    failed: number;
    citationSamples: number;
    rankedAnswers: number;
    mentionedAnswers: number;
    citedAnswers: number;
    answersWithCitations: number;
    observedCitations: number;
    recommendationSamples: number;
    recommendedAnswers: number;
    recommendedWithCitationCoverage: number;
    recommendedWithoutFirstPartyCitation: number;
  };
  brands: (TrackedBrand & {
    visibility: number | null;
    delta: number | null;
    mentions: number;
    mentionedAnswers: number;
    shareOfVoice: number | null;
    position: number | null;
    rankedAnswers: number;
    citedAnswers: number;
  })[];
  trend: {
    at: string;
    responses: number;
    visibility: Record<string, number | null>;
    citationRate: number | null;
    position: Record<string, number | null>;
  }[];
  sources: {
    domain: string;
    type: SourceType;
    answers: number;
    usage: number | null;
    urls: number;
    citations: number;
    competitorOnlyAnswers: number;
  }[];
  pages: {
    url: string;
    domain: string;
    type: SourceType;
    answers: number;
    usage: number | null;
  }[];
  prompts: {
    id: string;
    prompt: string;
    answers: number;
    visibility: number | null;
    citationRate: number | null;
    position: number | null;
    lastCaptured: string;
    competitorGap: {
      name: string;
      domain: string;
      missingAnswers: number;
    } | null;
  }[];
  platforms: {
    id: string;
    label: string;
    answers: number;
    visibility: number | null;
    citationRate: number | null;
    recommendationRate: number | null;
  }[];
  recent: AnalyticsObservation[];
}

const labels: Record<string, string> = {
  "Synthetic panel": "Buyer panel", // Platform key on older workspace records.
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  google_ai_mode: "Google AI Mode",
  google_ai_overviews: "Google AI Overviews",
  claude: "Claude",
  perplexity: "Perplexity",
};
export const platformLabel = (id: string) => labels[id] ?? id;
const ratio = (n: number, d: number) => (d ? n / d : null);
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const delta = (value: number | null, previous: number | null) =>
  value === null || previous === null ? null : value - previous;
const metric = (
  value: number | null,
  previous: number | null,
): AnalyticsMetric => ({ value, previous, delta: delta(value, previous) });
const date = (at: number) => new Date(at).toISOString().slice(0, 10);
const dayMs = 86_400_000;

export function aggregateVisibility(
  brands: TrackedBrand[],
  observations: AnalyticsObservation[],
  query: AnalyticsQuery,
  now: string,
): VisibilityAnalytics {
  const end = Date.parse(now.slice(0, 10) + "T00:00:00Z") + dayMs;
  const start = end - query.days * dayMs;
  const previousStart = start - query.days * dayMs;
  const own = brands.find((b) => b.own)?.id;
  const eligible = query.origin === "all" ? observations : observations.filter((r) =>
    query.origin === "combined"
      ? r.origin === "imported" || r.origin === "synthetic"
      : r.origin === query.origin,
  );
  const selected = eligible.filter(
    (r) =>
      (!query.platform || r.platform === query.platform) &&
      (!query.country || r.country === query.country) &&
      (!query.promptId || r.promptId === query.promptId),
  );
  const current = selected.filter(
    (r) => Date.parse(r.at) >= start && Date.parse(r.at) < end,
  );
  const complete = current.filter((r) => r.status === "completed");
  const previous = selected.filter(
    (r) =>
      r.status === "completed" &&
      Date.parse(r.at) >= previousStart &&
      Date.parse(r.at) < start,
  );
  const stats = (rows: AnalyticsObservation[], id = own) => {
    const mentions = rows.flatMap((r) =>
      r.mentions.filter((m) => m.brandId === id),
    );
    const count = mentions.reduce((sum, m) => sum + m.count, 0);
    const total = rows.reduce(
      (sum, r) => sum + r.mentions.reduce((n, m) => n + m.count, 0),
      0,
    );
    const mentioned = rows.filter((r) =>
      r.mentions.some((m) => m.brandId === id && m.count > 0),
    ).length;
    const ranks = mentions.flatMap((m) =>
      m.position === null ? [] : [m.position],
    );
    const domain = brands.find((b) => b.id === id)?.domain;
    const citationRows = rows.filter((r) => r.citationsObserved);
    const citesBrand = (r: AnalyticsObservation) =>
      domain !== undefined &&
      r.citations.some(
        (c) => c.domain === domain || c.domain.endsWith("." + domain),
      );
    const cited = citationRows.filter(citesBrand).length;
    const judged = rows.filter((r) => typeof r.recommended === "boolean");
    const recommended = judged.filter((r) => r.recommended === true);
    const recommendedWithCoverage = recommended.filter(
      (r) => r.citationsObserved,
    );
    return {
      visibility: ratio(mentioned, rows.length),
      citationRate: ratio(cited, citationRows.length),
      shareOfVoice: ratio(count, total),
      position: mean(ranks),
      rankedAnswers: ranks.length,
      count,
      mentioned,
      cited,
      citationSamples: citationRows.length,
      recommendationSamples: judged.length,
      recommendedAnswers: recommended.length,
      recommendationRate: ratio(recommended.length, judged.length),
      recommendedWithCitationCoverage: recommendedWithCoverage.length,
      recommendedWithoutFirstPartyCitation: recommendedWithCoverage.filter(
        (r) => !citesBrand(r),
      ).length,
    };
  };
  const a = stats(complete),
    b = stats(previous);
  const pages = new Map<string, VisibilityAnalytics["pages"][number]>();
  const sources = new Map<
    string,
    VisibilityAnalytics["sources"][number] & { urlSet: Set<string> }
  >();
  for (const row of complete.filter((r) => r.citationsObserved)) {
    const seen = new Set<string>();
    const competitorOnly =
      row.mentions.some((m) => m.brandId !== own) &&
      !row.mentions.some((m) => m.brandId === own);
    for (const c of new Map(row.citations.map((c) => [c.url, c])).values()) {
      const page = pages.get(c.url) ?? { ...c, answers: 0, usage: null };
      page.answers++;
      pages.set(c.url, page);
      const source = sources.get(c.domain) ?? {
        domain: c.domain,
        type: c.type,
        answers: 0,
        usage: null,
        urls: 0,
        citations: 0,
        competitorOnlyAnswers: 0,
        urlSet: new Set<string>(),
      };
      source.citations++;
      source.urlSet.add(c.url);
      if (!seen.has(c.domain)) {
        source.answers++;
        if (competitorOnly) source.competitorOnlyAnswers++;
      }
      seen.add(c.domain);
      sources.set(c.domain, source);
    }
  }
  const platformIds = [...new Set(eligible.map((r) => r.platform))].sort();
  const promptIds = [...new Set(complete.map((r) => r.promptId))];
  return {
    query,
    from: date(start),
    to: date(end - dayMs),
    updatedAt:
      complete
        .map((r) => r.at)
        .sort()
        .at(-1) ?? null,
    options: {
      platforms: platformIds.map((id) => ({ id, label: platformLabel(id) })),
      countries: [...new Set(eligible.map((r) => r.country))].sort(),
      origins: [...new Set(observations.map((r) => r.origin))],
    },
    summary: {
      visibility: metric(a.visibility, b.visibility),
      citationRate: metric(a.citationRate, b.citationRate),
      recommendationRate: metric(a.recommendationRate, b.recommendationRate),
      shareOfVoice: metric(a.shareOfVoice, b.shareOfVoice),
      position: metric(a.position, b.position),
      completed: complete.length,
      pending: current.filter((r) => ["queued", "running"].includes(r.status))
        .length,
      failed: current.filter((r) => r.status === "failed").length,
      citationSamples: a.citationSamples,
      rankedAnswers: a.rankedAnswers,
      mentionedAnswers: a.mentioned,
      citedAnswers: a.cited,
      answersWithCitations: complete.filter(
        (row) => row.citationsObserved && row.citations.length > 0,
      ).length,
      observedCitations: [...pages.values()].reduce(
        (total, page) => total + page.answers,
        0,
      ),
      recommendationSamples: a.recommendationSamples,
      recommendedAnswers: a.recommendedAnswers,
      recommendedWithCitationCoverage: a.recommendedWithCitationCoverage,
      recommendedWithoutFirstPartyCitation:
        a.recommendedWithoutFirstPartyCitation,
    },
    brands: brands
      .map((brand) => {
        const current = stats(complete, brand.id),
          prior = stats(previous, brand.id);
        return {
          ...brand,
          visibility: current.visibility,
          delta: delta(current.visibility, prior.visibility),
          mentions: current.count,
          mentionedAnswers: current.mentioned,
          shareOfVoice: current.shareOfVoice,
          position: current.position,
          rankedAnswers: current.rankedAnswers,
          citedAnswers: current.cited,
        };
      })
      .sort(
        (a, b) =>
          (b.visibility ?? -1) - (a.visibility ?? -1) ||
          a.name.localeCompare(b.name),
      ),
    trend: Array.from({ length: query.days }, (_, i) => {
      const at = date(start + i * dayMs),
        rows = complete.filter((r) => r.at.slice(0, 10) === at);
      return {
        at,
        responses: rows.length,
        visibility: Object.fromEntries(
          brands.map((brand) => [brand.id, stats(rows, brand.id).visibility]),
        ),
        position: Object.fromEntries(
          brands.map((brand) => [brand.id, stats(rows, brand.id).position]),
        ),
        citationRate: stats(rows).citationRate,
      };
    }),
    sources: [...sources.values()]
      .map(({ urlSet, ...s }) => ({
        ...s,
        urls: urlSet.size,
        usage: ratio(s.answers, a.citationSamples),
      }))
      .sort(
        (a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain),
      ),
    pages: [...pages.values()]
      .map((p) => ({ ...p, usage: ratio(p.answers, a.citationSamples) }))
      .sort((a, b) => b.answers - a.answers || a.url.localeCompare(b.url)),
    prompts: promptIds
      .map((id) => {
        const rows = complete.filter((r) => r.promptId === id),
          s = stats(rows);
        const absent = rows.filter(
          (r) => !r.mentions.some((m) => m.brandId === own),
        );
        const [gap] = brands
          .filter((brand) => !brand.own)
          .map((brand) => ({
            name: brand.name,
            domain: brand.domain,
            missingAnswers: absent.filter((r) =>
              r.mentions.some((m) => m.brandId === brand.id),
            ).length,
          }))
          .sort(
            (a, b) =>
              b.missingAnswers - a.missingAnswers ||
              a.domain.localeCompare(b.domain),
          );
        return {
          id,
          prompt: rows[0].prompt,
          answers: rows.length,
          visibility: s.visibility,
          citationRate: s.citationRate,
          position: s.position,
          competitorGap: gap?.missingAnswers ? gap : null,
          lastCaptured: rows
            .map((r) => r.at)
            .sort()
            .at(-1)!,
        };
      })
      .sort((a, b) => b.answers - a.answers),
    platforms: platformIds
      .map((id) => {
        const rows = complete.filter((r) => r.platform === id),
          s = stats(rows);
        return {
          id,
          label: platformLabel(id),
          answers: rows.length,
          visibility: s.visibility,
          citationRate: s.citationRate,
          recommendationRate: s.recommendationRate,
        };
      })
      .filter((p) => p.answers),
    recent: [...current]
      .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
      .slice(0, 25),
  };
}
