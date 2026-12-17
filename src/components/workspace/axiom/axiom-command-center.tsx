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
  CircleOff,
  Copy,
  FileBarChart2,
  GitCompareArrows,
  History,
  LoaderCircle,
  LockKeyhole,
  PanelLeftOpen,
  PanelLeftClose,
  RefreshCw,
  Sparkles,
  SquarePen,
  Wrench,
  Telescope,
} from "lucide-react";
import type {
  AxiomArtifact,
  BankLive,
  AxiomThread,
  AxiomTurn,
  Entry,
  MemoryActivityStep,
  MemoryView,
  VisibilityAnalytics,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi, StreamApi } from "../client";
import { CommandComposer, Objectives } from "./command-composer";
import { MemoryStudio } from "./memory-bank-panel";
import { SaveMemory } from "./save-memory";
import { InvestigationHistory } from "./investigation-history";
import { SourceRecordDrawer } from "./source-record-drawer";
import { AxiomMarkdown } from "./axiom-markdown";

import { Drawer } from "./drawer";
import { MemoryActivity } from "./memory-activity";
import { GenerativeUiList } from "./generative-ui";
import { ArtifactKindBadge, ArtifactWorkspace } from "./artifact-workspace";
import { TurnComparisonView } from "./turn-comparison";
import { useMedia } from "./hooks/use-media";
import { pct, type Benchmark } from "./model";
import "./axiom.css";

function createChatId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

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
  window.history.replaceState({ ...window.history.state, axiomSelectedChat: id }, "", url);
  window.dispatchEvent(new Event(selectionEvent));
}

