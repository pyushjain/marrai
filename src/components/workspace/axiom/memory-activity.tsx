import type {
  AxiomTurn,
  MemoryActivityStep,
  MemoryAttribution,
  MemoryUnit,
  SyncEvent,
} from "@marrai/contracts";
import { BrainCircuit, Check } from "lucide-react";
import { dateLabel, humanize } from "./model";

const networks = {
  experience: "Experience",
  world: "World fact",
  observation: "Observation",
};
export function memoryCounts(units: MemoryUnit[]) {
  const parts = Object.entries(networks).flatMap(([key, label]) => {
    const n = units.filter((m) => m.factType === key).length;
    return n ? [`${n} ${label.toLowerCase()}${n === 1 ? "" : "s"}`] : [];
  });
  const other = units.filter((m) => !m.factType).length;
  if (other) parts.push(other + " unclassified");
  return parts.join(" · ");
}

export function MemoryCards({
  units,
  inspect,
}: {
  units: (MemoryUnit | MemoryAttribution)[];
  inspect: (id: string) => void;
}) {
  return (
    <div className="hs-list">
      {units.map((m) => {
        const text = m.text
          .replace(
            /Source record:\s*[0-9a-f-]+\.?\s*(Data origin:\s*\w+\.?)?/gi,
            "",
          )
          .trim();
        const label = m.category !== "unknown" ? humanize(m.category) : "";
        return (
          <article key={m.id} className="hs-card">
            <header>
              <span className="hs-badge" data-type={m.factType}>
                {m.factType ? networks[m.factType] : "Memory"}
              </span>
              {label} {m.origin === "synthetic" && <span>Study scenario</span>}
              {m.at && <time>{dateLabel(m.at)}</time>}
            </header>
            {"title" in m && m.title !== text && <strong>{m.title}</strong>}
            <p>{text}</p>
            {"influence" in m && m.influence && <small>{m.influence}</small>}
            {m.sourceId && (
              <button className="hs-link" onClick={() => inspect(m.sourceId!)}>
                View source ↗
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}
export function MemoryActivity({
  memoryEnabled,
  steps,
  memories,
  running,
  onInspectSource,
  retention,
  events,
}: {
  memoryEnabled: boolean;
  steps: MemoryActivityStep[];
  memories: MemoryAttribution[];
  running: boolean;
  onInspectSource: (id: string) => void;
  retention?: AxiomTurn["memoryRetention"];
  events?: SyncEvent[];
}) {
  const job = events?.find((e) => e.source_id === retention?.sourceId);
  const retained =
    retention?.status === "retained" ||
    (job?.status === "completed" && job.result?.confirmedAt);
  const status = memories.length
    ? "recalled " + memoryCounts(memories)
    : steps.some((s) => s.phase === "unavailable")
      ? "unavailable"
      : steps.some((s) => s.phase === "completed" && s.count === 0)
        ? "checked · 0 matching memories"
        : running
          ? "checking…"
          : "· no recall recorded";
  if (!memoryEnabled && !retention?.sourceId) return null;
  return (
    <div className="hs-ribbon">
      {memoryEnabled && (
        <details>
          <summary>
            <BrainCircuit size={14} /> Hindsight {status}
          </summary>
          {memories.length > 0 ? (
            <MemoryCards units={memories} inspect={onInspectSource} />
          ) : (
            <p>
              {steps.at(-1)?.detail ??
                steps.at(-1)?.label ??
                "No recall activity for this turn."}
            </p>
          )}
        </details>
      )}
      {retained ? (
        <span>
          <Check size={12} /> Retained to Hindsight
        </span>
      ) : retention?.status === "queued" ? (
        <small>
          {job?.status === "failed"
            ? "Retention failed"
            : job?.status === "running"
              ? "Retaining…"
              : "Retention queued"}
        </small>
      ) : null}
    </div>
  );
}
