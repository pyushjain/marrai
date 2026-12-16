import type { InvestigationCard, InvestigationResult } from "@marrai/contracts";
import { EvidenceRefs } from "./evidence-refs";
import {
  BreakdownCard,
  ComparisonCard,
  MetricsCard,
  TrendCard,
} from "./cards/analytics";
import {
  ActionsCard,
  ApprovalCard,
  BriefCard,
  FindingsCard,
  SummaryCard,
  type Decide,
} from "./cards/decisions";
import type { Inspect } from "./model";

export interface CardContext {
  result: InvestigationResult;
  domain: string;
  ownBrandId?: string;
  inspect: Inspect;
  focus: (id: string) => void;
  decide?: Decide;
  investigate?: (title: string) => void;
  focused?: boolean;
}

function Body({
  card,
  context,
}: {
  card: InvestigationCard;
  context: CardContext;
}) {
  const { result, focused, domain, inspect, decide } = context;
  switch (card.kind) {
    case "summary":
      return <SummaryCard card={card} {...context} />;
    case "metrics": {
      if (
        !focused &&
        card.id.startsWith("card-comparison-metrics") &&
        result.cards.some(
          (other) =>
            other.kind === "metrics" &&
            !other.id.startsWith("card-comparison-metrics") &&
            JSON.stringify([other.items, other.period, other.evidenceIds]) ===
              JSON.stringify([card.items, card.period, card.evidenceIds]),
        )
      ) {
        const anyChange = card.items.some((item) =>
          /^[+−-]?\d/.test(item.note),
        );
        return (
          <p className="ax-small ax-muted">
            {anyChange
              ? "Comparable changes are shown with the measured metrics."
              : "Prior-period change unavailable for this sample."}
          </p>
        );
      }
      const source = result.evidence.find(
        (s) =>
          card.evidenceIds.includes(s.id) && s.kind === "visibility_snapshot",
      );
      const related = result.cards.find(
        (c) =>
          (c.kind === "trend" || c.kind === "comparison") &&
          c.evidenceIds.some((id) => card.evidenceIds.includes(id)),
      );
      // Older saved runs carry the dates in the linked chart/evidence, rather than the KPI card.
      const dates =
        related?.kind === "trend" || related?.kind === "comparison"
          ? related.note.match(
              /\b(\d{4}-\d{2}-\d{2})\b.*?\b(\d{4}-\d{2}-\d{2})\b/,
            )
          : source?.summary.match(
              /\b(\d{4}-\d{2}-\d{2})\b to \b(\d{4}-\d{2}-\d{2})\b/,
            );
      return (
        <MetricsCard
          card={card}
          inferred={
            dates && source
              ? { from: dates[1], to: dates[2], origin: source.origin }
              : undefined
          }
        />
      );
    }
    case "trend":
      return <TrendCard card={card} ownId={context.ownBrandId ?? domain} />;
    case "breakdown":
      return <BreakdownCard card={card} />;
    case "comparison":
      return <ComparisonCard card={card} domain={domain} focused={focused} />;
    case "findings":
      return <FindingsCard card={card} result={result} inspect={inspect} />;
    case "actions":
      return (
        <ActionsCard
          card={card}
          result={result}
          inspect={inspect}
          investigate={context.investigate}
        />
      );
    case "brief":
      return <BriefCard card={card} />;
    case "approval":
      return (
        <ApprovalCard
          approval={
            result.approvals.find((a) => a.id === card.approvalId) ?? {
              ...card,
              id: card.approvalId,
            }
          }
          inspect={inspect}
          decide={decide}
        />
      );
  }
}

export function CardRenderer({
  card,
  context,
}: {
  card: InvestigationCard;
  context: CardContext;
}) {
  return (
    <div className="ax-module-body">
      <Body card={card} context={context} />
      {context.focused &&
        card.kind !== "findings" &&
        card.kind !== "actions" && (
          <EvidenceRefs
            ids={card.evidenceIds}
            result={context.result}
            inspect={context.inspect}
          />
        )}
    </div>
  );
}
