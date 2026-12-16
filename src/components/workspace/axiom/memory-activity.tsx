import { useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleOff,
  Clock3,
  LoaderCircle,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type {
  MemoryActivityStep,
  MemoryAttribution,
} from "@marrai/contracts";
import { dateLabel, humanize } from "./model";

export function MemoryActivity({
  memoryEnabled,
  steps = [],
  memories = [],
  running = false,
  onInspectSource,
}: {
  memoryEnabled: boolean;
  steps?: MemoryActivityStep[];
  memories?: MemoryAttribution[];
  running?: boolean;
  onInspectSource?: (sourceId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const visibleSteps = steps.filter((s) => s.label);
  const count = memories.length;
  const unavailable = visibleSteps.some((s) => s.phase === "unavailable");
  const saving = visibleSteps.some((s) => s.phase === "saving_learning");

  if (!running && !visibleSteps.length && !count && memoryEnabled) {
    return null;
  }

  const summaryLabel = !memoryEnabled
    ? "Memory off · Stateless response"
    : running
      ? visibleSteps.at(-1)?.label ?? "Checking project memory…"
      : count > 0
        ? `${count} relevant ${count === 1 ? "memory" : "memories"} used`
        : saving
          ? "Prepared confirmed learning for Hindsight"
          : unavailable
            ? "Project memory unavailable for this turn"
            : "Project memory checked · 0 matches";

  const hasDetails = visibleSteps.length > 0 || count > 0;

  return (
    <div
      className="ax-mem-activity"
      data-mode={memoryEnabled ? "on" : "off"}
      data-active={running || count > 0}
    >
      <button
        type="button"
        className="ax-mem-activity-toggle"
        aria-expanded={expanded}
        disabled={!hasDetails}
        onClick={() => hasDetails && setExpanded((v) => !v)}
      >
        <span className="ax-mem-activity-icon" aria-hidden="true">
          {running ? (
            <LoaderCircle size={13} className="motion-safe:animate-spin" />
          ) : !memoryEnabled ? (
            <CircleOff size={13} />
          ) : unavailable ? (
            <ShieldAlert size={13} />
          ) : count > 0 ? (
            <BrainCircuit size={13} />
          ) : (
            <Sparkles size={13} />
          )}
        </span>
        <span className="ax-mem-activity-label">{summaryLabel}</span>
        {count > 0 && !running && (
          <span className="ax-mem-activity-meta">Hindsight</span>
        )}
        {hasDetails && (
          <span className="ax-mem-activity-chevron" aria-hidden="true">
            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </span>
        )}
      </button>

      {(expanded || (running && visibleSteps.length > 0)) && (
        <div className="ax-mem-activity-body">
          {visibleSteps.length > 0 && (
            <ol
              className="ax-mem-steps"
              aria-label="Memory execution steps"
            >
              {visibleSteps.map((step) => (
                <li
                  key={step.id}
                  className="ax-mem-step"
                  data-status={step.status}
                >
                  <span className="ax-mem-step-dot" aria-hidden="true">
                    {step.status === "running" ? (
                      <LoaderCircle
                        size={11}
                        className="motion-safe:animate-spin"
                      />
                    ) : step.status === "completed" ? (
                      <CheckCircle2 size={11} />
                    ) : step.status === "unavailable" ? (
                      <ShieldAlert size={11} />
                    ) : (
                      <Clock3 size={11} />
                    )}
                  </span>
                  <div className="ax-mem-step-copy">
                    <strong>{step.label}</strong>
                    {step.detail && <span>{step.detail}</span>}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {expanded && count > 0 && (
            <div className="ax-mem-cards" aria-label="Recalled business memories">
              {memories.map((m) => (
                <article key={m.id} className="ax-mem-item">
                  <header className="ax-mem-item-head">
                    <span className="ax-mem-cat">{humanize(m.category)}</span>
                    {m.at && (
                      <time dateTime={m.at} className="ax-mem-date">
                        {dateLabel(m.at)}
                      </time>
                    )}
                  </header>
                  <h4 className="ax-mem-item-title">{m.title}</h4>
                  <p className="ax-mem-item-text">{m.text}</p>
                  {m.decisionOrOutcome &&
                    m.decisionOrOutcome !== m.title &&
                    m.decisionOrOutcome !== m.text && (
                      <p className="ax-mem-outcome">
                        <strong>Outcome / decision:</strong>{" "}
                        {m.decisionOrOutcome}
                      </p>
                    )}
                  {m.influence && (
                    <p className="ax-mem-influence">
                      <Sparkles size={11} />
                      <span>{m.influence}</span>
                    </p>
                  )}
                  <footer className="ax-mem-item-foot">
                    {onInspectSource ? (
                      <button
                        type="button"
                        className="ax-mem-source-btn"
                        onClick={() => onInspectSource(m.sourceId)}
                      >
                        <span>{m.sourceLabel ?? "View source record"}</span>
                        <ArrowUpRight size={11} />
                      </button>
                    ) : (
                      <span className="ax-mem-source-static">
                        {m.sourceLabel ?? "Verified project record"}
                      </span>
                    )}
                  </footer>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
