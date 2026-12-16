import type {
  Entry,
  InvestigationCard,
  InvestigationLayout,
  InvestigationResult,
  Snapshot,
} from "@marrai/contracts";

export type Investigation = Entry<
  InvestigationResult | { task?: string; error?: string; parentId?: string }
>;
export type Benchmark = Snapshot["benchmarks"][number];
export type Inspect = (id: string, lane?: "evidence" | "memory") => void;
export type Card<K extends InvestigationCard["kind"]> = Extract<
  InvestigationCard,
  { kind: K }
>;
export type InspectorView = {
  tab: "evidence" | "memory" | "activity" | "approvals" | "focus" | "compare";
  id?: string;
  via?: "evidence" | "memory" | "approvals" | "compare";
};

export const resultOf = (
  row?: Investigation,
): InvestigationResult | undefined =>
  row?.status === "completed" && "cards" in row.body ? row.body : undefined;
export const isActive = (row: { status: string }) =>
  ["queued", "running"].includes(row.status);
export const pendingOf = (result?: InvestigationResult) =>
  result?.approvals.filter((a) => a.status === "pending") ?? [];
export const statusOf = (row: Investigation) =>
  pendingOf(resultOf(row)).length ? "Awaiting approval" : humanize(row.status);
export const humanize = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
export const originLabel = (value: string) =>
  ({
    live: "Live data",
    imported: "Imported data",
    synthetic: "Simulated data",
    combined: "Imported + simulated",
    all: "All recorded origins",
  })[value] ?? humanize(value);
export const dateLabel = (value: string, year = true) => {
  const date = new Date(value);
  return Number.isNaN(+date)
    ? value
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        ...(year ? { year: "numeric" as const } : {}),
        timeZone: "UTC",
      }).format(date);
};
export const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});
export const pct = (value: number | null) =>
  value === null ? "Not measured" : `${(value * 100).toFixed(1)}%`;
export const points = (value: number | null) =>
  value === null
    ? "Not measured"
    : `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;

export const cardNames: Record<InvestigationCard["kind"], string> = {
  summary: "Executive conclusion",
  metrics: "Performance",
  trend: "Time series",
  breakdown: "Breakdown",
  comparison: "Competitive position",
  findings: "Findings",
  actions: "Action plan",
  experiment: "Experiment",
  approval: "Decision",
  brief: "Content brief",
};
const priority: InvestigationCard["kind"][] = [
  "summary",
  "metrics",
  "trend",
  "comparison",
  "findings",
  "actions",
  "experiment",
  "approval",
  "breakdown",
  "brief",
];
export const defaultLayout = (): InvestigationLayout => ({
  order: [],
  pinned: [],
  collapsed: [],
});

export function orderedCards(
  cards: InvestigationCard[],
  layout: InvestigationLayout,
) {
  const rank = new Map(layout.order.map((id, i) => [id, i]));
  return [...cards].sort(
    (a, b) =>
      Number(layout.pinned.includes(b.id)) -
        Number(layout.pinned.includes(a.id)) ||
      (rank.get(a.id) ?? 100) - (rank.get(b.id) ?? 100) ||
      priority.indexOf(a.kind) - priority.indexOf(b.kind),
  );
}

export function memoryState(result: InvestigationResult) {
  if (result.memories.length) return "retrieved";
  if (result.memoryRecall) return result.memoryRecall;
  const recall = result.events.filter((e) =>
    /recalled confirmed business context|checked for relevant past experience/i.test(
      e.label,
    ),
  );
  if (recall.some((e) => /no matching historical/i.test(e.detail ?? "")))
    return "no_matches";
  if (
    recall.some((e) =>
      /unavailable|skipped|timed out|not configured/i.test(e.detail ?? ""),
    )
  )
    return "unavailable";
  return recall.length ? "unconfirmed" : "not_requested";
}

export function memoryLinks(result: InvestigationResult, sourceId: string) {
  return result.cards.flatMap((card) => {
    if (card.kind === "actions" || card.kind === "findings")
      return card.items
        .filter((item) => item.evidenceIds.includes(sourceId))
        .map((item) => ({
          title: item.title,
          cardId: card.id,
          kind: card.kind === "actions" ? "Recommendation" : "Finding",
        }));
    return card.evidenceIds.includes(sourceId)
      ? [
          {
            title:
              card.kind === "summary" ? "Executive conclusion" : card.title,
            cardId: card.id,
            kind: cardNames[card.kind],
          },
        ]
      : [];
  });
}
