import { ArrowUpRight, BrainCircuit, FileText } from "lucide-react";
import type { InvestigationResult } from "@marrai/contracts";
import { Popover } from "radix-ui";
import { humanize, type Inspect } from "./model";
import { recordLabel } from "../record-details";

export function EvidenceRefs({
  ids,
  result,
  inspect,
  compact,
}: {
  ids: string[];
  result: InvestigationResult;
  inspect: Inspect;
  compact?: boolean;
}) {
  const refs = [...new Set(ids)].flatMap((id) => {
    const source = result.evidence.find((e) => e.id === id);
    const memory = result.memories.find((m) => m.sourceId === id);
    return [
      ...(source ? [{ id, label: recordLabel(source.title), memory: false }] : []),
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
  if (compact) {
    const first = refs[0];
    const icon = (
      <>
        <FileText size={12} />
        <span>{refs.length}</span>
      </>
    );
    return refs.length === 1 ? (
      <button
        type="button"
        className="ax-ref-count"
        title={first.label}
        aria-label={`Inspect source: ${first.label}`}
        onClick={() => inspect(first.id, first.memory ? "memory" : "evidence")}
      >
        {icon}
      </button>
    ) : (
      <Popover.Root>
        <Popover.Trigger
          className="ax-ref-count"
          title="Supporting evidence"
          aria-label={`${refs.length} supporting references`}
        >
          {icon}
        </Popover.Trigger>
        <Popover.Content className="ax-prompts" align="end" sideOffset={5}>
          <strong>Supporting evidence</strong>
          {refs.map((ref) => (
            <Popover.Close key={`${ref.id}-${ref.memory}`} asChild>
              <button
                onClick={() =>
                  inspect(ref.id, ref.memory ? "memory" : "evidence")
                }
              >
                {ref.label}
                <ArrowUpRight size={12} />
              </button>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Root>
    );
  }
  const buttons = (list: typeof refs) =>
    list.map(({ id, label, memory }) => (
      <button
        type="button"
        key={`${id}-${memory}`}
        title={label}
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
