import { ArrowUpRight, BrainCircuit, GitCompareArrows } from "lucide-react";
import type { InvestigationResult } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { recordLabel } from "../record-details";
import {
  dateLabel,
  humanize,
  memoryLinks,
  memoryState,
} from "./model";

const memoryLabels = {
  retrieved: "Past experience retrieved",
  no_matches: "No matching experiences",
  unavailable: "Recall unavailable",
  not_requested: "Recall not requested",
  disabled: "Memory disabled for this run",
  unconfirmed: "Recall outcome not recorded",
};
const descriptions = {
  retrieved:
    "These are project experiences Hindsight returned for this investigation. They provide historical context, separate from current measurements.",
  no_matches:
    "Hindsight searched this project’s experience and returned no matching items.",
  unavailable: "Hindsight could not complete recall during this investigation.",
  not_requested: "This investigation has no recorded Hindsight recall.",
  disabled:
    "Persistent Hindsight memory was turned off for this run, so only live workspace data and current conversation context were used.",
  unconfirmed:
    "This investigation recorded a recall step but does not say whether it completed. No retrieved experiences were saved.",
};

export function MemorySignal({
  result,
  open,
  preview,
}: {
  result: InvestigationResult;
  open: () => void;
  preview?: boolean;
}) {
  const cited = new Set(
    result.memories
      .filter((m) => memoryLinks(result, m.sourceId).length > 0)
      .map((m) => m.sourceId),
  ).size;
  return (
    <button className="ax-memory-signal" type="button" onClick={open}>
      <BrainCircuit size={16} />{" "}
      <strong>
        {result.memories.length ? "Retrieved experience" : "Recall status"}
      </strong>
      <span>
        {result.memories.length
          ? `${result.memories.length} ${preview ? "in history" : "retrieved"} · ${cited ? `${cited} source${cited === 1 ? "" : "s"} cited` : "No sources cited"}`
          : memoryLabels[memoryState(result)]}
      </span>
      <ArrowUpRight size={13} />
    </button>
  );
}

export function MemoryPanel({
  result,
  selectedId,
  focus,
  source,
  compare,
  preview,
}: {
  result: InvestigationResult;
  selectedId?: string;
  focus: (id: string) => void;
  source: (id: string) => void;
  compare: () => void;
  preview?: boolean;
}) {
  const state = memoryState(result);
  const memories = selectedId
    ? result.memories.filter((m) => m.sourceId === selectedId)
    : result.memories;
  return (
    <div className="ax-inspector-stack">
      <div className="ax-memory-intro">
        <BrainCircuit size={20} />
        <div>
          <h3>{preview ? "Past experience" : memoryLabels[state]}</h3>
          <p>
            {preview
              ? "Project history provides context for this recommendation."
              : descriptions[state]}
          </p>
        </div>
      </div>
      {memories.map((m) => {
        const refs = memoryLinks(result, m.sourceId);
        const original = result.evidence.find((e) => e.id === m.sourceId);
        return (
          <section className="ax-inspector-item" key={m.id}>
            <p className="ax-overline">
              {humanize(m.category)} ·{" "}
              {m.at ? dateLabel(m.at) : "Date not recorded"}
            </p>
            <blockquote>{recordLabel(m.text)}</blockquote>
            {m.score != null && (
              <p className="ax-small ax-muted">
                Recall relevance score: {m.score}
              </p>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => source(m.sourceId)}
            >
              {original ? `Source: ${original.title}` : "Open original source"}
              <ArrowUpRight />
            </Button>
            {refs.length ? (
              <div className="ax-memory-links">
                <p className="ax-overline">Cited in this investigation</p>
                {refs.map((ref, i) => (
                  <button
                    type="button"
                    key={`${ref.cardId}-${i}`}
                    onClick={() => focus(ref.cardId)}
                  >
                    <span>
                      {ref.kind} · {ref.title}
                    </span>
                    <ArrowUpRight size={13} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="ax-note">
                Retrieved as context. No rendered conclusion, finding or
                recommendation cites this source.
              </p>
            )}
          </section>
        );
      })}
      <Button variant="outline" size="sm" onClick={compare}>
        <GitCompareArrows /> Compare memory off / on
      </Button>
    </div>
  );
}
