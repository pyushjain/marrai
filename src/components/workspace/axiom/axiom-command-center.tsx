import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BrainCircuit,
  CircleAlert,
  Clock3,
  GitBranch,
  GitCompareArrows,
  History,
  LoaderCircle,
  LockKeyhole,
  PanelRight,
  Telescope,
} from "lucide-react";
import type {
  AxiomThread,
  AxiomTurn,
  Entry,
  InvestigationSuggestion,
  MemoryView,
  VisibilityAnalytics,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi, StreamApi } from "../client";
import { CommandComposer, Objectives } from "./command-composer";
import type { CardContext } from "./card-renderer";
import { InvestigationHistory } from "./investigation-history";
import { InvestigationInspector } from "./investigation-inspector";
import { InvestigationCanvas } from "./investigation-canvas";
import { AxiomMarkdown } from "./axiom-markdown";
import { EvidenceRefs } from "./evidence-refs";
import { WorkspaceBaseline } from "./workspace-baseline";
import { Drawer } from "./drawer";
import { useMedia } from "./hooks/use-media";
import {
  dateLabel,
  humanize,
  isActive,
  memoryLinks,
  resultOf,
  type Benchmark,
  type InspectorView,
  type Investigation,
} from "./model";
import "./axiom.css";

const selectionEvent = "marrai:axiom-selection";
function getSelection() {
  const params = new URLSearchParams(location.search);
  const thread = params.get("conversation");
  return thread ? `chat:${thread}` : params.get("investigation");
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
  url.searchParams.delete("conversation");
  url.searchParams.delete("investigation");
  if (id.startsWith("chat:")) url.searchParams.set("conversation", id.slice(5));
  else url.searchParams.set("investigation", id);
  window.history.replaceState(window.history.state, "", url);
  window.dispatchEvent(new Event(selectionEvent));
}

