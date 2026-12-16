import { ArrowUpRight, BrainCircuit, FileText } from "lucide-react";
import type { InvestigationResult } from "@marrai/contracts";
import { humanize, type Inspect } from "./model";

export function EvidenceRefs({
  ids,
  result,
  inspect,
}: {
  ids: string[];
  result: InvestigationResult;
  inspect: Inspect;
}) {
  const refs = [...new Set(ids)].flatMap((id) => {
    const source = result.evidence.find((e) => e.id === id);
    const memory = result.memories.find((m) => m.sourceId === id);
    return [
      ...(source ? [{ id, label: source.title, memory: false }] : []),
      ...(memory
        ? [
            {
              id,
              label: `Hindsight · ${humanize(memory.category)}`,
              memory: true,
            },
          ]
        : []),
    ];
  });
  if (!refs.length) return null;
  const buttons = (list: typeof refs) =>
    list.map(({ id, label, memory }) => (
      <button
        type="button"
        key={`${id}-${memory}`}
        aria-haspopup="dialog"
        onClick={() => inspect(id, memory ? "memory" : "evidence")}
      >
        {memory ? <BrainCircuit size={13} /> : <FileText size={13} />}
        <span>{label}</span>
        <ArrowUpRight size={11} />
      </button>
    ));
  return (
    <div className="ax-refs" aria-label="Supporting evidence">
      {buttons(refs.slice(0, 3))}
      {refs.length > 3 && (
        <details className="ax-more-refs">
          <summary>{refs.length - 3} more sources</summary>
          <div className="ax-refs">{buttons(refs.slice(3))}</div>
        </details>
      )}
    </div>
  );
}
