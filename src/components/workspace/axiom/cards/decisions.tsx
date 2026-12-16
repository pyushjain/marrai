import { useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Crosshair,
  FlaskConical,
  X,
} from "lucide-react";
import {
  proposal,
  type InvestigationApproval,
  type InvestigationResult,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { EvidenceRefs } from "../evidence-refs";
import { dateLabel, humanize, type Card, type Inspect } from "../model";

export type Decide = (
  id: string,
  decision: "approved" | "rejected",
  reason?: string,
) => Promise<unknown>;
export const ranked = (items: Card<"findings">["items"]) => {
  const order = { high: 0, medium: 1, low: 2 };
  return [...items].sort((a, b) => order[a.severity] - order[b.severity]);
};

export function SummaryCard({
  card,
  result,
  focus,
  focused,
}: {
  card: Card<"summary">;
  result: InvestigationResult;
  focus: (id: string) => void;
  focused?: boolean;
}) {
  const finding = result.cards.find(
    (c) => c.kind === "findings" && c.id === "card-findings" && c.items.length,
  );
  const action = result.cards.find(
    (c) => c.kind === "actions" && c.items.length,
  );
  const topFinding =
    finding?.kind === "findings" ? ranked(finding.items)[0] : undefined;
  const topAction = action?.kind === "actions" ? action.items[0] : undefined;
  const comparisonNotes = result.cards.flatMap((c) =>
    c.kind === "metrics"
      ? c.items.filter((i) => i.label === "Visibility").map((i) => i.note)
      : [],
  );
  const missingComparison =
    comparisonNotes.length > 0 &&
    comparisonNotes.every((note) =>
      /no comparison|—\s+vs prior period/i.test(note),
    );
  return (
    <>
      <p className="ax-conclusion">{card.text}</p>
      {missingComparison && (
        <p className="ax-small ax-muted">
          No comparable prior-period visibility measurement is recorded.
        </p>
      )}
      {!focused && ((finding && topFinding) || (action && topAction)) && (
        <div className="ax-decision-strip">
          {finding && topFinding && (
            <button type="button" onClick={() => focus(finding.id)}>
              <Crosshair size={15} />
              <span>
                <small>Key finding</small>
                <strong>{topFinding.title}</strong>
              </span>
              <ArrowUpRight size={13} />
            </button>
          )}
          {action && topAction && (
            <button type="button" onClick={() => focus(action.id)}>
              <ArrowRight size={15} />
              <span>
                <small>First recommended action</small>
                <strong>{topAction.title}</strong>
              </span>
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      )}
      {card.highlights.length > 0 &&
        (focused ? (
          <ul className="ax-highlights">
            {card.highlights.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        ) : (
          <details>
            <summary>Executive highlights ({card.highlights.length})</summary>
            <ul className="ax-highlights">
              {card.highlights.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          </details>
        ))}
    </>
  );
}

export function FindingsCard({
  card,
  result,
  inspect,
}: {
  card: Card<"findings">;
  result: InvestigationResult;
  inspect: Inspect;
}) {
  return (
    <ol className="ax-ranked">
      {ranked(card.items).map((item, i) => (
        <li key={`${item.title}-${i}`}>
          <span className="ax-rank" aria-hidden="true">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div>
            <div className="ax-row-heading">
              <h4>{item.title}</h4>
              <span className="ax-severity" data-severity={item.severity}>
                {humanize(item.severity)} priority
              </span>
            </div>
            <p>{item.detail}</p>
            <EvidenceRefs
              ids={item.evidenceIds}
              result={result}
              inspect={inspect}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ActionsCard({
  card,
  result,
  inspect,
  showApproval,
}: {
  card: Card<"actions">;
  result: InvestigationResult;
  inspect: Inspect;
  showApproval: (id: string) => void;
}) {
  return (
    <ol className="ax-ranked ax-actions">
      {card.items.map((item, i) => {
        const experiment = item.experiment;
        const approval =
          experiment && experimentApproval(result.approvals, experiment);
        return (
          <li key={item.id}>
            <span className="ax-rank" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <h4>{item.title}</h4>
              <p>{item.rationale}</p>
              <dl className="ax-action-meta">
                <div>
                  <dt>Effort</dt>
                  <dd>{item.effort}</dd>
                </div>
                <div>
                  <dt>Confidence</dt>
                  <dd>{item.confidence}</dd>
                </div>
              </dl>
              {experiment && (
                <details>
                  <summary>Proposed experiment · {experiment.title}</summary>
                  <p>{experiment.hypothesis}</p>
                  <PlanFields plan={experiment} />
                  {approval && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => showApproval(approval.id)}
                    >
                      {humanize(approval.status)} · View decision{" "}
                      <ArrowUpRight />
                    </Button>
                  )}
                </details>
              )}
              <EvidenceRefs
                ids={item.evidenceIds}
                result={result}
                inspect={inspect}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function BriefCard({ card }: { card: Card<"brief"> }) {
  return (
    <>
      <dl className="ax-fields">
        <div>
          <dt>Target page</dt>
          <dd>{card.targetPage}</dd>
        </div>
        <div>
          <dt>Content angle</dt>
          <dd>{card.angle}</dd>
        </div>
      </dl>
      {!!card.outline.length && (
        <ol className="ax-highlights">
          {card.outline.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ol>
      )}
      {card.notes && <p className="ax-note">{card.notes}</p>}
    </>
  );
}

type Plan = Card<"experiment">["body"];
function experimentApproval(approvals: InvestigationApproval[], plan: Plan) {
  return approvals.find((a) => {
    if (a.action !== "propose_experiment") return false;
    const candidate = proposal.safeParse(a.payload.experiment);
    return (
      candidate.success &&
      (Object.keys(plan) as (keyof Plan)[]).every(
        (key) => candidate.data[key] === plan[key],
      )
    );
  });
}
function PlanFields({ plan }: { plan: Plan }) {
  return (
    <dl className="ax-fields">
      <div>
        <dt>Change</dt>
        <dd>{plan.change}</dd>
      </div>
      <div>
        <dt>Target page</dt>
        <dd>{plan.targetPage}</dd>
      </div>
      <div>
        <dt>Baseline</dt>
        <dd>{plan.baseline}</dd>
      </div>
      <div>
        <dt>Success criteria</dt>
        <dd>{plan.criteria}</dd>
      </div>
      <div>
        <dt>Desired direction</dt>
        <dd>{plan.direction}</dd>
      </div>
      <div>
        <dt>Measurement window</dt>
        <dd>{plan.days} days</dd>
      </div>
    </dl>
  );
}

export function ExperimentCard({
  card,
  result,
  inspect,
  showApproval,
}: {
  card: Card<"experiment">;
  result: InvestigationResult;
  inspect: Inspect;
  showApproval: (id: string) => void;
}) {
  const approval = !card.experimentId
    ? experimentApproval(result.approvals, card.body)
    : undefined;
  const recordId = approval?.resultId ?? card.experimentId;
  return (
    <>
      <p className="ax-experiment-lead">
        <FlaskConical size={17} />
        {card.body.hypothesis}
      </p>
      <PlanFields plan={card.body} />
      <p className="ax-note">
        {approval
          ? approval.status === "pending"
            ? "Awaiting approval · " + card.note
            : humanize(approval.status)
          : `${humanize(card.status)} · ${card.note}`}
      </p>
      {approval?.status === "pending" && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => showApproval(approval.id)}
        >
          Review approval <ArrowRight />
        </Button>
      )}
      {recordId && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => inspect(recordId, "evidence")}
        >
          View experiment record <ArrowUpRight />
        </Button>
      )}
    </>
  );
}

export function ApprovalCard({
  approval,
  decide,
  inspect,
}: {
  approval: Omit<InvestigationApproval, "payload" | "createdAt">;
  decide?: Decide;
  inspect: Inspect;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function submit(decision: "approved" | "rejected", reason?: string) {
    if (!decide || lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      await decide(approval.id, decision, reason);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to save this decision.",
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const label =
    approval.action === "propose_experiment"
      ? "Approve experiment"
      : approval.action === "audit_competitor"
        ? "Approve audit"
        : "Approve feedback";
  return (
    <div className="ax-approval">
      <span className="ax-status" data-status={approval.status}>
        <i />
        {approval.status === "pending"
          ? "Awaiting decision"
          : humanize(approval.status)}
        {approval.decidedAt && ` · ${dateLabel(approval.decidedAt)}`}
      </span>
      <p>{approval.description}</p>
      {error && (
        <p role="alert" className="ax-error">
          {error}
        </p>
      )}
      {approval.status === "pending" &&
        (decide ? (
          <>
            {rejecting ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = String(
                    new FormData(e.currentTarget).get("reason") ?? "",
                  ).trim();
                  void submit("rejected", reason || undefined);
                }}
                className="ax-reject"
              >
                <label>
                  Reason for declining (optional)
                  <textarea
                    autoFocus
                    name="reason"
                    maxLength={600}
                    rows={2}
                    className="ax-input"
                  />
                </label>
                <div>
                  <Button
                    type="submit"
                    variant="destructive"
                    size="sm"
                    disabled={pending}
                  >
                    Confirm rejection
                  </Button>{" "}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => setRejecting(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  onClick={() => void submit("approved")}
                >
                  <Check /> {label}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setRejecting(true)}
                >
                  <X /> Reject
                </Button>
              </div>
            )}
            {pending && (
              <p role="status" className="ax-muted">
                Saving decision…
              </p>
            )}
          </>
        ) : (
          <p className="ax-note">Approvals are read-only in preview.</p>
        ))}
      {approval.resultId && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => inspect(approval.resultId!, "evidence")}
        >
          View{" "}
          {approval.action === "propose_experiment" ? "experiment" : "result"}{" "}
          record <ArrowUpRight />
        </Button>
      )}
    </div>
  );
}
