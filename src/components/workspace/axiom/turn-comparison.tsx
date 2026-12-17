import type { TurnComparison, MemoryUnit } from "@marrai/contracts";
import { AxiomMarkdown } from "./axiom-markdown";
import { MemoryCards } from "./memory-activity";

export function TurnComparisonView({
  comparison: c,
  onRetry,
  onInspectSource,
  units,
  partial,
}: {
  comparison: TurnComparison;
  onRetry: () => void;
  onInspectSource: (id: string) => void;
  units?: MemoryUnit[];
  partial?: string;
}) {
  const off = c.withoutMemory,
    on = c.withMemory,
    d = c.diff;
  if (c.status === "failed")
    return (
      <p role="alert">
        {c.error}{" "}
        <button className="hs-link" onClick={onRetry}>
          Retry
        </button>
      </p>
    );
  if (!off || !on)
    return (
      <div role="status" className="hs-banner">
        Comparing the same question with memory OFF and ON…
        {partial && <AxiomMarkdown text={partial} />}
      </div>
    );
  const memories = units ?? on.memories ?? [];
  const unavailable =
    !memories.length &&
    on.memoryActivity?.some((s) => s.phase === "unavailable");
  const pitfalls = d?.avoidedPitfalls ?? d?.avoidedStrategies;
  return (
    <section className="hs-comparison">
      <div className="hs-banner">
        <header className="hs-comparison-head">
          <strong>
            {unavailable
              ? "Recall unavailable"
              : d?.recommendationChanged
                ? "Recommendation changed"
                : "Memory impact"}
          </strong>
          <span className="hs-memory-delta">
            0 memories →{" "}
            {unavailable
              ? "Unavailable"
              : memories.length
                ? `+${memories.length} recalled`
                : "0 recalled"}
          </span>
        </header>
        {!!pitfalls?.length && (
          <div className="hs-comparison-callout" data-tone="caution">
            <strong>Avoided pitfalls</strong>
            <ul>
              {pitfalls.map((value, index) => (
                <li key={index}>{value}</li>
              ))}
            </ul>
          </div>
        )}
        {!!d?.respectedConstraints.length && (
          <div className="hs-comparison-callout" data-tone="positive">
            <strong>Respected constraints</strong>
            <ul>
              {d.respectedConstraints.map((value, index) => (
                <li key={index}>{value}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="hs-arms">
        {[off, on].map((a) => (
          <div
            className="hs-card"
            data-memory={a.memoryEnabled}
            key={String(a.memoryEnabled)}
          >
            <h4>
              {a.memoryEnabled
                ? "Memory ON · Hindsight Learning"
                : "Memory OFF · Stateless"}
            </h4>
            <div className="ax-prose">
              <AxiomMarkdown text={a.answer} />
            </div>
          </div>
        ))}
      </div>
      {!!d?.recommendationDifferences.length && (
        <details>
          <summary>What changed</summary>
          {d.recommendationDifferences.map((v, i) => (
            <p key={i}>{v}</p>
          ))}
        </details>
      )}
      {!!memories.length && (
        <details>
          <summary>{memories.length} recalled · Inspect memories</summary>
          <MemoryCards units={memories} inspect={onInspectSource} />
        </details>
      )}
    </section>
  );
}
