"use client";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Entry, Snapshot, Profile } from "@marrai/contracts";
import { apiClient } from "./client";
import { Strategy, Memory, Experiments, panel, small } from "./learning";
import { Overview, VisibilityScreen, Competitors } from "./intelligence";
import { Button } from "@/components/ui/button";

export function Workspace({ org, domain }: { org: string; domain: string }) {
  const { getToken, isLoaded } = useAuth();
  const api = useMemo(() => apiClient(getToken), [getToken]);
  const root = `/v1/projects/${org}`;
  const [s, set] = useState<Snapshot>(),
    [tab, setTab] = useState("Overview"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [record, setRecord] = useState<Entry>(),
    [draft, setDraft] = useState<Profile>();
  const load = useCallback(async () => {
    set(await api<Snapshot>(root + "/workspace"));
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
  const act = async (path: string, payload: unknown, method = "POST") => {
    setBusy(true);
    setError("");
    try {
      if (path === "/profile/suggest") {
        const r = await api<{ draft: Profile }>(root + path, method, payload);
        setDraft(r.draft);
        return;
      }
      await api(root + path, method, payload);
      if (path === "" && method === "PATCH") setDraft(undefined);
      if (path === "/experiments") setTab("Experiments");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };
  const inspect = async (id: string) => {
    try {
      setRecord(await api<Entry>(root + "/records/" + id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Record unavailable");
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-5 py-10 sm:px-8">
      <Link className={small} href="/onboarding">
        ← Projects
      </Link>
      <header>
        <p className="text-sm text-primary">Search intelligence workspace</p>
        <h1 className="text-3xl font-semibold">
          {s?.project.profile.brand || domain}
        </h1>
        {s?.project.demo && (
          <strong className="text-amber-400">
            Synthetic demonstration workspace
          </strong>
        )}
      </header>
      {error && (
        <div role="alert" className="rounded-md border border-destructive p-3">
          {error}{" "}
          <Button variant="outline" onClick={() => location.reload()}>
            Reconnect
          </Button>
        </div>
      )}
      {!s && !error && <p role="status">Opening authorized workspace…</p>}
      {s && (
        <>
          <nav aria-label="Workspace screens" className="flex flex-wrap gap-2">
            {[
              "Overview",
              "Visibility",
              "Competitors",
              "Experiments",
              "Memory",
              "Strategist",
            ].map((t) => (
              <Button
                aria-current={tab === t ? "page" : undefined}
                key={t}
                variant={tab === t ? "default" : "outline"}
                onClick={() => {
                  setTab(t);
                  setRecord(undefined);
                }}
              >
                {t}
              </Button>
            ))}
          </nav>
          <h2 className="text-2xl font-semibold">{tab}</h2>
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            {busy && <p role="status">Submitting request…</p>}
            {tab === "Overview" && (
              <Overview s={s} act={act} inspect={inspect} draft={draft} />
            )}
            {record && (
              <aside className={panel} aria-label="Source record">
                <strong>{record.title}</strong>{" "}
                <Button variant="outline" onClick={() => setRecord(undefined)}>
                  Close source
                </Button>
                <p className={small}>
                  {record.id} · {record.origin} · {record.provider}
                </p>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-sm">
                  {JSON.stringify(record.body, null, 2)}
                </pre>
              </aside>
            )}
            {tab === "Visibility" && <VisibilityScreen s={s} act={act} />}
            {tab === "Competitors" && <Competitors s={s} act={act} />}
            {tab === "Strategist" && (
              <Strategy runs={s.runs} benchmarks={s.benchmarks} act={act} />
            )}
            {tab === "Experiments" && (
              <Experiments
                rows={s.experiments}
                events={s.memory.events}
                demo={s.project.demo}
                act={act}
              />
            )}
            {tab === "Memory" && (
              <>
                <p className={small}>
                  Hindsight ·{" "}
                  {
                    s.capabilities.find((c) => c.provider === "hindsight")
                      ?.status
                  }
                </p>
                <Memory data={s.memory} act={act} />
              </>
            )}
          </fieldset>
        </>
      )}
    </div>
  );
}
