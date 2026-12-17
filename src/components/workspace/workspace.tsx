"use client";

import { useAuth, UserButton } from "@clerk/nextjs";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ChevronRight,
  LoaderCircle,
  PanelLeftOpen,
  RefreshCw,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import type { Entry, Snapshot, Profile } from "@marrai/contracts";
import { apiClient, type RequestApi, type StreamApi } from "./client";
import { recordDetails, recordLabel } from "./record-details";
import { ProfileForm, panel, small, type Act } from "./forms";
import { Competitors } from "./intelligence";
import { VisibilityScreen } from "./visibility";
import type { LoadAnalytics } from "./analytics";
import { Audit } from "./audit";
import { Overview, ActivityList } from "./overview";
import { AxiomCommandCenter } from "./axiom/axiom-command-center";
import type { Benchmark } from "./axiom/model";
import { Sidebar, tabFromSlug, tabSlug, type Tab } from "./navigation";
import { Button } from "@/components/ui/button";
import { Card, CardHead, StatStrip } from "./cards";
import "./dashboard.css";

type Member = { name: string; role: string; organization: string };
type WorkspaceProps = {
  org: string;
  domain: string;
  member: Member;
  initialTab?: string;
};

export function Workspace({
  publicMode,
  ...props
}: WorkspaceProps & { publicMode?: boolean }) {
  return publicMode ? (
    <WorkspaceSession {...props} token={null} isLoaded publicMode account={null} />
  ) : (
    <AuthenticatedWorkspace {...props} />
  );
}

function AuthenticatedWorkspace(props: WorkspaceProps) {
  const { getToken, isLoaded } = useAuth();
  return (
    <WorkspaceSession
      {...props}
      token={getToken}
      isLoaded={isLoaded}
      publicMode={false}
      account={<UserButton />}
    />
  );
}

