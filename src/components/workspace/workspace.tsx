"use client";

import { useAuth, UserButton } from "@clerk/nextjs";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronRight,
  LoaderCircle,
  PanelLeftOpen,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import type { Entry, Snapshot, Profile } from "@marrai/contracts";
import { apiClient } from "./client";
import {
  Strategy,
  Memory,
  Experiments,
  ProfileForm,
  panel,
  small,
  type Act,
} from "./learning";
import { VisibilityScreen, Competitors } from "./intelligence";
import { Audit } from "./audit";
import { Overview, ActivityList } from "./overview";
import { Sidebar, type Tab } from "./navigation";
import { Button } from "@/components/ui/button";
import "./dashboard.css";

type Member = { name: string; role: string; organization: string };
export function Workspace({
  org,
  domain,
  member,
}: {
  org: string;
  domain: string;
  member: Member;
}) {
  const { getToken, isLoaded } = useAuth();
  const api = useMemo(() => apiClient(getToken), [getToken]);
  const root = `/v1/projects/${org}`;
  const [s, set] = useState<Snapshot>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    set(await api<Snapshot>(root + "/workspace"));
    setError("");
  }, [api, root]);
  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    api("/v1/projects", "POST", { organizationId: org })
      .then(() => {
        if (active) return load();
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, org, isLoaded, load]);
  const pending =
    s &&
    [
      ...s.runs,
      ...s.benchmarks,
      ...s.scans,
      ...s.rivals,
      ...s.visibility,
      ...s.memory.events,
    ].some((r) => ["queued", "running"].includes(r.status));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(
      () => load().catch((e) => setError(e.message)),
      3500,
    );
    return () => clearInterval(timer);
  }, [load, pending]);
  return (
    <Dashboard
      domain={domain}
      s={s}
      error={error}
      pending={pending}
      member={member}
      account={<UserButton />}
      inspect={(id) => api<Entry>(root + "/records/" + id)}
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
  domain: string;
  s?: Snapshot;
  account?: ReactNode;
  member?: Member;
  pending?: boolean;
  error?: string;
  request?: (
    path: string,
    payload: unknown,
    method: string,
  ) => Promise<Profile | undefined>;
  inspect?: (id: string) => Promise<Entry>;
}

export function Dashboard({
  domain,
  s,
  account,
  member,
  pending,
  error,
  request,
  inspect,
}: DashboardProps) {
  const preview = !request;
  const [question, setQuestion] = useState("");
  const [tab, setTab] = useState<Tab>("Overview");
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
    setTab(next);
    if (next !== "Strategist") setQuestion("");
    setFailure("");
    window.scrollTo(0, 0);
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
      if (path === "/experiments") go("Experiments");
      if (path === "/strategist/runs" || path === "/benchmark")
        window.scrollTo(0, 0);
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
  async function openRecord(id: string) {
    try {
      const source = inspect
        ? await inspect(id)
        : [
            ...(s?.visibility ?? []),
            ...(s?.experiments ?? []),
            ...(s?.runs ?? []),
            ...(s?.prompts ?? []),
          ].find((x) => x.id === id);
      if (!source) throw Error("Source unavailable");
      setRecord(source as Entry);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Record unavailable");
    }
  }
  const status = s?.capabilities.find(
    (c) => c.provider === "hindsight",
  )?.status;
  return (
    <div className={"dashboard" + (collapsed ? " collapsed" : "")}>
      <div className="dashboard-main">
        <header className="sticky top-0 z-20 flex h-[60px] items-center gap-3 border-b bg-white px-4 sm:px-7 xl:px-9">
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
          <span className="truncate font-medium">{tab}</span>
          <div className="ml-auto flex items-center gap-3">
            {s?.project.demo && (
              <span className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                {preview ? "Synthetic preview · Read only" : "Synthetic demo"}
              </span>
            )}
            {status && (
              <button
                className="hidden items-center gap-2 text-xs text-muted-foreground md:flex"
                onClick={() => go("Memory")}
              >
                <span
                  className={`size-1.5 rounded-full ${status === "operational" ? "bg-emerald-500" : "bg-amber-500"}`}
                />
                Hindsight · {status.replaceAll("_", " ")}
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
        <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-6 sm:px-7 xl:px-9 xl:py-8">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[26px] font-semibold tracking-[-.04em]">
              {tab}
            </h1>
            {tab !== "Strategist" && (
              <Button onClick={() => go("Strategist")}>
                <Sparkles /> {preview ? "View strategy" : "Ask Strategist"}
              </Button>
            )}
          </div>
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
                  investigate={(q) => {
                    setQuestion(q);
                    go("Strategist");
                  }}
                />
              )}
              {tab === "Visibility" && <VisibilityScreen s={s} act={act} />}
              {tab === "Site audit" && (
                <Audit s={s} act={act} preview={preview} />
              )}
              {tab === "Competitors" && <Competitors s={s} act={act} />}
              {tab === "Strategist" && (
                <Strategy
                  initialTask={question}
                  runs={s.runs}
                  benchmarks={s.benchmarks}
                  act={act}
                  inspect={openRecord}
                  preview={preview}
                />
              )}
              {tab === "Experiments" && (
                <Experiments
                  rows={s.experiments}
                  events={s.memory.events}
                  demo={s.project.demo}
                  act={act}
                  go={go}
                />
              )}
              {tab === "Memory" && (
                <Memory
                  data={s.memory}
                  act={act}
                  inspect={openRecord}
                  status={status}
                />
              )}
              {tab === "Activity" && (
                <section className={panel}>
                  <ActivityList rows={s.timeline} inspect={openRecord} />
                </section>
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
                      Give the Strategist your goals and limits for {domain}.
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
                        onClick={() => go("Site audit")}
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
                </div>
              )}
            </fieldset>
          )}
        </div>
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
              {record?.title}
            </Dialog.Title>
            <Dialog.Description className={small}>
              {record?.origin} · {record?.provider} · {record?.status}
              <br />
              {record?.id}
            </Dialog.Description>
            {record && (
              <>
                <RecordSummary body={record.body} />
                <details>
                  <summary>Full record</summary>
                  <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-4 text-xs leading-relaxed">
                    {JSON.stringify(record.body, null, 2)}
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

function RecordSummary({ body }: { body: Entry["body"] }) {
  const outcome = body.outcome as
    | { classification?: string; observed?: string; confounders?: string }
    | undefined;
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
          {p}
        </p>
      ))}
      {outcome?.observed && (
        <div className="space-y-2 rounded-lg bg-muted p-4">
          <h3 className="capitalize">{outcome.classification}</h3>
          <p>{outcome.observed}</p>
          <p className={small}>Confounders · {outcome.confounders}</p>
        </div>
      )}
    </>
  );
}