export function AxiomCommandCenter({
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
  const entry = useRef({ prompt: initialTask, handled: false });
  const canChat = Boolean(stream);

  useEffect(() => {
    if (!canChat) return;

    function startFresh(prompt = "") {
      const id = createChatId();
      if (prompt) setDrafts((current) => ({ ...current, [id]: prompt }));
      chooseSelection(`chat:${id}`);
    }

    const selected = getSelection();
    if (!entry.current.handled) {
      entry.current.handled = true;
      // Explicit chat links still work. A chat selected in this history entry
      // belongs to the previous visit to Axiom.
      if (
        !selected?.startsWith("chat:") ||
        window.history.state?.axiomSelectedChat === selected
      ) {
        startFresh(selected ? "" : entry.current.prompt);
      } else {
        chooseSelection(selected);
      }
    }

    let wasHidden = document.hidden;
    function handleVisibility() {
      if (document.hidden) {
        wasHidden = true;
      } else if (wasHidden) {
        wasHidden = false;
        startFresh();
      }
    }
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        wasHidden = false;
        startFresh();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [canChat]);

  const chat = selection?.startsWith("chat:") ? selection.slice(5) : undefined;
  const thread = chat ?? "main";
  return (
    <ConversationDesk
      key={thread}
      {...{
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
    />
  );
}

function ConversationDesk({
  benchmarks,
  memory,
  analytics,
  domain,
  workspace,
  initialTask,
  request,
  stream,
  fetchRecord,
  thread,
  drafts,
  setDrafts,
}: Parameters<typeof AxiomCommandCenter>[0] & {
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
  const [view, setView] = useState<"bank" | "compare">();
  const [collapsed, collapse] = useState(false);
  const [live, setLive] = useState<BankLive>();
  const [offline, setOffline] = useState(false);
  const [revision, refresh] = useState(0);
  const latestReceipt = memory?.events.find((e) => e.result?.confirmedAt)
    ?.result?.confirmedAt;
  useEffect(() => {
    if (!request) return;
    let active = true;
    const load = () =>
      request<BankLive>("/memory/bank-live")
        .then((data) => {
          if (active) {
            setLive(data);
            setOffline(false);
          }
        })
        .catch(() => {
          if (active) {
            setLive(undefined);
            setOffline(true);
          }
        });
    void load();
    const timer = view ? setInterval(load, 16000) : undefined;
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [request, revision, latestReceipt, view]);
  const total =
    live &&
    live.counts.experience !== null &&
    live.counts.observation !== null &&
    live.counts.world !== null
      ? live.counts.experience + live.counts.observation + live.counts.world
      : undefined;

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
  const [comparisonText, setComparisonText] = useState("");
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
    (next: "bank" | "compare") => {
      rememberFocus();
      setHistory(false);
      setView(next);
    },
    [rememberFocus],
  );

  function closeStudio() {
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
    select(`chat:${createChatId()}`);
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

          memoryEnabled,
          ...(ctxPayload
            ? {
                artifactContext: {
                  ...ctxPayload,
                  summary: ctxPayload.summary?.slice(0, 500),
                },
              }
            : {}),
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
    setComparisonText("");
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
        if (event.type === "text")
          setComparisonText((prev) => prev + event.delta);
        else if (event.type === "comparison") {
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
      setTurns((rows) =>
        rows.map((row) =>
          row.id === turn.id && row.comparison?.status === "running"
            ? {
                ...row,
                comparison: {
                  ...row.comparison,
                  status: "failed",
                  error: "Comparison interrupted. Please retry.",
                },
              }
            : row,
        ),
      );
      setComparingTurnId("");
      setProgress(null);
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

  const turnSuggestions = turns.at(-1)?.suggestedFollowUps ?? [];
  const currentChatTitle =
    threads.find((c) => c.id === thread)?.title || "New conversation";
  const library = (
    <InvestigationHistory
      start={stream && newRun}
      conversations={stream ? threads : undefined}
      thread={thread}
      {...{ select, workspace, domain, preparing }}
      refresh={stream ? reloadChats : undefined}
    />
  );

  function selectArtifact(id: string | null) {
    if (id && splitDesktop && window.matchMedia("(width < 1380px)").matches) collapse(true);
    setActiveArtifactId(id);
    setArtifactContext(chatArtifacts.find((a) => a.id === id));
  }
  const genUiContext = {
    domain,
    onOpenArtifact: selectArtifact,
    onInspectSource: (sourceId: string) => {
      setInspected(sourceId);
    },
    onAskFollowUp: (prompt: string) => draft(prompt),
    onDecideApproval: request ? decideById : undefined,
  };
  const artifactWorkspace = openArtifact && (
    <ArtifactWorkspace
      artifacts={chatArtifacts}
      activeId={openArtifact.id}
      onSelect={selectArtifact}
      onClose={() => selectArtifact(null)}
      onAskAboutArtifact={(art, q) => {
        if (!splitDesktop) selectArtifact(null);
        void run(q, { title: art.title, summary: art.summary });
      }}
      context={genUiContext}
    />
  );

  return (
    <div
      className="ax-surface ax-command ax-workspace-shell"
      data-library={libraryDock && !collapsed}
      data-artifact={Boolean(openArtifact && splitDesktop)}
      aria-label="Axiom AI marketing workspace"
    >
      {libraryDock && !collapsed && (
        <aside className="ax-library" aria-label="Chat history">
          {library}
        </aside>
      )}

      <div className="ax-desk">
        <header className="ax-desk-topbar">
          <div className="ax-topbar-left">
            {libraryDock && (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={collapsed ? "Show chats" : "Hide chats"}
                onClick={() => collapse(!collapsed)}
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            )}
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
            {stream && (!libraryDock || collapsed) && (
              <Button type="button" size="icon-xs" variant="ghost" aria-label="New chat" title="New chat" disabled={preparing} onClick={newRun}>
                <SquarePen size={16} />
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
                aria-label={`Artifacts (${chatArtifacts.length})`}
                onClick={() =>
                  selectArtifact(
                    openArtifact
                      ? null
                      : chatArtifacts[chatArtifacts.length - 1].id,
                  )
                }
              >
                <FileBarChart2 size={13} />
                <span className="ax-topbar-label">Artifacts</span>
                <span className="ax-topbar-count">{chatArtifacts.length}</span>
              </Button>
            )}
            {memory && request && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => open("bank")}
                  aria-label={`Hindsight · ${live?.connected ? "Active" : live || offline ? "Unavailable" : "Checking"}${total !== undefined ? ` · ${total} memories` : ""}`}
                >
                  <span className="hs-status" data-online={live?.connected}>
                    <span className="ax-topbar-label">Hindsight · {live?.connected ? "Active" : live || offline ? "Unavailable" : "Checking"}</span>
                    {total !== undefined && <span className="ax-topbar-count">{total}</span>}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => open("compare")}
                  aria-label="Compare OFF / ON"
                >
                  <GitCompareArrows size={14} />
                  <span className="ax-topbar-label">Compare OFF / ON</span>
                </Button>
              </>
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
            {!turns.length && loaded && !preparing ? (
              <div className="ax-empty-hero">
                <div className="ax-empty-badge">
                  <Sparkles size={14} />
                  <span>Axiom · Agent Command Center</span>
                </div>
                <h1>What should we improve for {workspace || domain}?</h1>
                <p className="ax-empty-lead">
                  Explore AI visibility, trace citations and plan your next move
                  with workspace evidence.
                </p>

                {analytics && (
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
                      <span>Hindsight Experiences</span>
                      <strong>{live?.counts.experience ?? "—"}</strong>
                    </div>
                  </div>
                )}

                {request && <Objectives domain={domain} choose={draft} />}
              </div>
            ) : !loaded ? (
              <div className="ax-loading-state" role="status">
                <LoaderCircle size={18} className="motion-safe:animate-spin" />
                <span>Loading conversation…</span>
              </div>
            ) : null}

            {turns.map((turn) => {
              const turnMemoryOn = turn.memoryEnabled !== false;
              const isTurnRunning =
                turn.status === "running" || busyTurnId === turn.id;
              const steps =
                liveMemorySteps[turn.id] ?? turn.memoryActivity ?? [];
              const memories = turn.memories ?? [];
              const hasUiBlocks = Boolean(turn.uiBlocks?.length);
              const oppositeLabel = "Compare OFF vs. ON";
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
                        retention={turn.memoryRetention}
                        events={memory?.events}
                        onInspectSource={(sourceId) => setInspected(sourceId)}
                      />

                      {isTurnRunning && progress && (
                        <div
                          role="status"
                          className="ax-progress-pill"
                          data-kind={progress.kind ?? "thinking"}
                        >
                          <span className="ax-progress-dot" aria-hidden="true" />
                          {progress.kind === "memory" ? <BrainCircuit size={13} /> :
                            progress.kind === "tool" ? <Wrench size={13} /> : <Sparkles size={13} />}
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
                              onClick={() => selectArtifact(art.id)}
                            >
                              <span
                                className="ax-artifact-launch-icon"
                                aria-hidden="true"
                              >
                                <FileBarChart2 size={15} />
                              </span>
                              <span className="ax-artifact-launch-copy">
                                <ArtifactKindBadge kind={art.kind} />
                                <strong>{art.title}</strong>
                                <small>
                                  {art.blocks.length} interactive{" "}
                                  {art.blocks.length === 1
                                    ? "module"
                                    : "modules"}
                                </small>
                              </span>
                              <span className="ax-artifact-launch-cta">Open workspace →</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {turn.comparison && (
                        <TurnComparisonView
                          comparison={turn.comparison}
                          partial={
                            comparingTurnId === turn.id
                              ? comparisonText
                              : undefined
                          }
                          onRetry={() => void compareTurn(turn)}
                          onInspectSource={(sourceId) => setInspected(sourceId)}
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
                            <SaveMemory
                              turn={turn}
                              request={request}
                              path={path}
                              update={(updated) => {
                                setTurns((rows) =>
                                  rows.map((r) =>
                                    r.id === updated.id ? updated : r,
                                  ),
                                );
                                refresh((n) => n + 1);
                              }}
                            />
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
                followUp={turns.length > 0}
                suggestions={turnSuggestions}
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

      {splitDesktop && artifactWorkspace}
      {openArtifact && !splitDesktop && (
        <Drawer
          open
          close={() => selectArtifact(null)}
          title={openArtifact.title}
          description={openArtifact.subtitle ?? "Interactive artifact"}
          side="right"
          wide
          restore={restore}
        >
          {artifactWorkspace}
        </Drawer>
      )}

      {view && memory && request && (
        <Drawer
          open
          wide
          title={`${workspace || domain} · Persistent Memory`}
          description="Hindsight Memory Studio"
          restore={restore}
          close={closeStudio}
        >
          <MemoryStudio
            live={live}
            offline={offline}
            request={request}
            memory={memory}
            benchmarks={benchmarks}
            inspect={setInspected}
            refresh={() => refresh((n) => n + 1)}
            compare={view === "compare"}
            task={task}
          />
        </Drawer>
      )}
      {inspected && (
        <SourceRecordDrawer
          source={inspected}
          close={() => setInspected(undefined)}
          fetchRecord={fetchRecord}
          restore={restore}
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
