import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BrainCircuit,
  Check,
  CircleAlert,
  CircleOff,
  Clock3,
  Copy,
  FileBarChart2,
  GitBranch,
  GitCompareArrows,
  History,
  LoaderCircle,
  LockKeyhole,
  PanelRight,
  RefreshCw,
  Sparkles,
  Telescope,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type {
  AxiomArtifact,
  AxiomThread,
  AxiomTurn,
  Entry,
  InvestigationSuggestion,
  MemoryActivityStep,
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
import { Drawer } from "./drawer";
import { MemoryActivity } from "./memory-activity";
import { GenerativeUiList } from "./generative-ui";
import { ArtifactWorkspace } from "./artifact-workspace";
import { TurnComparisonView } from "./turn-comparison";
import { useMedia } from "./hooks/use-media";
import {
  dateLabel,
  isActive,
  pct,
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
  const selected = selection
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

  const memoryStorageKey = `marrai:axiom-memory:${domain}`;
  const [memoryEnabled, setMemoryEnabledState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(memoryStorageKey) !== "off";
    } catch {
      return true;
    }
  });
  const setMemoryEnabled = useCallback(
    (next: boolean) => {
      setMemoryEnabledState(next);
      try {
        window.localStorage.setItem(memoryStorageKey, next ? "on" : "off");
      } catch {
        // Session-only preference.
      }
    },
    [memoryStorageKey],
  );

  const [history, setHistory] = useState(false);
  const [view, setView] = useState<InspectorView>();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<AxiomTurn[]>([]);
  const [threads, setThreads] = useState<AxiomThread[]>([]);
  const [progress, setProgress] = useState<{
    label: string;
    kind?: "tool" | "memory" | "rate_limit" | "thinking";
  } | null>(null);
  const [liveMemorySteps, setLiveMemorySteps] = useState<
    Record<string, MemoryActivityStep[]>
  >({});
  const [busyTurnId, setBusyTurnId] = useState("");
  const [comparingTurnId, setComparingTurnId] = useState("");
  const [copiedTurnId, setCopiedTurnId] = useState("");
  const [inspected, setInspected] = useState<string>();
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
  const [artifactContext, setArtifactContext] = useState<
    AxiomArtifact | undefined
  >();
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
                turn.status === "running" ||
                turn.investigations.some(isActive) ||
                turn.comparison?.status === "running",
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

  const reloadChats = useCallback(
    async (query = "") => {
      if (!request || !stream) return;
      try {
        setThreads(
          await request<AxiomThread[]>(
            `/conversations${query ? `?query=${encodeURIComponent(query)}` : ""}`,
          ),
        );
      } catch {
        // Supplementary sidebar list.
      }
    },
    [request, stream],
  );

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
  }, [turns, progress]);

  const lock = useRef(false);
  const approvalLocks = useRef(new Set<string>());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const restore = useRef<HTMLElement>(null);
  const libraryDock = useMedia("(min-width: 900px)");
  const splitDesktop = useMedia("(min-width: 1120px)");

  const chatArtifacts = useMemo(
    () => turns.flatMap((t) => t.artifacts ?? []),
    [turns],
  );
  const openArtifact = activeArtifactId
    ? chatArtifacts.find((a) => a.id === activeArtifactId)
    : undefined;

  const result = resultOf(selected);
  const active = !!selected && isActive(selected);
  const confirmedMemories =
    memory?.events.filter((e) => e.status === "completed").length ?? 0;

  const inspectorRow =
    (turns
      .flatMap((t) => t.investigations)
      .find((row) => row.id === inspected) as Investigation | undefined) ??
    selected;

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
      setView(next);
    },
    [rememberFocus],
  );

  function closeInspector() {
    setView(undefined);
    requestAnimationFrame(() => {
      const target = restore.current?.isConnected ? restore.current : null;
      target?.focus({ preventScroll: true });
    });
  }

  function select(id: string) {
    setHistory(false);
    setActiveArtifactId(null);
    chooseSelection(id);
  }

  function newRun() {
    setDrafts((current) => ({ ...current, new: "" }));
    setError("");
    setActiveArtifactId(null);
    setArtifactContext(undefined);
    select(`chat:${crypto.randomUUID()}`);
    requestAnimationFrame(() => document.getElementById("axiom-task")?.focus());
  }

  async function run(
    questionText = task,
    overrideContext?: { title: string; summary?: string },
  ) {
    const trimmed = questionText.trim();
    if (!stream || lock.current || !loaded || !trimmed || trimmed.length > 1000)
      return;
    lock.current = true;
    setPreparing(true);
    setError("");
    setProgress({
      label: memoryEnabled
        ? "Retrieving relevant business memories"
        : "Analyzing workspace data",
      kind: memoryEnabled ? "memory" : "thinking",
    });
    followStream.current = true;
    let id: string | undefined;
    let finished = false;
    const ctxPayload =
      overrideContext ??
      (artifactContext
        ? {
            title: artifactContext.title,
            summary: artifactContext.summary,
          }
        : undefined);
    try {
      await stream(
        path + "/messages",
        {
          question: trimmed,
          parentId: selected?.id,
          memoryEnabled,
          ...(ctxPayload ? { artifactContext: ctxPayload } : {}),
        },
        (event) => {
          if (event.type === "turn") {
            const turn = event.turn;
            id = turn.id;
            finished = turn.status !== "running";
            if (finished) {
              setProgress(null);
              setTask("");
              setArtifactContext(undefined);
              setLiveMemorySteps((curr) => {
                const next = { ...curr };
                delete next[turn.id];
                return next;
              });
            }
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
          } else if (event.type === "memory_activity") {
            const turnId = id ?? "pending";
            setLiveMemorySteps((curr) => ({
              ...curr,
              [turnId]: [...(curr[turnId] ?? []), event.step],
            }));
          } else if (event.type === "progress") {
            setProgress({ label: event.label, kind: event.kind });
          }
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
      setProgress(null);
      void reloadChats();
    }
  }

  async function retryOrRegenerate(
    turn: AxiomTurn,
    endpoint: "retry" | "regenerate",
    overrideMemory?: boolean,
  ) {
    if (!stream || lock.current || busyTurnId) return;
    lock.current = true;
    setBusyTurnId(turn.id);
    setError("");
    const useMemory = overrideMemory ?? turn.memoryEnabled ?? memoryEnabled;
    setProgress({
      label: useMemory
        ? "Retrieving relevant business memories"
        : "Generating stateless response",
      kind: useMemory ? "memory" : "thinking",
    });
    let current = turn;
    try {
      await stream(
        path + `/turns/${turn.id}/${endpoint}`,
        { memoryEnabled: useMemory },
        (event) => {
          if (event.type === "turn") {
            current = event.turn;
            if (current.status !== "running") {
              setProgress(null);
              setLiveMemorySteps((curr) => {
                const next = { ...curr };
                delete next[turn.id];
                return next;
              });
            }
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
          } else if (event.type === "memory_activity") {
            setLiveMemorySteps((curr) => ({
              ...curr,
              [turn.id]: [...(curr[turn.id] ?? []), event.step],
            }));
          } else if (event.type === "progress") {
            setProgress({ label: event.label, kind: event.kind });
          }
        },
      );
      if (current.status === "running")
        throw Error("Axiom's response was interrupted. Refresh the chat.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not regenerate this response.",
      );
    } finally {
      lock.current = false;
      setBusyTurnId("");
      setProgress(null);
      void reloadChats();
    }
  }

  async function compareTurn(turn: AxiomTurn) {
    if (!stream || lock.current || comparingTurnId) return;
    lock.current = true;
    setComparingTurnId(turn.id);
    setError("");
    const oppositeOn = turn.memoryEnabled === false;
    setProgress({
      label: oppositeOn
        ? "Comparing with Hindsight memory ON"
        : "Comparing against stateless Memory OFF baseline",
      kind: oppositeOn ? "memory" : "thinking",
    });
    try {
      await stream(path + `/turns/${turn.id}/compare`, {}, (event) => {
        if (event.type === "comparison") {
          setTurns((rows) =>
            rows.map((row) =>
              row.id === event.turnId
                ? { ...row, comparison: event.comparison }
                : row,
            ),
          );
        } else if (event.type === "turn") {
          setTurns((rows) =>
            rows.map((row) => (row.id === event.turn.id ? event.turn : row)),
          );
        } else if (event.type === "progress") {
          setProgress({ label: event.label, kind: event.kind });
        }
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not generate comparison.",
      );
    } finally {
      lock.current = false;
      setComparingTurnId("");
      setProgress(null);
    }
  }

  async function submitFeedback(turn: AxiomTurn, vote: "up" | "down") {
    if (!request) return;
    const next = turn.feedback === vote ? null : vote;
    setTurns((rows) =>
      rows.map((row) =>
        row.id === turn.id
          ? { ...row, feedback: next ?? undefined }
          : row,
      ),
    );
    try {
      const updated = await request<AxiomTurn>(
        path + `/turns/${turn.id}/feedback`,
        "PATCH",
        { feedback: next },
      );
      setTurns((rows) =>
        rows.map((row) => (row.id === updated.id ? updated : row)),
      );
    } catch {
      // Revert silently if persistence failed.
    }
  }

  async function copyAnswer(turn: AxiomTurn) {
    try {
      await navigator.clipboard.writeText(turn.answer);
      setCopiedTurnId(turn.id);
      setTimeout(() => setCopiedTurnId(""), 1800);
    } catch {
      setError("Could not copy response to clipboard.");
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
              String(b.updatedAt ?? "").localeCompare(
                String(a.updatedAt ?? ""),
              ),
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
        uiBlocks: turn.uiBlocks?.map((block) => {
          if (block.type !== "approval_request") return block;
          const approvals = Array.isArray(row.body.approvals)
            ? (row.body.approvals as {
                id: string;
                status: "pending" | "approved" | "rejected";
                decidedAt?: string;
                resultId?: string;
              }[])
            : [];
          const match = approvals.find((a) => a.id === block.approvalId);
          return match
            ? {
                ...block,
                status: match.status,
                decidedAt: match.decidedAt,
                resultId: match.resultId,
              }
            : block;
        }),
      })),
    );
    return row;
  }, []);

  const decideById = useCallback(
    async (
      investigationId: string,
      approvalId: string,
      decision: "approved" | "rejected",
      reason?: string,
    ) => {
      if (!request || approvalLocks.current.has(approvalId))
        throw Error("This decision is already being saved or unavailable.");
      approvalLocks.current.add(approvalId);
      try {
        return updateRow(
          await request<Entry>(
            `/investigations/${investigationId}/approvals/${approvalId}`,
            "POST",
            { decision, reason },
          ),
        );
      } finally {
        approvalLocks.current.delete(approvalId);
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
        ((id, decision, reason) => decideById(row.id, id, decision, reason)),
      investigate:
        stream &&
        ((title) => {
          setView(undefined);
          draft(`Investigate this recommendation: ${title}`);
        }),
    };
  }

  const lastTurn = turns.at(-1);
  const turnSuggestions = lastTurn?.suggestedFollowUps?.length
    ? lastTurn.suggestedFollowUps
    : (lastTurn?.investigations.flatMap(
        (entry) => resultOf(entry as Investigation)?.followUps ?? [],
      ) ?? []);

  const inspectorResult = resultOf(inspectorRow);
  const inspectorContext =
    inspectorRow &&
    inspectorResult &&
    contextFor(inspectorRow, inspectorResult);

  const currentChatTitle =
    selected?.title ??
    (missing
      ? "Conversation unavailable"
      : threads.find((c) => c.id === thread)?.title || "New conversation");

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

  const genUiContext = {
    domain,
    onOpenArtifact: (artifactId: string) => setActiveArtifactId(artifactId),
    onInspectSource: (sourceId: string) => {
      open({ tab: "evidence", id: sourceId });
    },
    onAskFollowUp: (prompt: string) => draft(prompt),
    onDecideApproval: request ? decideById : undefined,
  };

  return (
    <div
      className="ax-surface ax-command ax-workspace-shell"
      data-library={libraryDock}
      data-artifact={Boolean(openArtifact && splitDesktop)}
      aria-label="Axiom AI marketing workspace"
    >
      {libraryDock && (
        <aside className="ax-library" aria-label="Chat history">
          {library}
        </aside>
      )}

      <div className="ax-desk">
        <header className="ax-desk-topbar">
          <div className="ax-topbar-left">
            {!libraryDock && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                title="Chats"
                aria-label="Open chat history"
                onClick={() => {
                  rememberFocus();
                  setHistory(true);
                }}
              >
                <History size={16} />
              </Button>
            )}
            <span className="ax-topbar-brand" aria-hidden="true">
              <Telescope size={14} />
            </span>
            <h2 className="ax-topbar-title" title={currentChatTitle}>
              {currentChatTitle}
            </h2>
          </div>

          <div className="ax-topbar-actions">
            {chatArtifacts.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant={openArtifact ? "secondary" : "outline"}
                onClick={() =>
                  setActiveArtifactId(
                    openArtifact
                      ? null
                      : chatArtifacts[chatArtifacts.length - 1].id,
                  )
                }
              >
                <FileBarChart2 size={13} />
                Artifacts ({chatArtifacts.length})
              </Button>
            )}
            {memory && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => open({ tab: "bank" })}
              >
                <BrainCircuit size={13} /> Memory ({confirmedMemories})
              </Button>
            )}
            {inspectorRow && (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                className="ax-inspect-toggle"
                aria-label="Open evidence inspector"
                title="Evidence & details"
                onClick={() => open({ tab: "evidence" })}
              >
                <PanelRight size={15} />
              </Button>
            )}
          </div>
        </header>

        <div
          className="ax-desk-scroll ax-chat-stream"
          data-preview={!stream}
          ref={scroll}
          onScroll={(event) => {
            const el = event.currentTarget;
            followStream.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 90;
          }}
        >
          <div className="ax-chat-column">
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
            ) : selected ? (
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
                      ? "Analysis could not finish"
                      : active
                        ? `Analysis ${selected.status}`
                        : "Results unavailable"}
                  </h3>
                  <p>
                    {active
                      ? "Gathering workspace evidence. Results appear here automatically."
                      : ("error" in selected.body && selected.body.error) ||
                        "No result was recorded."}
                  </p>
                  {stream && selected.status === "failed" && (
                    <Button
                      size="sm"
                      disabled={preparing}
                      onClick={() => void run(submitted)}
                    >
                      Retry
                    </Button>
                  )}
                </div>
              </section>
            ) : !turns.length && loaded && !preparing ? (
              <div className="ax-empty-hero">
                <div className="ax-empty-badge">
                  <Sparkles size={14} />
                  <span>Axiom · AI Search &amp; Marketing Intelligence</span>
                </div>
                <h1>What should we improve for {workspace || domain}?</h1>
                <p className="ax-empty-lead">
                  Ask about AI visibility, competitor citations, technical
                  audits, or next-quarter priorities. Toggle Hindsight memory in
                  the composer to see how persistent business experience
                  transforms recommendations.
                </p>

                {analytics && analytics.summary.completed > 0 && (
                  <div
                    className="ax-baseline-strip"
                    aria-label="Current workspace snapshot"
                  >
                    <div>
                      <span>AI Visibility</span>
                      <strong>{pct(analytics.summary.visibility.value)}</strong>
                    </div>
                    <div>
                      <span>Citation Rate</span>
                      <strong>
                        {pct(analytics.summary.citationRate.value)}
                      </strong>
                    </div>
                    <div>
                      <span>Analyzed Answers</span>
                      <strong>
                        {analytics.summary.completed.toLocaleString("en-US")}
                      </strong>
                    </div>
                    <div>
                      <span>Hindsight Memories</span>
                      <strong>{confirmedMemories}</strong>
                    </div>
                  </div>
                )}

                {request && (
                  <Objectives suggestions={suggestions} choose={draft} />
                )}
              </div>
            ) : !loaded ? (
              <div className="ax-loading-state" role="status">
                <LoaderCircle size={18} className="motion-safe:animate-spin" />
                <span>Loading conversation…</span>
              </div>
            ) : null}

            {selected?.body.parentId && (
              <div className="ax-run-meta mb-3">
                <button
                  type="button"
                  onClick={() => select(selected.body.parentId!)}
                >
                  <GitBranch size={12} /> Parent analysis
                </button>
              </div>
            )}

            {turns.map((turn) => {
              const turnMemoryOn = turn.memoryEnabled !== false;
              const isTurnRunning =
                turn.status === "running" || busyTurnId === turn.id;
              const steps =
                liveMemorySteps[turn.id] ?? turn.memoryActivity ?? [];
              const memories = turn.memories ?? [];
              const hasUiBlocks = Boolean(turn.uiBlocks?.length);
              const oppositeLabel = turnMemoryOn
                ? "Compare without memory"
                : "Compare with memory";

              return (
                <article key={turn.id} className="ax-turn">
                  <div className="ax-user-row">
                    <div className="ax-user-bubble">{turn.question}</div>
                  </div>

                  <div className="ax-assistant-row">
                    <div className="ax-assistant-head">
                      <span className="ax-assistant-avatar" aria-hidden="true">
                        <Telescope size={13} />
                      </span>
                      <strong className="ax-assistant-name">Axiom</strong>
                      <span
                        className="ax-mode-pill"
                        data-memory={turnMemoryOn ? "on" : "off"}
                      >
                        {turnMemoryOn ? (
                          <BrainCircuit size={11} />
                        ) : (
                          <CircleOff size={11} />
                        )}
                        {turnMemoryOn ? "Memory ON" : "Memory OFF"}
                      </span>
                    </div>

                    <div className="ax-assistant-body">
                      <MemoryActivity
                        memoryEnabled={turnMemoryOn}
                        steps={steps}
                        memories={memories}
                        running={isTurnRunning}
                        onInspectSource={(sourceId) =>
                          open({ tab: "evidence", id: sourceId })
                        }
                      />

                      {isTurnRunning && progress && (
                        <div
                          role="status"
                          className="ax-progress-pill"
                          data-kind={progress.kind ?? "thinking"}
                        >
                          <LoaderCircle
                            size={13}
                            className="motion-safe:animate-spin"
                          />
                          <span>{progress.label}</span>
                        </div>
                      )}

                      {turn.answer && (
                        <div className="ax-prose">
                          <AxiomMarkdown text={turn.answer} />
                        </div>
                      )}

                      {isTurnRunning && !turn.answer && !progress && (
                        <p role="status" className="ax-muted ax-small">
                          Axiom is analyzing your workspace…
                        </p>
                      )}

                      {turn.error && (
                        <div role="alert" className="ax-error ax-chat-error">
                          <span>{turn.error}</span>
                          {stream && turn.status === "failed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!!busyTurnId}
                              onClick={() =>
                                void retryOrRegenerate(turn, "retry")
                              }
                            >
                              {busyTurnId === turn.id ? "Retrying…" : "Retry"}
                            </Button>
                          )}
                        </div>
                      )}

                      {hasUiBlocks && (
                        <GenerativeUiList
                          blocks={turn.uiBlocks!}
                          context={{ ...genUiContext, turnId: turn.id }}
                        />
                      )}

                      {turn.artifacts && turn.artifacts.length > 0 && (
                        <div className="ax-artifact-cards">
                          {turn.artifacts.map((art) => (
                            <button
                              key={art.id}
                              type="button"
                              className="ax-artifact-launch"
                              data-active={activeArtifactId === art.id}
                              onClick={() => setActiveArtifactId(art.id)}
                            >
                              <span
                                className="ax-artifact-launch-icon"
                                aria-hidden="true"
                              >
                                <FileBarChart2 size={15} />
                              </span>
                              <span className="ax-artifact-launch-copy">
                                <strong>{art.title}</strong>
                                <small>
                                  {art.blocks.length} interactive{" "}
                                  {art.blocks.length === 1
                                    ? "module"
                                    : "modules"}{" "}
                                  · Open in side workspace
                                </small>
                              </span>
                              <ArrowUpRight size={14} className="ax-muted" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Render any background deep investigation results inline without sidebar clutter */}
                      {turn.investigations.map((entry) => {
                        const row = entry as Investigation;
                        const data = resultOf(row);
                        if (hasUiBlocks && data) {
                          return (
                            <div
                              key={row.id}
                              className="ax-turn-evidence-bar"
                            >
                              {!!data.evidence.length && (
                                <EvidenceRefs
                                  ids={data.evidence
                                    .slice(0, 5)
                                    .map((e) => e.id)}
                                  result={data}
                                  inspect={(sourceId, tab) => {
                                    setInspected(row.id);
                                    open({
                                      tab: tab ?? "evidence",
                                      id: sourceId,
                                    });
                                  }}
                                />
                              )}
                            </div>
                          );
                        }
                        if (data) {
                          return (
                            <div key={row.id} className="ax-chat-analysis">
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
                          );
                        }
                        return (
                          <div key={row.id} className="ax-job" role="status">
                            <LoaderCircle
                              size={16}
                              className="motion-safe:animate-spin"
                            />
                            <div>
                              <h3>{row.title}</h3>
                              <p>
                                {row.status === "failed" &&
                                "error" in row.body
                                  ? row.body.error
                                  : `Deep analysis ${row.status}…`}
                              </p>
                            </div>
                          </div>
                        );
                      })}

                      {turn.comparison && (
                        <TurnComparisonView
                          comparison={turn.comparison}
                          onRetry={() => void compareTurn(turn)}
                          onInspectSource={(sourceId) =>
                            open({ tab: "evidence", id: sourceId })
                          }
                        />
                      )}

                      {turn.status === "completed" && (
                        <div
                          className="ax-turn-actions"
                          aria-label="Response actions"
                        >
                          <button
                            type="button"
                            className="ax-turn-action"
                            title="Copy response"
                            onClick={() => void copyAnswer(turn)}
                          >
                            {copiedTurnId === turn.id ? (
                              <Check size={13} />
                            ) : (
                              <Copy size={13} />
                            )}
                            <span>
                              {copiedTurnId === turn.id ? "Copied" : "Copy"}
                            </span>
                          </button>

                          {stream && (
                            <>
                              <button
                                type="button"
                                className="ax-turn-action"
                                disabled={!!busyTurnId || preparing}
                                title="Regenerate response"
                                onClick={() =>
                                  void retryOrRegenerate(turn, "regenerate")
                                }
                              >
                                <RefreshCw size={13} />
                                <span>Regenerate</span>
                              </button>

                              <button
                                type="button"
                                className="ax-turn-action ax-turn-action-accent"
                                disabled={
                                  !!comparingTurnId || !!busyTurnId || preparing
                                }
                                title="Run the same question with the opposite memory setting"
                                onClick={() => void compareTurn(turn)}
                              >
                                {comparingTurnId === turn.id ? (
                                  <LoaderCircle
                                    size={13}
                                    className="motion-safe:animate-spin"
                                  />
                                ) : (
                                  <GitCompareArrows size={13} />
                                )}
                                <span>
                                  {comparingTurnId === turn.id
                                    ? "Comparing…"
                                    : turn.comparison?.status === "completed"
                                      ? "Re-run comparison"
                                      : oppositeLabel}
                                </span>
                              </button>
                            </>
                          )}

                          {request && (
                            <div className="ax-turn-feedback">
                              <button
                                type="button"
                                className="ax-turn-action"
                                aria-label="Helpful response"
                                aria-pressed={turn.feedback === "up"}
                                onClick={() => void submitFeedback(turn, "up")}
                              >
                                <ThumbsUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="ax-turn-action"
                                aria-label="Unhelpful response"
                                aria-pressed={turn.feedback === "down"}
                                onClick={() =>
                                  void submitFeedback(turn, "down")
                                }
                              >
                                <ThumbsDown size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <footer className="ax-dock">
          <div className="ax-dock-inner">
            {error && (
              <p className="ax-error mb-2" role="alert">
                {error}
              </p>
            )}
            {stream ? (
              <CommandComposer
                {...{
                  task,
                  setTask,
                  inputRef,
                  preparing,
                  memoryEnabled,
                  setMemoryEnabled,
                }}
                active={
                  !loaded ||
                  turns.some((turn) => turn.status === "running") ||
                  Boolean(busyTurnId)
                }
                run={() => void run()}
                followUp={!!result || turns.length > 0}
                suggestions={
                  result?.followUps?.length ? result.followUps : turnSuggestions
                }
                choose={draft}
                activeArtifact={artifactContext}
                onClearArtifactContext={() => setArtifactContext(undefined)}
              />
            ) : (
              <div className="ax-preview-footer">
                <LockKeyhole size={14} />
                <span>Read-only preview</span>
                <Link href="/onboarding">
                  Open your workspace <ArrowUpRight size={13} />
                </Link>
              </div>
            )}
          </div>
        </footer>
      </div>

      {openArtifact && splitDesktop && (
        <ArtifactWorkspace
          artifacts={chatArtifacts}
          activeId={openArtifact.id}
          onSelect={(id) => setActiveArtifactId(id)}
          onClose={() => setActiveArtifactId(null)}
          onAskAboutArtifact={(art, q) => {
            setArtifactContext(art);
            void run(q, { title: art.title, summary: art.summary });
          }}
          context={genUiContext}
        />
      )}

      {openArtifact && !splitDesktop && (
        <Drawer
          open
          close={() => setActiveArtifactId(null)}
          title={openArtifact.title}
          description={openArtifact.subtitle ?? "Interactive artifact"}
          side="right"
          wide
          restore={restore}
        >
          <GenerativeUiList
            blocks={openArtifact.blocks}
            context={{ ...genUiContext, compact: true }}
          />
        </Drawer>
      )}

      {view && (
        <InvestigationInspector
          context={inspectorContext}
          row={inspectorRow}
          restore={restore}
          fetchRecord={fetchRecord}
          benchmarks={benchmarks}
          memory={memory}
          request={request}
          task={task || submitted}
          close={closeInspector}
          setView={setView}
          view={view}
        />
      )}

      {history && !libraryDock && (
        <Drawer
          open
          close={() => setHistory(false)}
          title="Chats"
          description="Your conversations with Axiom"
          side="left"
          restore={restore}
        >
          {library}
        </Drawer>
      )}
    </div>
  );
}
