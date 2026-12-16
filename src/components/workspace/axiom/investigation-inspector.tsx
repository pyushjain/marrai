import { useState, type RefObject } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BrainCircuit,
  CheckSquare,
  Clock,
  FileText,
} from "lucide-react";
import type { Entry } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi } from "../client";
import { Drawer } from "./drawer";
import { CardRenderer, type CardContext } from "./card-renderer";
import { ApprovalCard } from "./cards/decisions";
import { MemoryPanel } from "./memory-panel";
import { MemoryComparison } from "./memory-comparison";
import { RecordPreview } from "./record-preview";
import {
  dateLabel,
  humanize,
  originLabel,
  type Benchmark,
  type InspectorView,
  type Investigation,
} from "./model";

const tabs = [
  ["evidence", "Evidence", FileText],
  ["memory", "Memory", BrainCircuit],
  ["activity", "Activity", Clock],
  ["approvals", "Approvals", CheckSquare],
] as const;
const formatTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
});

function Feedback({
  submit,
}: {
  submit: (input: unknown) => Promise<unknown>;
}) {
  const [state, setState] = useState("");
  return (
    <details>
      <summary>Give feedback</summary>
      <form
        className="ax-inspector-item"
        onSubmit={async (e) => {
          e.preventDefault();
          if (state === "Saving…") return;
          const form = e.currentTarget;
          setState("Saving…");
          try {
            await submit(Object.fromEntries(new FormData(form)));
            form.reset();
            setState("Feedback saved.");
          } catch (error) {
            setState(
              error instanceof Error
                ? error.message
                : "Feedback could not be saved.",
            );
          }
        }}
      >
        <label>
          How useful was this investigation?
          <select className="ax-input" name="decision" defaultValue="approved">
            <option value="approved">Useful</option>
            <option value="rejected">Not useful</option>
          </select>
        </label>
        <label>
          What worked or was missing?
          <textarea
            className="ax-input"
            name="reason"
            maxLength={600}
            required
            rows={3}
          />
        </label>
        <Button type="submit" size="sm" disabled={state === "Saving…"}>
          Save feedback
        </Button>
        <p role="status">{state}</p>
      </form>
    </details>
  );
}

export function InvestigationInspector({
  view,
  setView,
  close,
  restore,
  context,
  row,
  fetchRecord,
  benchmarks,
  request,
  task,
}: {
  view: InspectorView;
  setView: (view: InspectorView) => void;
  close: () => void;
  restore: RefObject<HTMLElement | null>;
  context?: CardContext;
  row?: Investigation;
  fetchRecord: (id: string) => Promise<Entry>;
  benchmarks: Benchmark[];
  request?: RequestApi;
  task: string;
}) {
  const result = context?.result;
  const card = result?.cards.find((c) => c.id === view.id);
  const evidence = result?.evidence.find((s) => s.id === view.id);
  const title =
    view.tab === "focus"
      ? card?.kind === "summary"
        ? "Executive conclusion"
        : (card?.title ?? "Module detail")
      : view.tab === "compare"
        ? "Compare memory off / on"
        : "Investigation inspector";
  const openSource = (id: string, via?: InspectorView["via"]) =>
    setView({ tab: "evidence", id, via });
  const selectedApprovals =
    result?.approvals.filter((a) => !view.id || a.id === view.id) ?? [];
  return (
    <Drawer
      open
      close={close}
      title={title}
      description={
        view.tab === "compare"
          ? "Hindsight · Controlled comparison"
          : view.tab === "focus"
            ? "Focused investigation module"
            : "Sources, past experience and decisions"
      }
      wide={view.tab === "focus" || view.tab === "compare"}
      restore={restore}
    >
      {view.via && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setView({ tab: view.via! })}
        >
          <ArrowLeft /> Back to{" "}
          {view.via === "compare" ? "comparison" : view.via}
        </Button>
      )}
      {result && view.tab !== "focus" && view.tab !== "compare" && (
        <nav className="ax-inspector-tabs" aria-label="Inspector views">
          {tabs.map(([id, label, Icon]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === view.tab}
              onClick={() => setView({ tab: id })}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </nav>
      )}
      {view.tab === "compare" && (
        <MemoryComparison
          rows={benchmarks}
          initialTask={task}
          run={
            request &&
            ((task) => request<Benchmark>("/benchmark", "POST", { task }))
          }
          source={(id) => openSource(id, "compare")}
        />
      )}
      {view.tab === "focus" && card && context && (
        <CardRenderer card={card} context={{ ...context, focused: true }} />
      )}
      {view.tab === "memory" && result && (
        <MemoryPanel
          result={result}
          preview={!request}
          selectedId={view.id}
          focus={(id) => setView({ tab: "focus", id, via: "memory" })}
          source={(id) => openSource(id, "memory")}
          compare={() => setView({ tab: "compare", via: "memory" })}
        />
      )}
      {view.tab === "evidence" && (
        <div className="ax-inspector-stack">
          {view.id ? (
            <>
              {evidence && (
                <section className="ax-inspector-item">
                  <p className="ax-overline">
                    {humanize(evidence.kind)} · {originLabel(evidence.origin)} ·
                    Recorded {dateLabel(evidence.at)}
                  </p>
                  <h3>{evidence.title}</h3>
                  <p>{evidence.summary}</p>
                </section>
              )}
              <RecordPreview
                key={view.id}
                id={view.id}
                fetchRecord={fetchRecord}
                follow={(id) => openSource(id, view.via)}
              />
            </>
          ) : result?.evidence.length ? (
            result.evidence.map((s) => (
              <button
                className="ax-source-list"
                key={s.id}
                type="button"
                onClick={() => openSource(s.id, "evidence")}
              >
                <span>
                  <strong>{s.title}</strong>
                  <small>
                    {humanize(s.kind)} · {originLabel(s.origin)} ·{" "}
                    {dateLabel(s.at)}
                  </small>
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))
          ) : (
            <p className="ax-empty-inline">No project evidence was recorded.</p>
          )}
        </div>
      )}
      {view.tab === "activity" && (
        <div className="ax-inspector-stack">
          {result?.events.length ? (
            <>
              <p className="ax-overline">Recorded activity · UTC</p>
              <ol className="ax-timeline">
                {result.events.map((e, i) => (
                  <li key={`${e.at}-${i}`}>
                    <time dateTime={e.at}>
                      {formatTime.format(new Date(e.at))}
                    </time>
                    <div>
                      <strong>{e.label}</strong>
                      {e.detail && <p>{e.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="ax-empty-inline">
              No detailed activity is available
              {row?.status === "running" || row?.status === "queued"
                ? " while this investigation is in progress"
                : " for this investigation"}
              .
            </p>
          )}
          {result && request && row && (
            <Feedback
              key={row.id}
              submit={(payload) =>
                request(`/investigations/${row.id}/feedback`, "POST", payload)
              }
            />
          )}
        </div>
      )}
      {view.tab === "approvals" && context && (
        <div className="ax-inspector-stack">
          {selectedApprovals.length ? (
            selectedApprovals.map((a) => (
              <section className="ax-inspector-item" key={a.id}>
                <h3>{a.title}</h3>
                <ApprovalCard
                  approval={a}
                  decide={context.decide}
                  inspect={(id) => openSource(id, "approvals")}
                />
              </section>
            ))
          ) : (
            <p className="ax-empty-inline">No approvals were requested.</p>
          )}
        </div>
      )}
    </Drawer>
  );
}
