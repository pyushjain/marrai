import type {
  Entry,
  Project,
  SignalReport,
  Visibility,
} from "@marrai/contracts";
export const visibilityReportLimit = 300;
const owns = (host: string, d: string) => host === d || host.endsWith("." + d);
export function reports(
  p: Project,
  records: Entry<Visibility>[],
): SignalReport[] {
  const groups = Map.groupBy(records, (r) =>
    JSON.stringify([
      r.body.provider,
      r.body.capture?.platform ??
        ("platform" in r.body ? r.body.platform : undefined),
      r.body.capture?.country ??
        ("country" in r.body ? r.body.country : undefined),
      // The public interface can switch its underlying model between two captures.
      r.body.provider === "Bright Data" ? "Web interface" : r.body.model,
      r.origin,
    ]),
  );
  return [...groups]
    .filter(([, rows]) => rows[0].body.provider)
    .map<SignalReport>(([key, rows]) => {
      const [provider, platform, country, model] = JSON.parse(key) as [
        string,
        SignalReport["platform"] | null,
        string | null,
        string,
      ];
      const samples = rows
        .filter((r) => r.status === "completed")
        .sort(
          (a, b) =>
            new Date(a.observed_at).getTime() -
            new Date(b.observed_at).getTime(),
        );
      const n = samples.length,
        rec = samples.filter((r) => r.body.recommended !== null);
      const cites = new Map<string, SignalReport["citations"][number]>(),
        last = new Map<string, Entry<Visibility>>(),
        changes: SignalReport["changes"] = [],
        days = new Map<string, SignalReport["trend"][number]>();
      for (const r of samples) {
        for (const source of r.body.citations) {
          const c = cites.get(source.url) ?? {
            source,
            count: 0,
            firstParty: owns(source.domain, p.domain),
            recordIds: [],
          };
          c.count++;
          c.recordIds.push(r.id);
          cites.set(source.url, c);
        }
        const citationData = r.body.capture?.citationsObserved !== false;
        if (citationData) {
          const prev = last.get(r.body.promptId);
          if (prev) {
            const a = new Set(prev.body.citations.map((c) => c.url)),
              b = new Set(r.body.citations.map((c) => c.url));
            changes.push({
              prompt: r.body.prompt,
              id: r.id,
              previousId: prev.id,
              gained: [...b].filter((u) => !a.has(u)),
              lost: [...a].filter((u) => !b.has(u)),
            });
          }
          last.set(r.body.promptId, r);
        }
        const day = new Date(r.observed_at).toISOString().slice(0, 10);
        const d = days.get(day) ?? {
          at: day,
          mentions: 0,
          responses: 0,
          cited: 0,
          ...(platform ? { citationSamples: 0 } : {}),
          brandCount: 0,
          totalCount: 0,
          recommended: 0,
          classified: 0,
        };
        if (citationData && d.citationSamples !== undefined)
          d.citationSamples++;
        if (r.body.citations.some((c) => owns(c.domain, p.domain))) d.cited++;
        d.brandCount += r.body.counts[p.domain] ?? 0;
        d.totalCount += Object.values(r.body.counts).reduce((a, b) => a + b, 0);
        if (r.body.recommended !== null) d.classified++;
        if (r.body.recommended) d.recommended++;
        d.responses++;
        if (r.body.counts[p.domain] > 0) d.mentions++;
        days.set(day, d);
      }
      const total = [...days.values()].reduce((a, d) => a + d.totalCount, 0);
      return {
        provider,
        model,
        platform: platform ?? undefined,
        country: country ?? undefined,
        origin: rows[0].origin,
        n,
        attempted: rows.length,
        from: new Date(
          samples[0]?.observed_at ?? rows[0].observed_at,
        ).toISOString(),
        to: new Date(
          samples.at(-1)?.observed_at ?? rows[0].observed_at,
        ).toISOString(),
        visibility: n
          ? samples.filter((r) => r.body.counts[p.domain] > 0).length / n
          : null,
        recommendation: rec.length
          ? rec.filter((r) => r.body.recommended).length / rec.length
          : null,
        eligibleRecommendations: rec.length,
        gaps: samples
          .filter(
            (r) =>
              r.body.capture?.citationsObserved !== false &&
              !r.body.citations.some((c) => owns(c.domain, p.domain)),
          )
          .flatMap((r) =>
            r.body.citations
              .filter((c) => p.competitors.some((d) => owns(c.domain, d)))
              .map((c) => ({
                domain: c.domain,
                prompt: r.body.prompt,
                recordId: r.id,
                url: c.original,
              })),
          )
          .slice(-25)
          .reverse(),
        competitors: [p.domain, ...p.competitors].map((domain) => {
          const mentions = samples.reduce(
            (a, r) => a + (r.body.counts[domain] ?? 0),
            0,
          );
          return {
            domain,
            mentions,
            share: total ? mentions / total : null,
            citedResponses: samples.filter((r) =>
              r.body.citations.some((c) => owns(c.domain, domain)),
            ).length,
          };
        }),
        citations: [...cites.values()]
          .sort((a, b) => b.count - a.count)
          .slice(0, 60),
        changes: changes.reverse().slice(0, 40),
        trend: [...days.values()],
      };
    });
}
