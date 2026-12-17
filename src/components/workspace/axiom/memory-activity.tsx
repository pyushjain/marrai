import type {
  AxiomTurn,
  MemoryActivityStep,
  MemoryAttribution,
  MemoryUnit,
  SyncEvent,
} from "@marrai/contracts";
import { BrainCircuit, Check, ChevronDown } from "lucide-react";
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
  return parts.join(", ");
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
            {"influence" in m && m.influence && (
              <small>
                <strong>Influence</strong> · {m.influence}
              </small>
            )}
            {m.sourceId && (
              <button className="hs-link" onClick={() => inspect(m.sourceId!)}>
                Inspect source ↗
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
  const job = retention?.sourceId
    ? events?.find((event) => event.source_id === retention.sourceId)
    : undefined;
  const retained =
    retention?.status === "retained" ||
    (job?.status === "completed" && Boolean(job.result?.confirmedAt));
  const unavailable = steps.some((step) => step.phase === "unavailable");
  const status = memories.length
    ? "Recalled " + memoryCounts(memories)
    : unavailable
      ? "Recall unavailable"
      : steps.some((step) => step.phase === "completed" && step.count === 0)
        ? "0 matching memories"
        : running
          ? "Checking memory…"
          : "No recall recorded";
  if (!memoryEnabled && !retention?.sourceId) return null;

  const receipt = retained ? (
    <span className="hs-receipt">
      Retained to Hindsight <Check size={12} />
    </span>
  ) : retention?.status === "queued" ? (
    <small>
      {job?.status === "failed"
        ? "Retention failed"
        : job?.status === "running"
          ? "Retaining…"
          : "Retention queued"}
    </small>
  ) : null;
  return (
    <div className="hs-ribbon">
      {memoryEnabled ? (
        <details>
          <summary>
            <BrainCircuit size={15} />
            <span className="hs-trace-copy">
              <strong>Hindsight Recall Trace</strong>
              <span className="hs-status" data-online={memories.length > 0}>
                {status}
              </span>
            </span>
            {receipt}
            <ChevronDown className="hs-trace-chevron" size={14} />
          </summary>
          <div className="hs-trace-body">
            {memories.length > 0 ? (
              <MemoryCards units={memories} inspect={onInspectSource} />
            ) : (
              <p>{status}</p>
            )}
          </div>
        </details>
      ) : (
        receipt
      )}
    </div>
  );
}