export function AxiomCommandCenter({
  investigations,
  suggestions,
  benchmarks,
  memory,
  analytics,
  domain,
  workspace,
  initialTask = "",
  request,
  stream,
  fetchRecord,
}: {
  investigations: Investigation[];
  suggestions: InvestigationSuggestion[];
  benchmarks: Benchmark[];
  memory?: MemoryView;
  analytics?: VisibilityAnalytics;
  domain: string;
  workspace?: string;
  initialTask?: string;
  request?: RequestApi;
  stream?: StreamApi;
  fetchRecord: (id: string) => Promise<Entry>;
}) {
  const selection = useSyncExternalStore(subscribe, getSelection, () => null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const chat = selection?.startsWith("chat:") ? selection.slice(5) : undefined;
  const selected =
    selection
      ? investigations.find((r) => r.id === (chat ?? selection))
      : stream
        ? undefined
        : investigations[0];
  const thread = chat ?? selected?.id ?? "main";
  return (
    <InvestigationDesk
      key={thread}
      {...{
        selected,
        investigations,
        suggestions,
        benchmarks,
        memory,
        analytics,
        domain,
        workspace,
        request,
        stream,
        thread,
        fetchRecord,
      }}
      drafts={drafts}
      setDrafts={setDrafts}
      initialTask={selection ? "" : initialTask}
      missing={!!selection && selection !== "new" && !chat && !selected}
    />
  );
}

function InvestigationDesk({
  selected,
  investigations,
  suggestions,
  benchmarks,
  memory,
  analytics,
  domain,
  workspace,
  initialTask,
  request,
  stream,
  fetchRecord,
  missing,
  thread,
  drafts,
  setDrafts,
}: Parameters<typeof AxiomCommandCenter>[0] & {
  selected?: Investigation;
  missing: boolean;
  thread: string;
  drafts: Record<string, string>;
  setDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  const draftKey = thread;
  const task = drafts[draftKey] ?? initialTask ?? "";
  const setTask = useCallback(
    (text: string) =>
      setDrafts((current) => ({ ...current, [draftKey]: text })),
    [draftKey, setDrafts],
  );
  const [history, setHistory] = useState(false);
  const [view, setView] = useState<InspectorView>();
  const [inspectorHidden, hideInspector] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<AxiomTurn[]>([]);
  const [threads, setThreads] = useState<AxiomThread[]>([]);
  const [progress, setProgress] = useState("");
  const [retrying, setRetrying] = useState("");
  const [inspected, setInspected] = useState<string>();
  const [loaded, setLoaded] = useState(!stream);
  const scroll = useRef<HTMLDivElement>(null);
  const followStream = useRef(true);
  const path = `/conversations/${thread}`;
  useEffect(() => {
    if (!request || !stream || preparing) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rows = await request!<AxiomTurn[]>(path);
        if (live) {
          setTurns(rows);
          setLoaded(true);
          if (
            rows.some(
              (turn) =>
                turn.status === "running" || turn.investigations.some(isActive),
            )
          )
            timer = setTimeout(refresh, 2500);
        }
      } catch (e) {
        if (live) {
          setError(
            e instanceof Error ? e.message : "Could not load the conversation.",
          );
          timer = setTimeout(refresh, 4000);
        }
      }
    }
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, preparing, request, stream]);
  const reloadChats = useCallback(async (query = "") => {
    if (!request || !stream) return;
    try {
      setThreads(
        await request<AxiomThread[]>(
          `/conversations${query ? `?query=${encodeURIComponent(query)}` : ""}`,
        ),
      );
    } catch {
      // The chat list is supplementary; the conversation itself still works.
    }
  }, [request, stream]);
  useEffect(() => {
    if (!request || !stream) return;
    let live = true;
    void request<AxiomThread[]>("/conversations")
      .then((rows) => {
        if (live) setThreads(rows);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [request, stream]);
  useEffect(() => {
    if (followStream.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [turns]);
  const lock = useRef(false),
    approvalLocks = useRef(new Set<string>());
  const inputRef = useRef<HTMLTextAreaElement>(null),
    restore = useRef<HTMLElement>(null);
  const libraryDock = useMedia("(min-width: 850px)"),
    inspectorDock = useMedia("(min-width: 1200px)");
  const result = resultOf(selected),
    active = !!selected && isActive(selected);
  const wide =
    view?.tab === "compare" || view?.tab === "focus" || view?.tab === "bank";
  const confirmedMemories =
    memory?.events.filter((e) => e.status === "completed").length ?? 0;
  const inspectorRow =
    (turns
      .flatMap((t) => t.investigations)
      .find((row) => row.id === inspected) as Investigation | undefined) ??
    selected;
  const docked = inspectorDock && !inspectorHidden && !!inspectorRow;
  const defaultView: InspectorView = {
    tab: resultOf(inspectorRow) ? "evidence" : "activity",
  };
  const submitted = selected?.body.task || selected?.title || "";
  const rememberFocus = useCallback(() => {
    restore.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }, []);
  const focusComposer = useCallback(
    () =>
      requestAnimationFrame(() =>
        inputRef.current?.focus({ preventScroll: true }),
      ),
    [],
  );
  const draft = useCallback(
    (q: string) => {
      setTask(q.slice(0, 1000));
      setError("");
      focusComposer();
    },
    [focusComposer, setTask],
  );
  const open = useCallback(
    (next: InspectorView) => {
      rememberFocus();
      setHistory(false);
      hideInspector(false);
      setView(next);
    },
    [rememberFocus],
  );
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
    select(`chat:${crypto.randomUUID()}`);
    requestAnimationFrame(() => document.getElementById("axiom-task")?.focus());
  }
  async function run(question = task) {
    const trimmed = question.trim();
    if (!stream || lock.current || !loaded || !trimmed || trimmed.length > 1000)
      return;
    lock.current = true;
    setPreparing(true);
    setError("");
    setProgress("");
    followStream.current = true;
    let id: string | undefined;
    let finished = false;
    try {
      await stream(
        path + "/messages",
        { question: trimmed, parentId: selected?.id },
        (event) => {
          if (event.type === "turn") {
            const turn = event.turn;
            id = turn.id;
            finished = turn.status !== "running";
            setProgress("");
            if (turn.status !== "running") setTask("");
            setTurns((rows) =>
              rows.some((row) => row.id === turn.id)
                ? rows.map((row) => (row.id === turn.id ? turn : row))
                : [...rows, turn],
            );
          } else if (event.type === "text") {
            const turnId = id;
            setTurns((rows) =>
              rows.map((row) =>
                row.id === turnId
                  ? { ...row, answer: row.answer + event.delta }
                  : row,
              ),
            );
          } else setProgress(event.label);
        },
      );
      if (!finished)
        throw Error(
          "Axiom's response was interrupted. The conversation will refresh.",
        );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Axiom could not send the message.",
      );
    } finally {
      lock.current = false;
      setPreparing(false);
      setProgress("");
      void reloadChats();
    }
  }
  async function retry(turn: AxiomTurn) {
    if (!stream || lock.current || retrying) return;
    lock.current = true;
    setRetrying(turn.id);
    setError("");
    setProgress("");
    let current = turn;
    try {
      await stream(path + `/turns/${turn.id}/retry`, {}, (event) => {
        if (event.type === "turn") {
          current = event.turn;
          setProgress("");
          setTurns((rows) =>
            rows.map((row) => (row.id === current.id ? current : row)),
          );
        } else if (event.type === "text") {
          setTurns((rows) =>
            rows.map((row) =>
              row.id === turn.id
                ? { ...row, answer: row.answer + event.delta }
                : row,
            ),
          );
        } else setProgress(event.label);
      });
      if (current.status === "running")
        throw Error("Axiom's retry was interrupted. Refresh the conversation.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not retry this response.");
    } finally {
      lock.current = false;
      setRetrying("");
      setProgress("");
      void reloadChats();
    }
  }
  async function renameChat(id: string, title: string) {
    if (!request) return;
    try {
      const updated = await request<AxiomThread>(
        `/conversations/${id}`,
        "PATCH",
        { title },
      );
      setThreads((rows) =>
        rows.map((row) => (row.id === id ? { ...row, ...updated } : row)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rename this chat.");
    }
  }
  async function saveChat(id: string, saved: boolean) {
    if (!request) return;
    try {
      const updated = await request<AxiomThread>(
        `/conversations/${id}`,
        "PATCH",
        { saved },
      );
      setThreads((rows) =>
        rows
          .map((row) => (row.id === id ? { ...row, ...updated } : row))
          .sort(
            (a, b) =>
              Number(Boolean(b.saved)) - Number(Boolean(a.saved)) ||
              String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")),
          ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this chat.");
    }
  }
  async function deleteChat(id: string) {
    if (!request) return;
    try {
      await request(`/conversations/${id}`, "DELETE");
      setThreads((rows) => rows.filter((row) => row.id !== id));
      if (id === thread) newRun();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete this chat.");
    }
  }
  const updateRow = useCallback((row: Entry) => {
    setTurns((rows) =>
      rows.map((turn) => ({
        ...turn,
        investigations: turn.investigations.map((entry) =>
          entry.id === row.id ? row : entry,
        ),
      })),
    );
    return row;
  }, []);
  const decide = useCallback(
    async (
      row: Investigation,
      id: string,
      decision: "approved" | "rejected",
      reason?: string,
    ) => {
      if (!request || approvalLocks.current.has(id))
        throw Error("This decision is already being saved or unavailable.");
      approvalLocks.current.add(id);
      try {
        return updateRow(
          await request<Entry>(
            `/investigations/${row.id}/approvals/${id}`,
            "POST",
            { decision, reason },
          ),
        );
      } finally {
        approvalLocks.current.delete(id);
      }
    },
    [request, updateRow],
  );
  function contextFor(
    row: Investigation,
    data: NonNullable<ReturnType<typeof resultOf>>,
  ): CardContext {
    return {
      result: data,
      domain,
      ownBrandId: analytics?.brands.find((b) => b.own)?.id,
      inspect: (id, tab = "evidence") => {
        setInspected(row.id);
        open({ tab, id });
      },
      focus: (id) => {
        setInspected(row.id);
        open({ tab: "focus", id });
      },
      decide:
        request &&
        ((id, decision, reason) => decide(row, id, decision, reason)),
      investigate:
        stream &&
        ((title) => {
          setView(undefined);
          draft(`Investigate this recommendation: ${title}`);
        }),
    };
  }
  const lastTurn = turns.at(-1);
  const turnSuggestions =
    lastTurn?.suggestedFollowUps?.length
      ? lastTurn.suggestedFollowUps
      : lastTurn?.investigations.flatMap(
          (entry) => resultOf(entry as Investigation)?.followUps ?? [],
        ) ?? [];
  const inspectorResult = resultOf(inspectorRow);
  const context =
    inspectorRow &&
    inspectorResult &&
    contextFor(inspectorRow, inspectorResult);
  const library = (
    <InvestigationHistory
      rows={investigations}
      selected={selected?.id}
      start={stream && newRun}
      conversations={stream ? threads : undefined}
      thread={thread}
      {...{ select, workspace, domain, preparing }}
      compare={() => open({ tab: "compare" })}
      openBank={memory ? () => open({ tab: "bank" }) : undefined}
      memoryCount={confirmedMemories}
      rename={stream ? renameChat : undefined}
      save={stream ? saveChat : undefined}
      remove={stream ? deleteChat : undefined}
      refresh={stream ? reloadChats : undefined}
    />
  );
  const inspectorProps = {
    context,
    row: inspectorRow,
    restore,
    fetchRecord,
    benchmarks,
    memory,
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
        <aside
          className="ax-library"
          aria-label={stream ? "Chat library" : "Investigation library"}
        >
          {library}
        </aside>
      )}
      <div className="ax-desk">
        <header className="ax-desk-heading">
          <div className="ax-location">
            {!libraryDock && (
              <button
                title={stream ? "Chats" : "Investigation history"}
                aria-label={stream ? "Chats" : "Investigation history"}
                onClick={() => {
                  rememberFocus();
                  setHistory(true);
                }}
              >
                <History size={16} />
              </button>
            )}
            <Telescope size={14} />
            <span>{selected ? "Investigation" : "Chat"}</span>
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
            <div className="ax-topbar-actions">
              {memory && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => open({ tab: "bank" })}
                >
                  <BrainCircuit size={13} /> Hindsight ({confirmedMemories})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => open({ tab: "compare" })}
              >
                <GitCompareArrows size={13} /> Compare OFF / ON
              </Button>
              {inspectorRow && (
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
          </div>
          <h2>
            {selected?.title ??
              (missing
                ? "Investigation unavailable"
                : threads.find((chat) => chat.id === thread)?.title ||
                  "Marketing chat")}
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
        <div
          className="ax-desk-scroll ax-chat"
          data-preview={!stream}
          ref={scroll}
          onScroll={(event) => {
            const el = event.currentTarget;
            followStream.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {result && selected ? (
            <InvestigationCanvas
              key={selected.id}
              row={selected}
              result={result}
              context={contextFor(selected, result)}
              patch={
                request &&
                ((payload) =>
                  request(`/investigations/${selected.id}`, "PATCH", payload))
              }
            />
          ) : (
            <>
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
                    {stream && selected.status === "failed" && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={preparing}
                          onClick={() => void run(submitted)}
                        >
                          Retry investigation
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDrafts((current) => ({
                              ...current,
                              [draftKey]: submitted,
                            }));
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
              ) : !turns.length && loaded && !preparing ? (
                <>
                  {analytics && (
                    <WorkspaceBaseline analytics={analytics} domain={domain} />
                  )}{" "}
                  {request && (
                    <Objectives suggestions={suggestions} choose={draft} />
                  )}
                </>
              ) : null}
            </>
          )}
          {turns.map((turn) => (
            <article key={turn.id} className="ax-chat-turn">
              <p className="ax-chat-question">{turn.question}</p>
              {turn.answer && (
                <div className="ax-chat-answer">
                  <AxiomMarkdown text={turn.answer} />
                </div>
              )}
              {turn.status === "running" && (
                <p role="status" className="ax-muted">
                  {progress || "Axiom is responding…"}
                </p>
              )}
              {turn.error && (
                <div role="alert" className="ax-error ax-chat-error">
                  <span>{turn.error}</span>
                  {stream && turn.status === "failed" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!retrying}
                      onClick={() => void retry(turn)}
                    >
                      {retrying === turn.id ? "Retrying…" : "Retry"}
                    </Button>
                  )}
                </div>
              )}
              {turn.investigations.map((entry) => {
                const row = entry as Investigation;
                const data = resultOf(row);
                return data ? (
                  <div key={row.id} className="ax-chat-analysis">
                    <button
                      className="ax-library-row"
                      onClick={() => {
                        setInspected(row.id);
                        open({ tab: "evidence" });
                      }}
                    >
                      <PanelRight size={14} /> {row.title}
                    </button>
                    {!!data.evidence.length && (
                      <div className="ax-inline-refs">
                        <EvidenceRefs
                          ids={data.evidence.slice(0, 6).map((e) => e.id)}
                          result={data}
                          inspect={(sourceId, tab) => {
                            setInspected(row.id);
                            open({ tab: tab ?? "evidence", id: sourceId });
                          }}
                        />
                      </div>
                    )}
                    {!!data.memories.length && (
                      <div className="ax-inline-memories">
                        <p className="ax-overline">
                          <BrainCircuit size={13} /> Recalled business
                          experience
                        </p>
                        {data.memories.slice(0, 4).map((memory) => {
                          const links = memoryLinks(data, memory.sourceId);
                          const original = data.evidence.find(
                            (item) => item.id === memory.sourceId,
                          );
                          return (
                            <details key={memory.id} className="ax-memory-card">
                              <summary>
                                <span>
                                  {humanize(memory.category)}{" "}
                                  {memory.at ? `· ${dateLabel(memory.at)}` : ""}
                                </span>
                                <small>
                                  {links.length
                                    ? `Influenced ${links.length} conclusion${links.length === 1 ? "" : "s"}`
                                    : "Context only"}
                                </small>
                              </summary>
                              <div>
                                <blockquote>{memory.text}</blockquote>
                                {memory.score != null && (
                                  <p className="ax-small ax-muted">
                                    Recall relevance: {memory.score}
                                  </p>
                                )}
                                <p className="ax-small">
                                  {links.length
                                    ? `Used in: ${links
                                        .map((link) => link.title)
                                        .join(", ")}`
                                    : "Retrieved as historical context; no conclusion in this reply directly cites it."}
                                </p>
                                {original && (
                                  <button
                                    type="button"
                                    className="ax-library-row"
                                    onClick={() => {
                                      setInspected(row.id);
                                      open({ tab: "memory", id: memory.sourceId });
                                    }}
                                  >
                                    {original.title}
                                  </button>
                                )}
                              </div>
                            </details>
                          );
                        })}
                      </div>
                    )}
                    <InvestigationCanvas
                      row={row}
                      result={data}
                      context={contextFor(row, data)}
                      patch={
                        request &&
                        (async (payload) =>
                          updateRow(
                            await request<Entry>(
                              `/investigations/${row.id}`,
                              "PATCH",
                              payload,
                            ),
                          ))
                      }
                    />
                  </div>
                ) : (
                  <div key={row.id} className="ax-job" role="status">
                    <div>
                      <h3>{row.title}</h3>
                      <p>
                        {row.status === "failed" && "error" in row.body
                          ? row.body.error
                          : `Analysis ${row.status}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </article>
          ))}
        </div>
        <footer className="ax-dock">
          {error && (
            <p className="ax-error" role="alert">
              {error}
            </p>
          )}
          {stream ? (
            <CommandComposer
              {...{ task, setTask, inputRef, preparing }}
              active={
                !loaded || turns.some((turn) => turn.status === "running")
              }
              run={() => void run()}
              followUp={!!result || turns.length > 0}
              suggestions={result?.followUps?.length ? result.followUps : turnSuggestions}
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
          title={stream ? "Chats" : "Investigation history"}
          description={stream ? "Your conversations with Axiom" : "Saved and recent investigations"}
          side="left"
          restore={restore}
        >
          {library}
        </Drawer>
      )}
    </div>
  );
}