function WorkspaceSession({
  org,
  domain,
  member,
  initialTab,
  token,
  isLoaded,
  publicMode,
  account,
}: WorkspaceProps & {
  token: (() => Promise<string | null>) | null;
  isLoaded: boolean;
  publicMode: boolean;
  account: ReactNode;
}) {
  const api = useMemo(() => apiClient(token), [token]);
  const root = `/v1/projects/${org}`;
  const [s, set] = useState<Snapshot>();
  const [error, setError] = useState("");
  const snapshotVersion = useRef(0);
  const syncKey = `marrai:live-sync:${org}`;
  const [liveSync, setLiveSync] = useState(() => {
    try {
      const stored = window.localStorage.getItem(syncKey);
      return publicMode ? stored === "on" : stored !== "off";
    } catch {
      return !publicMode;
    }
  });
  const loadAnalytics = useCallback<LoadAnalytics>(
    (query) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined) params.set(key, String(value));
      return api(root + "/visibility/analytics?" + params);
    },
    [api, root],
  );
  const load = useCallback(
    async (active: () => boolean = () => true) => {
      const version = ++snapshotVersion.current;
      const next = await api<Snapshot>(root + "/workspace");
      if (active() && version === snapshotVersion.current) {
        set(next);
        setError("");
      }
    },
    [api, root],
  );
  const axiomRequest: RequestApi = useCallback(
    async <T,>(path: string, method = "GET", payload?: unknown) => {
      const value = await api<T>(root + path, method, payload);
      if (method !== "GET" && path === "/benchmark") {
        ++snapshotVersion.current;
        set((current) => {
          if (!current) return current;
          const row = value as Benchmark;
          return {
            ...current,
            benchmarks: [
              row,
              ...current.benchmarks.filter((b) => b.id !== row.id),
            ],
          };
        });
      }
      if (
        method !== "GET" &&
        path.startsWith("/investigations") &&
        !path.endsWith("/feedback")
      ) {
        ++snapshotVersion.current;
        set((current) => {
          if (!current) return current;
          const row = value as NonNullable<Snapshot["investigations"]>[number];
          const rows = current.investigations ?? [];
          return {
            ...current,
            investigations: rows.some((r) => r.id === row.id)
              ? rows.map((r) => (r.id === row.id ? row : r))
              : [row, ...rows],
          };
        });
      }
      if (
        path.includes("/approvals/") ||
        path.endsWith("/feedback") ||
        (method !== "GET" && path.startsWith("/memory/"))
      )
        void load().catch((e) => setError(e.message));
      return value;
    },
    [api, load, root],
  );
  const axiomStream = useCallback<StreamApi>(
    (path, payload, receive) =>
      api.stream(root + path, payload, (event) => {
        receive(event);
        if (
          event.type === "turn" &&
          event.turn.memoryRetention?.status === "queued"
        )
          void load().catch((e) => setError(e.message));
      }),
    [api, root, load],
  );
  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    async function initialize() {
      if (!publicMode) await api("/v1/projects", "POST", { organizationId: org });
      if (active) await load(() => active);
    }
    initialize().catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, org, isLoaded, load, publicMode]);
  const pending =
    (s &&
      [
        ...s.runs,
        ...s.benchmarks,
        ...s.scans,
        ...s.rivals,
        ...s.visibility,
        ...s.memory.events,
        ...(s.investigations ?? []),
      ].some((r) => ["queued", "running"].includes(r.status))) ||
    Boolean(s?.analytics?.summary.pending);
  const polls = useRef(0);
  useEffect(() => {
    if (!pending) polls.current = 0;
    if (!isLoaded || (!liveSync && (!pending || polls.current >= 120)) || !s)
      return;
    let active = true;
    const delay = pending ? 3000 : 30_000;
    let timer = setTimeout(poll, delay);
    async function poll() {
      if (!liveSync && polls.current++ >= 120) return;
      try {
        if (pending) {
          const jobs = await api<{ id: string; status: string }[]>(
            root + "/workspace/pending",
          );
          const snapshot = s!;
          const previous = [
            ...snapshot.runs,
            ...snapshot.benchmarks,
            ...snapshot.scans,
            ...snapshot.rivals,
            ...snapshot.visibility,
            ...snapshot.memory.events,
            ...(snapshot.investigations ?? []),
          ].filter((row) => ["queued", "running"].includes(row.status));
          if (!active) return;
          if (
            jobs.length &&
            jobs.length === previous.length &&
            jobs.every((job) =>
              previous.some(
                (row) => row.id === job.id && row.status === job.status,
              ),
            )
          ) {
            timer = setTimeout(poll, delay);
            return;
          }
        }
        await load(() => active);
      } catch (e) {
        if (active)
          setError(
            e instanceof Error ? e.message : "Could not refresh workspace.",
          );
      }
      if (active) timer = setTimeout(poll, delay);
    }
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isLoaded, load, liveSync, pending, s, api, root]);
  return (
    <Dashboard
      domain={domain}
      s={s}
      error={error}
      pending={pending}
      liveSync={liveSync}
      toggleSync={() => {
        setLiveSync(!liveSync);
        try {
          window.localStorage.setItem(syncKey, liveSync ? "off" : "on");
        } catch {
          /* Session-only preference. */
        }
        if (!liveSync) void load().catch((e) => setError(e.message));
      }}
      member={member}
      initialTab={initialTab}
      loadAnalytics={loadAnalytics}
      account={account}
      inspect={(id) => api<Entry>(root + "/records/" + id)}
      axiomRequest={axiomRequest}
      axiomStream={axiomStream}
      axiomScope={org}
      request={async (path, payload, method) => {
        if (path === "/profile/suggest")
          return (await api<{ draft: Profile }>(root + path, method, payload))
            .draft;
        if (path !== "/refresh") await api(root + path, method, payload);
        await load();
      }}
    />
  );
}

interface DashboardProps {
  loadAnalytics?: LoadAnalytics;
  domain: string;
  s?: Snapshot;
  account?: ReactNode;
  member?: Member;
  pending?: boolean;
  liveSync?: boolean;
  toggleSync?: () => void;
  error?: string;
  initialTab?: string;
  request?: (
    path: string,
    payload: unknown,
    method: string,
  ) => Promise<Profile | undefined>;
  inspect?: (id: string) => Promise<Entry>;
  axiomRequest?: RequestApi;
  axiomStream?: StreamApi;
  axiomScope?: string;
}

const tabChange = "marrai:workspace-tab-change";
function subscribeToTab(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  // pushState does not dispatch popstate for workspace-initiated navigation.
  window.addEventListener(tabChange, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(tabChange, onChange);
  };
}
function currentTab() {
  return tabFromSlug(new URLSearchParams(window.location.search).get("tab"));
}

