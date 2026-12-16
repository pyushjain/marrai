import { useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  Clock,
  FileText,
  History,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import type { Entry, InvestigationSuggestion } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi } from "../client";
import { AxiomToolbar } from "./axiom-toolbar";
import { CommandComposer, Objectives } from "./command-composer";
import type { CardContext } from "./card-renderer";
import {
  InvestigationHistory,
  type HistoryFilter,
} from "./investigation-history";
import { InvestigationInspector } from "./investigation-inspector";
import { InvestigationCanvas } from "./investigation-canvas";
import { MemorySignal } from "./memory-panel";
import {
  dateLabel,
  isActive,
  pendingOf,
  resultOf,
  type Benchmark,
  type InspectorView,
  type Investigation,
} from "./model";
import "./axiom.css";

const selectionEvent = "marrai:axiom-selection";
function getSelection() {
  return new URLSearchParams(location.search).get("investigation");
}
function subscribe(update: () => void) {
  window.addEventListener(selectionEvent, update);
  window.addEventListener("popstate", update);
  return () => {
    window.removeEventListener(selectionEvent, update);
    window.removeEventListener("popstate", update);
  };
}
function chooseSelection(id: string) {
  const url = new URL(location.href);
  url.searchParams.set("investigation", id);
  window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(selectionEvent));
}

