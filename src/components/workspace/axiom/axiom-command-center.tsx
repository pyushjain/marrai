import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CircleAlert,
  Clock3,
  GitBranch,
  History,
  LoaderCircle,
  LockKeyhole,
  PanelRight,
  Telescope,
} from "lucide-react";
import type {
  Entry,
  InvestigationSuggestion,
  VisibilityAnalytics,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi } from "../client";
import { CommandComposer, Objectives } from "./command-composer";
import type { CardContext } from "./card-renderer";
import { InvestigationHistory } from "./investigation-history";
import { InvestigationInspector } from "./investigation-inspector";
import { InvestigationCanvas } from "./investigation-canvas";
import { WorkspaceBaseline } from "./workspace-baseline";
import { Drawer } from "./drawer";
import { useMedia } from "./hooks/use-media";
import {
  dateLabel,
  isActive,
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
  window.history.replaceState(window.history.state, "", url);
  window.dispatchEvent(new Event(selectionEvent));
}

export function AxiomCommandCenter({
  investigations,
  suggestions,
  benchmarks,
  analytics,
  domain,
  workspace,
  initialTask = "",
  request,
  fetchRecord,
}: {
  investigations: Investigation[];
  suggestions: InvestigationSuggestion[];
  benchmarks: Benchmark[];
  analytics?: VisibilityAnalytics;
  domain: string;
  workspace?: string;
  initialTask?: string;
  request?: RequestApi;
  fetchRecord: (id: string) => Promise<Entry>;
}) {
  const selection = useSyncExternalStore(subscribe, getSelection, () => null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const selected = selection
    ? investigations.find((r) => r.id === selection)
    : initialTask && request
      ? undefined
      : investigations[0];
  // Remount per turn: drafts, selected sources and scroll position belong to that investigation.
  return (
    <InvestigationDesk
      key={selection ?? selected?.id ?? "initial"}
      {...{
        selected,
        investigations,
        suggestions,
        benchmarks,
        analytics,
        domain,
        workspace,
        request,
        fetchRecord,
      }}
      drafts={drafts}
      setDrafts={setDrafts}
      initialTask={selection ? "" : initialTask}
      missing={!!selection && selection !== "new" && !selected}
    />
  );
}

function InvestigationDesk({
  selected,
  investigations,
  suggestions,
  benchmarks,
  analytics,
  domain,
  workspace,
  initialTask,
  request,
  fetchRecord,
  missing,
  drafts,
  setDrafts,
}: Parameters<typeof AxiomCommandCenter>[0] & {
  selected?: Investigation;
  missing: boolean;
  drafts: Record<string, string>;
  setDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  const draftKey = selected?.id ?? "new";
  const task = drafts[draftKey] ?? initialTask ?? "";
  const setTask = (text: string) =>
    setDrafts((current) => ({ ...current, [draftKey]: text }));
  const [history, setHistory] = useState(false);
  const [view, setView] = useState<InspectorView>();
  const [inspectorHidden, hideInspector] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false),
    approvalLocks = useRef(new Set<string>());
  const inputRef = useRef<HTMLTextAreaElement>(null),
    restore = useRef<HTMLElement>(null);
  const libraryDock = useMedia("(min-width: 850px)"),
    inspectorDock = useMedia("(min-width: 1200px)");
  const result = resultOf(selected),
    active = !!selected && isActive(selected);
  const wide = view?.tab === "compare" || view?.tab === "focus";
  const docked = inspectorDock && !inspectorHidden && !!selected;
  const defaultView: InspectorView = { tab: result ? "evidence" : "activity" };
  const submitted = selected?.body.task || selected?.title || "";
  const rememberFocus = () => {
    restore.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  };
  const focusComposer = () =>
    requestAnimationFrame(() =>
      inputRef.current?.focus({ preventScroll: true }),
    );
  function draft(q: string) {
    setTask(q.slice(0, 1000));
    setError("");
    focusComposer();
  }
  function open(next: InspectorView) {
    rememberFocus();
    setHistory(false);
    hideInspector(false);
    setView(next);
  }
  function close() {
    setView(undefined);
    hideInspector(!wide);
    requestAnimationFrame(() => {
      const target = restore.current?.isConnected
        ? restore.current
        : document.querySelector<HTMLButtonElement>(".ax-inspect-toggle");
      target?.focus({ preventScroll: true });
    });
  }
  function select(id: string) {
    setHistory(false);
    chooseSelection(id);
  }
  function newRun() {
    setDrafts((current) => ({ ...current, new: "" }));
    setError("");
    select("new");
    requestAnimationFrame(() => document.getElementById("axiom-task")?.focus());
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
      setError("This question is already running. Open it from Recent.");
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
      setTask("");
      select(created.id);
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
        ownBrandId: analytics?.brands.find((b) => b.own)?.id,
        inspect: (id, tab = "evidence") => open({ tab, id }),
        focus: (id) => open({ tab: "focus", id }),

        decide: request && decide,
        investigate:
          request &&
          ((title) => {
            setView(undefined);
            draft(`Investigate this recommendation: ${title}`);
          }),
      }
    : undefined;
  const library = (
    <InvestigationHistory
      rows={investigations}
      selected={selected?.id}
      start={request && newRun}
      {...{ select, workspace, domain, preparing }}
      compare={() => open({ tab: "compare" })}
    />
  );
  const inspectorProps = {
    context,
    row: selected,
    restore,
    fetchRecord,
    benchmarks,
    request,
    task: task || submitted,
    close,
    setView,
  };
  const parent = selected?.body.parentId
    ? investigations.find((row) => row.id === selected.body.parentId)
    : undefined;
  return (
    <div
      className="ax-surface ax-command"
      data-library={libraryDock}
      data-inspector={docked}
      aria-label="Axiom intelligence workspace"
    >
      {libraryDock && (
        <aside className="ax-library" aria-label="Investigation library">
          {library}
        </aside>
      )}
      <div className="ax-desk">
        <header className="ax-desk-heading">
          <div className="ax-location">
            {!libraryDock && (
              <button
                title="Investigation history"
                aria-label="Investigation history"
                onClick={() => {
                  rememberFocus();
                  setHistory(true);
                }}
              >
                <History size={16} />
              </button>
            )}
            <Telescope size={14} />
            <span>{selected ? "Investigation" : "Analyst workspace"}</span>
            {selected && (
              <>
                <b>/</b>
                <span>{dateLabel(selected.observed_at)}</span>
                <span
                  className="ax-status"
                  data-status={
                    selected.status === "completed" ? "Completed" : undefined
                  }
                >
                  <i />
                  {selected.status}
                </span>
              </>
            )}
            {selected && (
              <button
                className="ax-inspect-toggle"
                aria-label="Toggle investigation inspector"
                title="Investigation inspector"
                aria-expanded={docked || !!view}
                onClick={() => (docked || view ? close() : open(defaultView))}
              >
                <PanelRight size={16} />
              </button>
            )}
          </div>
          <h2>
            {selected?.title ??
              (missing
                ? "Investigation unavailable"
                : "Start an investigation")}
          </h2>
          {selected ? (
            parent && (
              <div className="ax-run-meta">
                <button onClick={() => select(parent.id)} title={parent.title}>
                  <GitBranch size={12} /> Parent investigation
                </button>
              </div>
            )
          ) : (
            <p>
              {missing
                ? "This investigation isn’t in the loaded workspace history."
                : `Explore the evidence behind ${domain}’s search performance.`}
            </p>
          )}
        </header>
        {result && selected ? (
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
          <div className="ax-desk-scroll">
            {selected ? (
              <section className="ax-job" role="status">
                <div className="ax-mark">
                  {active ? (
                    <LoaderCircle
                      className="motion-safe:animate-spin"
                      size={18}
                    />
                  ) : selected.status === "failed" ? (
                    <CircleAlert size={18} />
                  ) : (
                    <Clock3 size={18} />
                  )}
                </div>
                <div>
                  <h3>
                    {selected.status === "failed"
                      ? "Investigation couldn’t finish"
                      : active
                        ? `Investigation ${selected.status}`
                        : "Results unavailable"}
                  </h3>
                  <p>
                    {active
                      ? selected.status === "queued"
                        ? "Waiting for the workspace worker."
                        : "Gathering evidence. Results appear here when the run finishes."
                      : ("error" in selected.body && selected.body.error) ||
                        "No result was recorded."}
                  </p>
                  {request && selected.status === "failed" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={preparing}
                        onClick={() =>
                          void run(submitted, selected.body.parentId)
                        }
                      >
                        Retry investigation
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDrafts((current) => ({
                            ...current,
                            new: submitted,
                          }));
                          select("new");
                          requestAnimationFrame(() =>
                            document.getElementById("axiom-task")?.focus(),
                          );
                        }}
                      >
                        Edit question
                      </Button>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <>
                {analytics && (
                  <WorkspaceBaseline analytics={analytics} domain={domain} />
                )}{" "}
                {request && (
                  <Objectives suggestions={suggestions} choose={draft} />
                )}
              </>
            )}
          </div>
        )}
        <footer className="ax-dock">
          {error && (
            <p className="ax-error" role="alert">
              {error}
            </p>
          )}
          {request ? (
            <CommandComposer
              {...{ task, setTask, inputRef, preparing, active }}
              run={() => void run()}
              followUp={!!result}
              suggestions={result?.followUps ?? []}
              choose={draft}
            />
          ) : (
            <div className="ax-preview-footer">
              <LockKeyhole size={14} />
              <span>Read-only investigation</span>
              <Link href="/onboarding">
                Open your workspace <ArrowUpRight size={13} />
              </Link>
            </div>
          )}
        </footer>
      </div>
      {docked && (
        <InvestigationInspector
          {...inspectorProps}
          docked
          view={wide ? defaultView : (view ?? defaultView)}
        />
      )}
      {view && (wide || !docked) && (
        <InvestigationInspector {...inspectorProps} view={view} />
      )}
      {history && !libraryDock && (
        <Drawer
          open
          close={() => setHistory(false)}
          title="Investigation history"
          description="Conversations and saved investigations"
          side="left"
          restore={restore}
        >
          {library}
        </Drawer>
      )}
    </div>
  );
}
