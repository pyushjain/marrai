import type {
  AnalyticsObservation,
  Entry,
  Project,
  SourceType,
  SourceUrl,
  TrackedBrand,
} from "@marrai/contracts";

export function normalizeCitation(original: string): SourceUrl | null {
  try {
    const u = new URL(original);
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      original.length > 2048
    )
      return null;
    u.hash = "";
    for (const key of [...u.searchParams.keys()])
      if (/^utm_|^(gclid|fbclid)$/i.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    return { original, url: u.href, domain: u.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}
export const owns = (host: string, domain: string) =>
  host === domain || host.endsWith("." + domain);
export function sourceType(host: string, brands: TrackedBrand[]): SourceType {
  if (brands.some((b) => b.own && owns(host, b.domain))) return "first_party";
  if (brands.some((b) => !b.own && owns(host, b.domain))) return "competitor";
  if (
    [
      "reddit.com",
      "quora.com",
      "stackoverflow.com",
      "stackexchange.com",
      "news.ycombinator.com",
    ].some((d) => owns(host, d))
  )
    return "community";
  if (
    ["wikipedia.org", "wikimedia.org", "britannica.com"].some((d) =>
      owns(host, d),
    )
  )
    return "reference";
  return "other";
}
export function projectBrands(project: Project): TrackedBrand[] {
  return [project.domain, ...project.competitors].map((domain, i) => ({
    id: domain,
    domain,
    own: i === 0,
    name:
      i === 0
        ? project.profile.brand || domain.split(".")[0]
        : domain.split(".")[0],
  }));
}
function pattern(names: string[]) {
  const alternatives = [...new Set(names.filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return alternatives
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`,
        "giu",
      )
    : null;
}
export function occurrences(text: string, names: string[]) {
  const regex = pattern(names);
  return regex ? [...text.matchAll(regex)].length : 0;
}
export function extractRankings(
  text: string,
  brands: (TrackedBrand & { aliases?: string[] })[],
) {
  // Only explicit numbered list headings. Prose order is not a recommendation rank.
  const lines = text.split(/\r?\n/).flatMap((line) => {
    const match = line.match(
      /^\s*(?:#{1,6}\s*)?(?:\*\*)?(\d{1,3})[.)]\s+(.{1,240})$/,
    );
    if (!match || Number(match[1]) < 1 || Number(match[1]) > 100) return [];
    const heading = match[2].split(/\s[—–]\s|:\s/)[0];
    const plain = heading
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`]/g, "")
      .trim();
    const found = brands.filter((b) => {
      const names = [
        b.domain,
        b.name,
        b.domain.split(".")[0],
        ...(b.aliases ?? []),
      ];
      const regex = pattern(names);
      return regex?.exec(plain)?.index === 0;
    });
    return found.length === 1
      ? [
          {
            brandId: found[0].id,
            position: Number(match[1]),
            evidence: line.trim(),
          },
        ]
      : [];
  });
  // Multiple lists / repeated positions are ambiguous and remain unranked.
  if (
    lines.length < 2 ||
    new Set(lines.map((r) => r.position)).size !== lines.length ||
    new Set(lines.map((r) => r.brandId)).size !== lines.length
  )
    return [];
  return lines;
}
export function observationFromEntry(
  row: Entry,
  brands: (TrackedBrand & { aliases?: string[] })[],
): AnalyticsObservation {
  const b = row.body;
  const capture = b.capture as Record<string, unknown> | undefined;
  const completed = row.status === "completed";
  const text = typeof b.text === "string" ? b.text : "";
  const prose = text
    .replace(/^Recommended brands:.*$/gim, "")
    .replace(/https?:\/\/[^\s)]+/g, "");
  const counts = (b.counts ?? {}) as Record<string, number>;
  const ranks = extractRankings(text, brands);
  const citations =
    completed && Array.isArray(b.citations)
      ? b.citations.flatMap((c: SourceUrl) => {
          const source = normalizeCitation(c.original || c.url);
          return source
            ? [
                {
                  url: source.url,
                  domain: source.domain,
                  type: sourceType(source.domain, brands),
                },
              ]
            : [];
        })
      : [];
  return {
    id: row.id,
    promptId: String(b.promptId),
    prompt: String(b.prompt ?? row.title),
    provider: String(b.provider ?? row.provider),
    platform: String(
      capture?.platform ?? b.platform ?? b.provider ?? row.provider,
    ),
    model: String(b.model ?? "Web interface"),
    country: String(capture?.country ?? b.country ?? "default"),
    origin: row.origin,
    status: row.status as AnalyticsObservation["status"],
    at: new Date(
      completed && typeof b.at === "string" ? b.at : row.observed_at,
    ).toISOString(),
    citationsObserved: completed && capture?.citationsObserved !== false,
    recommended:
      completed && typeof b.recommended === "boolean" ? b.recommended : null,
    mentions: completed
      ? brands.flatMap((brand) => {
          const count =
            text && !(row.origin === "imported" && b.importDetails)
              ? occurrences(prose, [
                  brand.domain,
                  brand.domain.split(".")[0],
                  brand.name,
                  ...(brand.aliases ?? []),
                ])
              : (counts[brand.domain] ?? 0);
          return count > 0
            ? [
                {
                  brandId: brand.id,
                  count,
                  position:
                    ranks.find((r) => r.brandId === brand.id)?.position ?? null,
                },
              ]
            : [];
        })
      : [],
    citations: [...new Map(citations.map((c) => [c.url, c])).values()],
  };
}