export function AxiomCommandCenter({
  investigations,
  suggestions,
  benchmarks,
  domain,
  workspace,
  initialTask = "",
  request,
  fetchRecord,
}: {
  investigations: Investigation[];
  suggestions: InvestigationSuggestion[];
  benchmarks: Benchmark[];
  domain: string;
  workspace?: string;
  initialTask?: string;
  request?: RequestApi;
  fetchRecord: (id: string) => Promise<Entry>;
}) {
  const selection = useSyncExternalStore(subscribe, getSelection, () => null);
  const [history, setHistory] = useState<HistoryFilter>();
  const [view, setView] = useState<InspectorView>();
  const [task, setTask] = useState(initialTask);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const approvalLocks = useRef(new Set<string>());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const restore = useRef<HTMLElement>(null);
  const selected =
    selection === "new"
      ? undefined
      : selection
        ? investigations.find((r) => r.id === selection)
        : initialTask && request
          ? undefined
          : investigations[0];
  const result = resultOf(selected);
  const pending = pendingOf(result);
  const active = !!selected && isActive(selected);
  const submittedQuestion = selected?.body.task || selected?.title || "";
  const focusComposer = () =>
    requestAnimationFrame(() => inputRef.current?.focus());
  function open(next: InspectorView) {
    if (!view)
      restore.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    setView(next);
  }
  function showHistory(saved?: boolean) {
    restore.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setHistory(saved ? "Saved" : "All");
  }
  function newInvestigation() {
    chooseSelection("new");
    setView(undefined);
    setTask("");
    setError("");
    focusComposer();
  }
  async function run(
    question = task,
    parentId = result ? selected?.id : undefined,
  ) {
    const trimmed = question.trim();
    if (
      !request ||
      lock.current ||
      active ||
      trimmed.length < 3 ||
      trimmed.length > 1000
    )
      return;
    if (
      investigations.some(
        (r) =>
          isActive(r) &&
          (r.body.task || r.title).trim().toLowerCase() ===
            trimmed.toLowerCase(),
      )
    ) {
      setError(
        "An investigation with this question is already active. You can open it from History.",
      );
      return;
    }
    lock.current = true;
    setPreparing(true);
    setError("");
    try {
      const created = await request<Investigation>("/investigations", "POST", {
        task: trimmed,
        ...(parentId ? { parentId } : {}),
      });
      chooseSelection(created.id);
      setTask("");
      setHistory(undefined);
      setView(undefined);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The investigation could not be started.",
      );
    } finally {
      lock.current = false;
      setPreparing(false);
    }
  }
  async function decide(
    id: string,
    decision: "approved" | "rejected",
    reason?: string,
  ) {
    if (!request || !selected || approvalLocks.current.has(id))
      throw Error("This decision is already being saved or unavailable.");
    approvalLocks.current.add(id);
    try {
      return await request(
        `/investigations/${selected.id}/approvals/${id}`,
        "POST",
        { decision, reason },
      );
    } finally {
      approvalLocks.current.delete(id);
    }
  }
  const context: CardContext | undefined = result
    ? {
        result,
        domain,
        inspect: (id, lane = "evidence") => open({ tab: lane, id }),
        focus: (id) => open({ tab: "focus", id }),
        showApproval: (id) => open({ tab: "approvals", id }),
        decide: request ? decide : undefined,
      }
    : undefined;
  const composer = request && (
    <CommandComposer
      task={task}
      setTask={setTask}
      inputRef={inputRef}
      run={() => void run()}
      preparing={preparing}
      active={active}
      compact={!!selected}
      followUp={!!result}
    />
  );

  return (
    <div className="ax-surface ax-command" aria-label="Axiom command center">
      <AxiomToolbar
        domain={domain}
        workspace={workspace}
        selected={selected}
        preparing={preparing}
        start={request && newInvestigation}
        history={showHistory}
        evidence={
          selected &&
          (() =>
            view
              ? setView(undefined)
              : open({ tab: result ? "evidence" : "activity" }))
        }
        compare={() => open({ tab: "compare" })}
      />
      {!request && selected && (
        <p className="ax-preview-label">
          <strong>Command Center preview</strong> · Read-only example using
          simulated workspace data
        </p>
      )}
      {error && (
        <p role="alert" className="ax-error ax-command-error">
          <CircleAlert size={16} />
          {error}
        </p>
      )}
      {!selected ? (
        <section className="ax-landing" aria-label="Start an investigation">
          <div className="ax-landing-intro">
            <p className="ax-overline">
              {request ? "New investigation" : "Command Center preview"}
            </p>
            <h2>
              {request
                ? `What should we investigate for ${domain}?`
                : "Explore your AI search performance"}
            </h2>
            <p>
              {request
                ? "Ask a business question. Axiom brings together measured visibility, competitive evidence and relevant past decisions to help you decide what to do next."
                : "This workspace is read-only. In your own workspace, investigate brand visibility, inspect citations and turn findings into marketing experiments."}
            </p>
          </div>
          {composer}
          {request && (
            <Objectives
              suggestions={suggestions}
              choose={(prompt) => {
                setTask(prompt);
                focusComposer();
              }}
            />
          )}
          {investigations.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => showHistory()}>
              <History /> Reopen an investigation <ArrowUpRight />
            </Button>
          )}
        </section>
      ) : (
        <>
          <header className="ax-run-header">
            <div className="ax-run-title">
              <p className="ax-overline">Investigation</p>
              <h2>{selected.title}</h2>
              {result && result.task !== selected.title && (
                <p className="ax-run-question">{result.task}</p>
              )}
              <p className="ax-muted ax-small">
                {result ? "Run recorded" : "Submitted"}{" "}
                {dateLabel(
                  result?.events.find((e) => e.kind === "completed")?.at ??
                    selected.observed_at,
                )}
                {selected.origin === "synthetic" && " · Simulated workspace"}
              </p>
            </div>
            {result && (
              <div className="ax-run-signals">
                <MemorySignal
                  result={result}
                  preview={!request}
                  open={() => open({ tab: "memory" })}
                />
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => open({ tab: "evidence" })}
                  >
                    <FileText /> {result.evidence.length}{" "}
                    {result.evidence.length === 1 ? "source" : "sources"}
                  </Button>
                  {pending.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => open({ tab: "approvals" })}
                    >
                      <ShieldCheck /> {pending.length} awaiting approval
                    </Button>
                  )}
                  {request && (
                    <Button variant="ghost" size="sm" onClick={focusComposer}>
                      <ArrowRight /> Follow up
                    </Button>
                  )}
                </div>
              </div>
            )}
          </header>
          {result ? (
            <InvestigationCanvas
              key={selected.id}
              row={selected}
              result={result}
              context={context!}
              patch={
                request &&
                ((payload) =>
                  request(`/investigations/${selected.id}`, "PATCH", payload))
              }
            />
          ) : (
            <section className="ax-job" role="status">
              <div className="ax-mark">
                {active || preparing ? (
                  <LoaderCircle
                    size={20}
                    className="motion-safe:animate-spin"
                  />
                ) : selected.status === "failed" ? (
                  <CircleAlert size={20} />
                ) : (
                  <Clock size={20} />
                )}
              </div>
              <div>
                <h3>
                  {preparing
                    ? "Preparing investigation"
                    : selected.status === "queued"
                      ? "Investigation queued"
                      : selected.status === "running"
                        ? "Investigation running"
                        : selected.status === "failed"
                          ? "Investigation couldn’t finish"
                          : "Results unavailable"}
                </h3>
                <p>
                  {active
                    ? selected.status === "queued"
                      ? "Waiting for the workspace worker. You can leave this page and return through History."
                      : "Axiom is working on your question. Recorded analysis will appear when the run finishes."
                    : selected.status === "failed"
                      ? ("error" in selected.body && selected.body.error) ||
                        "No result was saved. Reopen the question or try it again."
                      : "Open History to choose another investigation."}
                </p>
                {selected.status === "failed" && request && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={preparing}
                      onClick={() =>
                        void run(
                          submittedQuestion,
                          "parentId" in selected.body
                            ? selected.body.parentId
                            : undefined,
                        )
                      }
                    >
                      Retry investigation <ArrowRight />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        chooseSelection("new");
                        setTask(submittedQuestion);
                        focusComposer();
                      }}
                    >
                      Edit question
                    </Button>
                  </div>
                )}
              </div>
            </section>
          )}
          {request && !active && result && (
            <section
              className="ax-followups"
              aria-label="Continue investigating"
            >
              {composer}
              {!!result.followUps.length && (
                <div>
                  <p className="ax-overline mb-2">Suggested follow-ups</p>
                  <div className="ax-followup-choices">
                    {result.followUps.map((q, i) => (
                      <button
                        key={`${q}-${i}`}
                        type="button"
                        onClick={() => {
                          setTask(q);
                          focusComposer();
                        }}
                      >
                        {q}
                        <ArrowUpRight size={13} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
      {preparing && !selected && (
        <p className="sr-only" role="status">
          Preparing investigation.
        </p>
      )}
      {selection && selection !== "new" && !selected && (
        <p className="ax-note">
          That investigation isn’t in this workspace’s loaded history.
        </p>
      )}
      {history && (
        <InvestigationHistory
          rows={investigations}
          selected={selected?.id}
          restore={restore}
          initialFilter={history}
          close={() => setHistory(undefined)}
          select={(id) => {
            chooseSelection(id);
            setHistory(undefined);
            setTask("");
            setError("");
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {view && (
        <InvestigationInspector
          view={view}
          setView={setView}
          close={() => setView(undefined)}
          restore={restore}
          context={context}
          row={selected}
          fetchRecord={fetchRecord}
          benchmarks={benchmarks}
          request={request}
          task={task || submittedQuestion}
        />
      )}
    </div>
  );
}
