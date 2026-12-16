import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowLeft,
  BrainCircuit,
  CheckSquare,
  Clock,
  FileText,
  PanelRightClose,
  Layers3,
  ChevronRight,
} from "lucide-react";
import type { Entry, MemoryView } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi } from "../client";
import { recordLabel } from "../record-details";
import { Drawer } from "./drawer";
import { CardRenderer, type CardContext } from "./card-renderer";
import { ApprovalCard } from "./cards/decisions";
import { MemoryPanel, MemorySignal } from "./memory-panel";
import { MemoryBankPanel } from "./memory-bank-panel";
import { MemoryComparison } from "./memory-comparison";
import { RecordPreview } from "./record-preview";
import {
  dateLabel,
  humanize,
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
  memory,
  request,
  task,
  docked = false,
}: {
  view: InspectorView;
  setView: (view: InspectorView) => void;
  close: () => void;
  restore: RefObject<HTMLElement | null>;
  context?: CardContext;
  row?: Investigation;
  fetchRecord: (id: string) => Promise<Entry>;
  benchmarks: Benchmark[];
  memory?: MemoryView;
  request?: RequestApi;
  task: string;
  docked?: boolean;
}) {
  const result = context?.result;
  const card = result?.cards.find((c) => c.id === view.id);
  const evidence = result?.evidence.find((s) => s.id === view.id);
  const title =
    view.tab === "focus"
      ? card?.kind === "summary"
        ? "Analyst summary"
        : (card?.title ?? "Module detail")
      : view.tab === "compare"
        ? "Compare memory off / on"
        : view.tab === "bank"
          ? "Hindsight memory bank"
          : "Investigation inspector";
  const openSource = (id: string, via?: InspectorView["via"]) =>
    setView({ tab: "evidence", id, via });
  const selectedApprovals =
    result?.approvals.filter((a) => !view.id || a.id === view.id) ?? [];
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
  }, [view.id, view.tab]);
  const body = (
    <>
      {view.via && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setView({ tab: view.via! })}
        >
          <ArrowLeft /> Back to{" "}
          {view.via === "compare" ? "comparison" : view.via === "bank" ? "memory bank" : view.via}
        </Button>
      )}
      {result && view.tab !== "focus" && view.tab !== "compare" && view.tab !== "bank" && (
        <nav className="ax-inspector-tabs" aria-label="Inspector views">
          {tabs.map(([id, label, Icon]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === view.tab}
              onClick={() => setView({ tab: id })}
            >
              <Icon size={13} /> {label}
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
      {view.tab === "bank" && (
        <MemoryBankPanel
          memory={memory}
          request={request}
          source={(id) => openSource(id, "bank")}
          compare={() => setView({ tab: "compare", via: "bank" })}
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
                    {humanize(evidence.kind)} · Recorded {dateLabel(evidence.at)}
                  </p>
                  <h3>{recordLabel(evidence.title)}</h3>
                  <p>{recordLabel(evidence.summary)}</p>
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
            <>
              <div className="ax-side-caption">
                <h3>Source records</h3>
                <span>{result.evidence.length}</span>
              </div>
              {result.evidence.map((s, index) => (
                <button
                  className="ax-source-list"
                  key={s.id}
                  type="button"
                  onClick={() => openSource(s.id, "evidence")}
                >
                  <i className="ax-source-index">
                    {String(index + 1).padStart(2, "0")}
                  </i>
                  <span>
                    <strong>{recordLabel(s.title)}</strong>
                    <small>
                      {humanize(s.kind)} ·{" "}
                      {dateLabel(s.at)}
                    </small>
                  </span>
                  <ChevronRight size={13} />
                </button>
              ))}
            </>
          ) : (
            <p className="ax-empty-inline">No project evidence was recorded.</p>
          )}
        </div>
      )}
      {view.tab === "evidence" && !view.id && result && row && (
        <>
          <div className="ax-inspector-chapter">
            <h3>Hindsight memory</h3>
            <MemorySignal
              result={result}
              preview={!request}
              open={() => setView({ tab: "memory" })}
            />
          </div>
          <div className="ax-inspector-chapter">
            <h3>Investigation details</h3>
            <dl className="ax-fields">
              <div>
                <dt>Recorded</dt>
                <dd>{dateLabel(row.observed_at)}</dd>
              </div>
              {request && <div>
                <dt>Provider</dt>
                <dd>{result.provider}</dd>
              </div>}
              {result.latencyMs > 0 && (
                <div>
                  <dt>Duration</dt>
                  <dd>{(result.latencyMs / 1000).toFixed(1)} s</dd>
                </div>
              )}
            </dl>
            {result.task !== row.title && (
              <details>
                <summary>Original question</summary>
                <p>{result.task}</p>
              </details>
            )}
            <button
              className="ax-side-link"
              onClick={() => setView({ tab: "activity" })}
            >
              <Clock size={13} /> Run activity <ChevronRight size={12} />
            </button>
            {result.approvals.some((a) => a.status === "pending") && (
              <button
                className="ax-side-link"
                onClick={() => setView({ tab: "approvals" })}
              >
                <CheckSquare size={13} />
                {
                  result.approvals.filter((a) => a.status === "pending").length
                }{" "}
                awaiting approval <ChevronRight size={12} />
              </button>
            )}
          </div>
        </>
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
    </>
  );
  return docked ? (
    <aside
      className="ax-inspector"
      aria-label="Investigation inspector"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <header>
        <Layers3 size={16} />
        <h2>Context</h2>
        <button
          type="button"
          aria-label="Close investigation inspector"
          title="Close inspector"
          onClick={close}
        >
          <PanelRightClose size={15} />
        </button>
      </header>
      <div ref={scroll} className="ax-inspector-scroll">
        {body}
      </div>
    </aside>
  ) : (
    <Drawer
      open
      close={close}
      title={title}
      description={
        view.tab === "compare"
          ? "Hindsight · Controlled comparison"
          : view.tab === "bank"
            ? "Hindsight · Retain, Recall & Reflect"
            : view.tab === "focus"
              ? "Investigation detail"
              : "Evidence and context"
      }
      wide={view.tab === "focus" || view.tab === "compare" || view.tab === "bank"}
      restore={restore}
    >
      {body}
    </Drawer>
  );
}