export function Dashboard({
  domain,
  s,
  account,
  member,
  pending,
  liveSync = false,
  toggleSync,
  error,
  initialTab,
  request,
  inspect,
  axiomRequest,
  axiomStream,
  axiomScope,
  loadAnalytics,
}: DashboardProps) {
  const preview = !request;
  const [question, setQuestion] = useState("");
  const tab = useSyncExternalStore(subscribeToTab, currentTab, () =>
    tabFromSlug(initialTab),
  );
  const [collapsed, collapse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [draft, setDraft] = useState<Profile>();
  const [record, setRecord] = useState<Entry>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  function go(next: Tab) {
    if (next !== currentTab()) {
      const url = new URL(window.location.href);
      if (next === "Overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", tabSlug(next));
      window.history.pushState(null, "", url);
      window.dispatchEvent(new Event(tabChange));
    }
    if (next !== "Axiom") setQuestion("");
    setFailure("");
    window.scrollTo(0, 0);
  }
  function investigate(task: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("investigation");
    url.searchParams.delete("conversation");
    window.history.replaceState(null, "", url);
    setQuestion(task);
    go("Axiom");
  }
  const act: Act = async (path, payload, method = "POST") => {
    if (!request) {
      setNotice(
        "Read-only preview. Open your workspace to run agents or save changes.",
      );
      return;
    }
    setBusy(true);
    setFailure("");
    try {
      const result = await request(path, payload, method);
      if (path === "/profile/suggest") setDraft(result);
      if (path === "" && method === "PATCH") setDraft(undefined);
      setNotice(
        path === "/refresh"
          ? "Workspace refreshed"
          : path === "/profile/suggest"
            ? "Draft ready for review"
            : "Workspace updated",
      );
      return true;
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };
  const fetchRecord = useCallback(
    async (id: string) => {
      let source = inspect
        ? await inspect(id)
        : [
            ...(s?.visibility ?? []),
            ...(s?.memory.activity ?? []),
            ...(s?.runs ?? []),
            ...(s?.prompts ?? []),
            ...(s?.scans ?? []),
          ].find((x) => x.id === id);
      if (!source && preview && s?.analyticsPreview) {
        const response = await fetch(`/demo/answers/${encodeURIComponent(id)}`);
        if (response.ok) source = await response.json();
      }
      if (!source) throw Error("Source unavailable");
      return source as Entry;
    },
    [inspect, preview, s],
  );
  async function openRecord(id: string) {
    try {
      setRecord(await fetchRecord(id));
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Record unavailable");
    }
  }
  return (
    <div
      className={
        "dashboard" +
        (collapsed ? " collapsed" : "") +
        (tab === "Axiom" ? " axiom-active" : "")
      }
    >
      <div className="dashboard-main">
        <header className="sticky top-0 z-20 flex h-[54px] items-center gap-3 border-b bg-background px-4 sm:px-7 xl:px-9">
          <Sidebar
            {...{ tab, go, s, domain, preview }}
            organization={member?.organization}
            collapse={() => collapse(true)}
          />
          {collapsed && (
            <button
              aria-label="Expand sidebar"
              className="icon-button hidden lg:flex"
              onClick={() => collapse(false)}
            >
              <PanelLeftOpen size={17} />
            </button>
          )}
          <button
            className="hidden max-w-[25%] truncate text-muted-foreground hover:text-foreground sm:block"
            onClick={() => go("Overview")}
          >
            {domain}
          </button>
          <ChevronRight size={14} className="hidden text-zinc-400 sm:block" />
          {tab === "Axiom" && s ? (
            <h1 className="truncate font-semibold">Axiom</h1>
          ) : (
            <span className="truncate font-medium">{tab}</span>
          )}
          <div className="ml-auto flex items-center gap-3">
            {s && (
              <button
                type="button"
                role="switch"
                aria-label="Live sync"
                aria-checked={liveSync}
                disabled={!toggleSync}
                onClick={toggleSync}
                title={
                  preview
                    ? "Live sync is off in the read-only preview"
                    : "Automatically refresh workspace data"
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded px-1 py-1 text-xs text-muted-foreground"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-7 items-center rounded-full p-0.5 ${liveSync ? "justify-end bg-emerald-600" : "bg-zinc-300"}`}
                >
                  <span className="size-3 rounded-full bg-white" />
                </span>
                Live sync {liveSync ? "on" : "off"}
              </button>
            )}
            {!preview && s && (
              <button
                className="icon-button"
                aria-label="Refresh workspace"
                disabled={busy}
                onClick={() => act("/refresh", {})}
              >
                <RefreshCw
                  size={15}
                  className={pending || busy ? "motion-safe:animate-spin" : ""}
                />
              </button>
            )}
            {account}
          </div>
        </header>
        <main
          className={
            tab === "Axiom" && s
              ? "ax-workspace-main"
              : "mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-7 xl:px-9 xl:py-7"
          }
        >
          {(tab !== "Axiom" || !s) && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-[26px] font-semibold tracking-[-.04em]">
                  {tab}
                </h1>
                {(tab === "Overview" ||
                  tab === "AI Visibility" ||
                  tab === "Competitors" ||
                  tab === "Site Audit") && (
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    {tab === "Overview"
                      ? "Your brand’s presence across AI search, at a glance."
                      : tab === "AI Visibility"
                        ? "Measure how AI sees your brand. Explore the answers behind the numbers."
                        : tab === "Competitors"
                          ? "Compare visibility, rankings and mentions against your competitors."
                          : "Audit crawl coverage, discovery files and on-page signals."}
                  </p>
                )}
              </div>
            </div>
          )}
          {(error || failure) && (
            <div
              role="alert"
              className="sticky top-16 z-10 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900"
            >
              {error || failure}
              {error ? (
                <Button
                  className="ml-auto"
                  variant="outline"
                  onClick={() => location.reload()}
                >
                  Reconnect
                </Button>
              ) : (
                <button
                  aria-label="Dismiss error"
                  className="ml-auto"
                  onClick={() => setFailure("")}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )}
          {!s && !error && (
            <div role="status" className="space-y-4 motion-safe:animate-pulse">
              <span className="sr-only">Opening workspace…</span>
              <div className="h-32 rounded-xl bg-muted" />
              <div className="h-80 rounded-xl bg-muted" />
            </div>
          )}
          {s && (
            <fieldset disabled={busy} className="min-w-0 space-y-5">
              {tab === "Overview" && (
                <Overview
                  s={s}
                  go={go}
                  inspect={openRecord}
                  load={loadAnalytics}
                  investigate={investigate}
                />
              )}
              {tab === "AI Visibility" && (
                <VisibilityScreen
                  s={s}
                  act={act}
                  preview={preview}
                  load={loadAnalytics}
                  inspect={openRecord}
                  investigate={investigate}
                />
              )}
              {tab === "Site Audit" && (
                <Audit
                  s={s}
                  act={act}
                  preview={preview}
                  investigate={investigate}
                />
              )}
              {tab === "Competitors" && (
                <Competitors
                  s={s}
                  act={act}
                  load={loadAnalytics}
                  inspect={openRecord}
                  investigate={investigate}
                />
              )}
              {tab === "Axiom" && (
                <AxiomCommandCenter
                  key={`${axiomScope ?? "preview"}:${question}`}
                  initialTask={question}

                  benchmarks={s.benchmarks}
                  memory={s.memory}
                  analytics={s.analytics}
                  domain={domain}
                  workspace={member?.organization ?? s.project.profile.brand}
                  request={axiomRequest}
                  stream={axiomStream}
                  fetchRecord={fetchRecord}
                />
              )}
              {tab === "Activity" && (
                <div className="analytics space-y-5">
                  <StatStrip
                    items={[
                      {
                        label: "Events",
                        value: s.timeline.length,
                        hint: "Audits, prompts and decisions",
                      },
                      {
                        label: "Site audits",
                        value: s.timeline.filter((r) => r.kind === "scan")
                          .length,
                        hint: "Crawler runs",
                      },
                      {
                        label: "Prompt responses",
                        value: s.timeline.filter((r) => r.kind === "prompt")
                          .length,
                        hint: "Captured visibility checks",
                      },
                      {
                        label: "Keyword snapshots",
                        value: s.timeline.filter((r) => r.kind === "keywords")
                          .length,
                        hint: "Search Console rankings",
                      },
                    ]}
                  />
                  <Card>
                    <CardHead
                      title="Workspace activity"
                      description="Every audit, prompt and decision in one timeline"
                      aside={
                        <span className="analytics-count">
                          {s.timeline.length} events
                        </span>
                      }
                    />
                    <ActivityList rows={s.timeline} inspect={openRecord} />
                  </Card>
                </div>
              )}
              {tab === "Settings" && (
                <div className="max-w-4xl space-y-4">
                  {member && (
                    <section className={panel}>
                      <h3>{member.organization}</h3>
                      <p className={small}>
                        {[member.name, member.role, domain]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </section>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className={small}>
                      Give Axiom your goals and constraints for {domain}.
                    </p>
                    {s.scans.some(
                      (r) =>
                        r.status === "completed" &&
                        r.body.pages.some(
                          (page) =>
                            (page.state === undefined ||
                              page.state === "html") &&
                            (page.title || page.description),
                        ),
                    ) ? (
                      <Button
                        variant="outline"
                        onClick={() => act("/profile/suggest", {})}
                      >
                        Suggest profile from latest audit
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        onClick={() => go("Site Audit")}
                      >
                        Audit site for suggestions
                      </Button>
                    )}
                  </div>
                  {draft && (
                    <p className={small}>
                      Review this draft from the latest audit before saving it
                      to memory.
                    </p>
                  )}
                  <ProfileForm
                    key={JSON.stringify(draft ?? s.project.profile)}
                    p={draft ? { ...s.project, profile: draft } : s.project}
                    act={act}
                  />
                  <details className={panel}>
                    <summary className="font-medium">
                      Provider diagnostics
                    </summary>
                    <dl className="divide-y">
                      {s.capabilities.map((capability) => (
                        <div
                          key={capability.provider}
                          className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                        >
                          <dt className="capitalize">{capability.provider}</dt>
                          <dd className="text-muted-foreground">
                            {capability.status.replaceAll("_", " ")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <p className={small}>
                      Hindsight project bank · {s.memory.bank}
                    </p>
                  </details>
                </div>
              )}
            </fieldset>
          )}
        </main>
      </div>
      {(notice || busy) && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-30 flex w-max max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-lg bg-zinc-900 px-4 py-3 text-white shadow-lg"
        >
          {busy ? (
            <>
              <LoaderCircle size={15} className="motion-safe:animate-spin" />
              Updating workspace…
            </>
          ) : (
            notice
          )}
        </div>
      )}
      <Dialog.Root
        open={!!record}
        onOpenChange={(v) => {
          if (!v) setRecord(undefined);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/20" />
          <Dialog.Content className="dashboard fixed inset-y-0 right-0 z-50 w-full max-w-xl space-y-4 overflow-auto bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <span className={small}>Source record</span>
              <Dialog.Close aria-label="Close source" className="icon-button">
                <X size={18} />
              </Dialog.Close>
            </div>
            <Dialog.Title className="text-lg font-semibold">
              {record && recordLabel(record.title)}
            </Dialog.Title>
            <Dialog.Description className={small}>
              {record?.status}
              <br />
              {record?.id}
            </Dialog.Description>
            {record && (
              <>
                {record.kind === "visibility" ? (
                  <VisibilityEvidence record={record} />
                ) : (
                  <RecordSummary body={record.body} />
                )}
                <details>
                  <summary>Record details</summary>
                  <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-4 text-xs leading-relaxed">
                    {recordDetails(record.body)}
                  </pre>
                </details>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function VisibilityEvidence({ record }: { record: Entry }) {
  const body = record.body;
  const capture = body.capture as
    | { platform?: string; country?: string; citationsObserved?: boolean }
    | undefined;
  const sources = (Array.isArray(body.citations) ? body.citations : []) as {
    url: string;
    domain: string;
  }[];
  const links = (
    Array.isArray(body.linkedSources) ? body.linkedSources : []
  ) as { url: string; domain: string }[];
  const measurements = body.measurements as
    | {
        domain: string;
        count: number;
        position: number | null;
        evidence: string | null;
      }[]
    | undefined;
  const counts = measurements
    ? Object.fromEntries(measurements.map((m) => [m.domain, m.count]))
    : (body.counts as Record<string, number> | undefined);
  const safeUrl = (value: string) => {
    try {
      const u = new URL(value);
      return ["http:", "https:"].includes(u.protocol) ? u.href : undefined;
    } catch {
      return undefined;
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span className="rounded-md border px-2 py-1">
          {capture?.platform?.replaceAll("_", " ") ||
            recordLabel(String(body.provider || record.provider))}
        </span>
        <span className="rounded-md border px-2 py-1">
          {capture?.country || "Provider default market"}
        </span>
        <span className="rounded-md border px-2 py-1">
          {new Date(record.observed_at).toLocaleString("en-US", {
            timeZone: "UTC",
          })}{" "}
          UTC
        </span>
      </div>
      {record.status === "completed" ? (
        <>
          {typeof body.recommended === "boolean" && (
            <p className="text-xs text-muted-foreground">
              {body.recommended
                ? "The answer recommended your brand."
                : "The answer did not recommend your brand."}
            </p>
          )}
          {counts && (
            <div>
              <h3 className="mb-2">Brand mentions</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(counts).map(([brand, count]) => (
                  <span
                    key={brand}
                    className={`rounded-md border px-2 py-1 text-xs ${count > 0 ? "border-emerald-100 bg-emerald-50 text-emerald-800" : "text-muted-foreground"}`}
                  >
                    {brand} · {count}
                  </span>
                ))}
              </div>
            </div>
          )}
          {measurements?.some((m) => m.position !== null) && (
            <section>
              <h3 className="mb-2">Observed rankings</h3>
              {measurements
                .filter((m) => m.position !== null)
                .sort((a, b) => a.position! - b.position!)
                .map((m) => (
                  <p
                    className="mb-1 rounded-md bg-muted px-3 py-2 text-xs"
                    key={m.domain}
                  >
                    <strong>
                      #{m.position} · {m.domain}
                    </strong>
                    <span className="mt-1 block text-muted-foreground">
                      {m.evidence}
                    </span>
                  </p>
                ))}
            </section>
          )}
          <section>
            <h3 className="mb-3">Captured answer</h3>
            <p className="whitespace-pre-wrap rounded-lg border bg-[#fafbfc] p-4 text-[13px] leading-7">
              {recordLabel(String(body.text || "Answer text unavailable"))}
            </p>
          </section>
          <section>
            <h3 className="mb-2">
              Citations{" "}
              <span className="text-muted-foreground">{sources.length}</span>
            </h3>
            {sources.length ? (
              <ol className="space-y-2">
                {sources.map((c, i) => (
                  <li key={`${c.url}-${i}`}>
                    <a
                      className="link break-all"
                      href={safeUrl(c.url)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {i + 1}. {c.url}
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">
                {capture?.citationsObserved === false
                  ? "Citation data was unavailable for this capture."
                  : "No citations were present in this answer."}
              </p>
            )}
          </section>
          {!!links.length && (
            <section>
              <h3 className="mb-2">Other visible links</h3>
              <p className="mb-2 text-xs text-muted-foreground">
                These are not counted as citations.
              </p>
              {links.map((c) => (
                <a
                  className="link mb-1 block! break-all"
                  key={c.url}
                  href={safeUrl(c.url)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {c.url}
                </a>
              ))}
            </section>
          )}
        </>
      ) : (
        <p className="rounded-lg bg-muted p-4 text-sm">
          {String(
            body.error ||
              (record.status === "failed"
                ? "Capture failed. Run the prompt again to retry."
                : "This capture is still being processed."),
          )}
        </p>
      )}
    </div>
  );
}

function RecordSummary({ body }: { body: Entry["body"] }) {
  const plan = body.recommendation as
    { action?: string; rationale?: string } | undefined;
  const paragraphs = [
    ...new Set(
      [
        plan?.action,
        plan?.rationale,
        body.summary,
        body.experience,
        body.hypothesis,
        body.text,
        body.observed,
        body.reason,
        body.prompt,
        body.error,
      ].filter((p): p is string => typeof p === "string"),
    ),
  ];
  return (
    <>
      {paragraphs.map((p, i) => (
        <p className="whitespace-pre-wrap" key={i}>
          {recordLabel(p)}
        </p>
      ))}
    </>
  );
}
