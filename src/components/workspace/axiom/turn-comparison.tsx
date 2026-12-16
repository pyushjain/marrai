import {
  BrainCircuit,
  CheckCircle2,
  CircleOff,
  GitCompareArrows,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { TurnComparison } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { AxiomMarkdown } from "./axiom-markdown";
import { dateLabel, humanize } from "./model";

export function TurnComparisonView({
  comparison,
  onRetry,
  onInspectSource,
}: {
  comparison: TurnComparison;
  onRetry?: () => void;
  onInspectSource?: (sourceId: string) => void;
}) {
  const running = comparison.status === "running";
  const failed = comparison.status === "failed";
  const off = comparison.withoutMemory;
  const on = comparison.withMemory;
  const diff = comparison.diff;

  return (
    <section
      className="ax-turn-compare"
      aria-label="Memory OFF vs Memory ON comparison"
    >
      <header className="ax-turn-compare-head">
        <div className="ax-turn-compare-title">
          <GitCompareArrows size={15} />
          <div>
            <h4>Memory OFF vs. Memory ON</h4>
            <p>
              Same question and workspace evidence — only the Hindsight arm
              recalls persistent decisions, outcomes, and constraints.
            </p>
          </div>
        </div>
        {running && (
          <span className="ax-compare-status">
            <LoaderCircle size={13} className="motion-safe:animate-spin" />
            Generating opposite mode…
          </span>
        )}
      </header>

      {failed && (
        <div className="ax-error ax-chat-error" role="alert">
          <span>
            {comparison.error ?? "Could not complete the memory comparison."}
          </span>
          {onRetry && (
            <Button type="button" size="xs" variant="outline" onClick={onRetry}>
              Retry comparison
            </Button>
          )}
        </div>
      )}

      {diff && comparison.status === "completed" && (
        <div className="ax-compare-highlights">
          <div className="ax-compare-highlight-col">
            <h5>
              <Sparkles size={12} /> Key differences in recommendations
            </h5>
            <ul>
              {diff.recommendationDifferences.slice(0, 3).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="ax-compare-highlight-col">
            <h5>
              <ShieldCheck size={12} /> Constraints &amp; pitfalls applied
            </h5>
            {diff.avoidedStrategies.length > 0 ||
            diff.respectedConstraints.length > 0 ? (
              <ul>
                {diff.avoidedStrategies.slice(0, 2).map((item, i) => (
                  <li key={`avoid-${i}`}>
                    <strong>Avoided past pitfall:</strong> {item}
                  </li>
                ))}
                {diff.respectedConstraints.slice(0, 2).map((item, i) => (
                  <li key={`con-${i}`}>
                    <strong>Constraint respected:</strong> {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ax-muted ax-small">
                No explicit rejections or constraints were triggered for this
                question.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="ax-compare-grid">
        <article className="ax-compare-col" data-arm="off">
          <header className="ax-compare-col-head">
            <span className="ax-compare-badge" data-arm="off">
              <CircleOff size={12} /> Without Memory
            </span>
            <small>Stateless · 0 memories</small>
          </header>
          <div className="ax-compare-col-body">
            {off ? (
              <AxiomMarkdown text={off.answer} />
            ) : (
              <p className="ax-muted ax-small">
                <LoaderCircle
                  size={12}
                  className="inline mr-1 motion-safe:animate-spin"
                />
                Running stateless baseline…
              </p>
            )}
          </div>
        </article>

        <article className="ax-compare-col" data-arm="on">
          <header className="ax-compare-col-head">
            <span className="ax-compare-badge" data-arm="on">
              <BrainCircuit size={12} /> With Hindsight Memory
            </span>
            <small>
              {on
                ? `${on.memoriesUsed} ${on.memoriesUsed === 1 ? "memory" : "memories"} applied`
                : "Recalling history…"}
            </small>
          </header>
          <div className="ax-compare-col-body">
            {on ? (
              <>
                <AxiomMarkdown text={on.answer} />
                {on.memories && on.memories.length > 0 && (
                  <details className="ax-compare-memories">
                    <summary>
                      <CheckCircle2 size={12} /> Relevant historical context
                      used ({on.memories.length})
                    </summary>
                    <ul>
                      {on.memories.map((m) => (
                        <li key={m.id}>
                          <div>
                            <strong>{humanize(m.category)}</strong>
                            {m.at && <time>{dateLabel(m.at)}</time>}
                          </div>
                          <p>{m.text}</p>
                          {onInspectSource && (
                            <button
                              type="button"
                              className="ax-mem-source-btn"
                              onClick={() => onInspectSource(m.sourceId)}
                            >
                              {m.sourceLabel ?? "Inspect source"}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <p className="ax-muted ax-small">
                <LoaderCircle
                  size={12}
                  className="inline mr-1 motion-safe:animate-spin"
                />
                Retrieving Hindsight memories and generating response…
              </p>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
