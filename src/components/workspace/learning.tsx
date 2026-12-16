"use client";
import { useState } from "react";
import type {
  Entry,
  Experiment,
  MemoryUnit,
  Project,
  StrategyResult,
  Snapshot,
  SyncEvent,
} from "@marrai/contracts";
import {
  BrainCircuit,
  ArrowRight,
  ArrowUpRight,
  Columns2,
  FlaskConical,
  Sparkles,
} from "lucide-react";
import type { Navigate } from "./navigation";
import { Button } from "@/components/ui/button";
import { DashboardSelect } from "./select";

export type Act = (
  path: string,
  payload: unknown,
  method?: string,
) => Promise<boolean | undefined>;
type Inspect = (id: string) => void;
export const panel = "panel space-y-4";
export const input =
  "block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-[13px] shadow-xs";
export const small = "text-xs leading-relaxed text-muted-foreground";
export function ProfileForm({ p, act }: { p: Project; act: Act }) {
  return (
    <section className={panel}>
      <h3>Confirm business context</h3>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          act(
            "",
            {
              ...f,
              keywords: String(f.keywords)
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            },
            "PATCH",
          );
        }}
      >
        {(
          [
            "brand",
            "industry",
            "audience",
            "goals",
            "constraints",
            "keywords",
          ] as const
        ).map((k) => (
          <label key={k} className="text-sm capitalize">
            {k === "constraints"
              ? "Constraints and budget"
              : k === "keywords"
                ? "Target keywords (comma separated)"
                : k}
            <input
              className={input}
              required={k === "brand"}
              name={k}
              defaultValue={
                k === "keywords"
                  ? p.profile.keywords?.join(", ")
                  : (p.profile[k] ?? (k === "brand" ? p.domain : ""))
              }
            />
          </label>
        ))}
        <Button>Confirm and retain</Button>
      </form>
    </section>
  );
}
function Source({ id, inspect }: { id: string; inspect: Inspect }) {
  return (
    <button className="link max-w-full text-left" onClick={() => inspect(id)}>
      <span className="truncate">Source {id}</span>
      <ArrowUpRight size={13} />
    </button>
  );
}
function Units({ units, inspect }: { units: MemoryUnit[]; inspect: Inspect }) {
  if (!units.length)
    return (
      <p className={small}>No matching project memories were retrieved.</p>
    );
  return (
    <ul className="space-y-2">
      {units.map((u) => (
        <li
          className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3"
          key={u.id}
        >
          <p className="mb-1">{u.text}</p>
          <p className={small}>
            {u.category.replaceAll("_", " ")} · {u.origin}
            {u.score !== undefined ? ` · relevance ${u.score.toFixed(3)}` : ""}
          </p>
          <Source id={u.sourceId} inspect={inspect} />
        </li>
      ))}
    </ul>
  );
}
function Answer({
  result: r,
  inspect,
}: {
  result: StrategyResult;
  inspect: Inspect;
}) {
  const rec = r.recommendation;
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-[17px]!">{rec.action}</h3>
        <p>{rec.rationale}</p>
      </div>
      {r.memory && (
        <div className="space-y-2 rounded-lg bg-[#eff9f5] p-4">
          <h4 className="flex items-center gap-2 font-semibold text-emerald-800">
            <BrainCircuit size={16} />
            Historical lessons
          </h4>
          <p>{rec.historicalLessons}</p>
          <details open={r.memories.length > 0}>
            <summary>Retrieved memories ({r.memories.length})</summary>
            <Units units={r.memories} inspect={inspect} />
          </details>
        </div>
      )}
      <dl className="grid gap-3">
        {(
          [
            "observations",
            "effort",
            "uncertainty",
            "alternatives",
            "measurement",
          ] as const
        ).map((k) => (
          <div key={k}>
            <dt className="mb-0.5 font-semibold capitalize">{k}</dt>
            <dd className="text-[#52606a]">{rec[k]}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Proposed experiment · {rec.experiment.days} days</summary>
        <p className="font-semibold">{rec.experiment.title}</p>
        <p>{rec.experiment.change}</p>
        <p>{rec.experiment.criteria}</p>
      </details>
      <details>
        <summary>Supporting records ({rec.evidenceIds.length})</summary>
        {rec.evidenceIds.map((id) => (
          <div className="mt-2" key={id}>
            <p>
              {r.evidence.find((e) => e.id === id)?.summary ??
                r.memories.find((m) => m.sourceId === id)?.text ??
                "Historical source"}
            </p>
            <Source id={id} inspect={inspect} />
          </div>
        ))}
      </details>
      <p className={small}>
        {[
          r.provider,
          r.model,
          r.latencyMs > 0 ? `${(r.latencyMs / 1000).toFixed(1)}s` : "",
          r.steps.join(" → "),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}
export function Strategy({
  runs,
  act,
  benchmarks,
  inspect,
  preview,
  initialTask,
}: {
  initialTask: string;
  runs: Entry<StrategyResult>[];
  act: Act;
  benchmarks: Snapshot["benchmarks"];
  inspect: Inspect;
  preview: boolean;
}) {
  const [task, setTask] = useState(
    initialTask ||
      "Which experiment should we prioritize next within our budget?",
  );
  const [mode, setMode] = useState<"runs" | "pairs">(
    benchmarks[0] &&
      (!runs[0] || benchmarks[0].created_at >= runs[0].created_at)
      ? "pairs"
      : "runs",
  );
  const valid = task.trim().length >= 3;
  return (
    <>
      {!preview ? (
        <div className={panel + " agent"}>
          <label className="font-semibold">
            <span className="flex items-center gap-2 text-emerald-800">
              <Sparkles size={16} />
              Ask the Strategist
            </span>
            <textarea
              className={input + " mt-3! resize-y"}
              rows={initialTask ? 4 : 2}
              maxLength={1000}
              value={task}
              onChange={(e) => setTask(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={!valid}
              onClick={() => {
                setMode("runs");
                act("/strategist/runs", { task });
              }}
            >
              Start fresh session <ArrowRight />
            </Button>
            <Button
              variant="outline"
              disabled={!valid}
              onClick={() => {
                setMode("pairs");
                act("/benchmark", { task });
              }}
            >
              <Columns2 />
              Compare memory off / on
            </Button>
          </div>
          <p className={small}>
            Compare two answers to the same question using the same current
            evidence. Only one retrieves project history from Hindsight.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {initialTask && (
            <div className={panel + " agent"}>
              <h3>Investigation draft</h3>
              <p>{initialTask}</p>
            </div>
          )}
          <p className={small}>
            These are scripted examples. Open your workspace to run a new
            investigation with live agents.
          </p>
        </div>
      )}
      <div className="flex gap-5 border-b">
        {(["runs", "pairs"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={mode === k}
            onClick={() => setMode(k)}
            className="border-b-2 border-transparent pb-2.5 font-medium text-muted-foreground aria-pressed:border-emerald-600 aria-pressed:text-emerald-800"
          >
            {k === "runs"
              ? `Sessions (${runs.length})`
              : `Memory comparisons (${benchmarks.length})`}
          </button>
        ))}
      </div>
      {!(mode === "runs" ? runs : benchmarks).length && (
        <p className={small}>
          {mode === "runs"
            ? "Start a session to get a recommendation and a proposed experiment."
            : "Run a comparison to see how project history changes the plan."}
        </p>
      )}
      {mode === "pairs" &&
        benchmarks.map((r, i) => (
          <details key={r.id} className={panel} open={i === 0}>
            <summary>
              {r.title} · {r.status} · {r.origin}
            </summary>
            {r.status !== "completed" ? (
              <JobState row={r} />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {(["off", "on"] as const).map((k) => (
                  <section
                    key={k}
                    className={
                      panel + (k === "on" ? " border-emerald-200!" : "")
                    }
                  >
                    <h4
                      className={`flex items-center gap-2 font-semibold ${k === "on" ? "text-emerald-700" : "text-muted-foreground"}`}
                    >
                      <BrainCircuit size={17} />
                      Memory {k}
                    </h4>
                    <Answer result={r.body[k]} inspect={inspect} />
                    {!preview && (
                      <details>
                        <summary>Measured results</summary>
                        {Object.entries(
                          k === "on" ? r.body.onScore : r.body.offScore,
                        ).map(([label, value]) => (
                          <div
                            className="flex justify-between gap-2 border-t py-2"
                            key={label}
                          >
                            <span className="capitalize">
                              {label.replace(/([A-Z])/g, " $1")}
                            </span>
                            <span>
                              {value == null
                                ? "—"
                                : typeof value === "object"
                                  ? JSON.stringify(value)
                                  : String(value)}
                            </span>
                          </div>
                        ))}
                      </details>
                    )}
                  </section>
                ))}
              </div>
            )}
          </details>
        ))}
      {mode === "runs" &&
        runs.map((r, i) => (
          <details className={panel} key={r.id} open={i === 0}>
            <summary>
              {r.title} · {r.origin} · {r.status}
            </summary>
            {r.status === "completed" ? (
              <>
                <Answer result={r.body} inspect={inspect} />
                {!preview && (
                  <>
                    <Button
                      onClick={() => act("/experiments", { runId: r.id })}
                    >
                      Propose experiment
                    </Button>
                    <form
                      className="grid items-center gap-2 md:grid-cols-[auto_minmax(0,1fr)_auto]"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        act(
                          `/strategist/runs/${r.id}/feedback`,
                          Object.fromEntries(f),
                        );
                      }}
                    >
                      <DashboardSelect
                        name="decision"
                        label="Recommendation decision"
                        defaultValue="approved"
                        options={[
                          { value: "approved", label: "Approve recommendation" },
                          { value: "rejected", label: "Reject recommendation" },
                        ]}
                      />
                      <input
                        required
                        name="reason"
                        className={input}
                        placeholder="Reason to remember"
                        aria-label="Feedback reason"
                      />
                      <Button variant="outline">Save feedback</Button>
                    </form>
                  </>
                )}
              </>
            ) : (
              <JobState row={r} />
            )}
          </details>
        ))}
    </>
  );
}
export function JobState({ row }: { row: Entry<unknown> }) {
  return (
    <p role="status" className={small}>
      {row.status === "failed"
        ? String((row.body as { error?: string }).error ?? "Run failed")
        : row.status === "running"
          ? "Processing project evidence…"
          : "Queued for the workspace worker…"}
    </p>
  );
}
export function Experiments({
  rows,
  events,
  act,
  demo,
  go,
}: {
  rows: Entry<Experiment>[];
  events: SyncEvent[];
  act: Act;
  demo: boolean;
  go: Navigate;
}) {
  return (
    <>
      {!rows.length && (
        <section className={panel}>
          <FlaskConical size={20} className="text-emerald-700" />
          <h3>Plan your first experiment</h3>
          <p>
            Start a Strategist session, review the evidence and propose a
            measurable change.
          </p>
          <Button onClick={() => go("Strategist")}>
            Open Strategist <ArrowRight />
          </Button>
        </section>
      )}
      {rows.map((r) => (
        <article className={panel} key={r.id} id={r.id}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium capitalize">
              {r.status}
            </span>
            <span className={small}>
              {r.origin} · {r.body.days} days · {r.body.targetPage}
            </span>
          </div>
          <h3>{r.title}</h3>
          {r.body.outcome && (
            <div className="space-y-2 rounded-lg bg-muted p-4">
              <strong className="capitalize">
                {r.body.outcome.simulated ? "Simulated · " : ""}
                {r.body.outcome.classification}
              </strong>
              <p>{r.body.outcome.observed}</p>
              <p className={small}>
                Confounders · {r.body.outcome.confounders}
              </p>
              <button className="link" onClick={() => go("Memory")}>
                Hindsight sync ·{" "}
                {events.find((e) => e.source_id === r.id)?.status ??
                  "No recent event"}{" "}
                <ArrowRight size={13} />
              </button>
            </div>
          )}
          <details open={!r.body.outcome}>
            <summary>Experiment plan</summary>
            <dl className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  "hypothesis",
                  "change",
                  "baseline",
                  "direction",
                  "criteria",
                  "startedAt",
                ] as const
              ).map(
                (k) =>
                  r.body[k] && (
                    <div key={k}>
                      <dt className="font-medium capitalize">
                        {k === "startedAt" ? "Started" : k}
                      </dt>
                      <dd className="text-muted-foreground">{r.body[k]}</dd>
                    </div>
                  ),
              )}
            </dl>
            <p className={small}>Record · {r.id}</p>
          </details>
          {(
            {
              proposed: "approved",
              approved: "running",
              running: "evaluating",
            } as Record<string, string>
          )[r.status] && (
            <Button
              onClick={() =>
                act(
                  `/experiments/${r.id}`,
                  {
                    status: (
                      {
                        proposed: "approved",
                        approved: "running",
                        running: "evaluating",
                      } as Record<string, string>
                    )[r.status],
                  },
                  "PATCH",
                )
              }
            >
              {r.status === "proposed"
                ? "Approve"
                : r.status === "approved"
                  ? "Start experiment"
                  : "Begin evaluation"}
            </Button>
          )}
          {!["cancelled", "completed"].includes(r.status) && (
            <Button
              variant="ghost"
              onClick={() =>
                act(`/experiments/${r.id}`, { status: "cancelled" }, "PATCH")
              }
            >
              Cancel experiment
            </Button>
          )}
          {r.status === "evaluating" && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                act(`/experiments/${r.id}/outcome`, {
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                  simulated: demo,
                });
              }}
            >
              <DashboardSelect
                label="Outcome"
                name="classification"
                className="w-full sm:w-52"
                defaultValue="promising"
                options={[
                  { value: "promising", label: "Promising" },
                  { value: "unsuccessful", label: "Unsuccessful" },
                  { value: "inconclusive", label: "Inconclusive" },
                ]}
              />
              <input
                required
                name="observed"
                className={input}
                aria-label="Observed results"
                placeholder="Results compared to predeclared criteria"
              />
              <input
                required
                name="confounders"
                className={input}
                aria-label="Confounding factors"
                placeholder="Possible confounding factors"
              />
              <Button>Record {demo ? "simulated" : "observed"} outcome</Button>
            </form>
          )}
        </article>
      ))}
    </>
  );
}
export interface MemoryView {
  bank: string;
  events: SyncEvent[];
  activity: Entry<{ hypothesis?: string; units?: MemoryUnit[] }>[];
}
export function Memory({
  data,
  act,
  inspect,
  status,
}: {
  data: MemoryView;
  act: Act;
  inspect: Inspect;
  status?: string;
}) {
  const [task, set] = useState(
    "What constraints and experiment outcomes should inform the next decision?",
  );
  return (
    <>
      <div className={panel + " agent"}>
        <h3 className="flex items-center gap-2">
          <BrainCircuit size={17} className="text-emerald-700" /> Hindsight{" "}
          {status && (
            <span className={small}>· {status.replaceAll("_", " ")}</span>
          )}
        </h3>
        <p className={small}>Project bank · {data.bank}</p>
        <label className="block font-medium">
          Memory question
          <input
            className={input}
            value={task}
            maxLength={1000}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={task.trim().length < 3}
            onClick={() => act("/memory/recall", { task })}
          >
            Recall sources
          </Button>{" "}
          <Button
            variant="outline"
            disabled={task.trim().length < 3}
            onClick={() => act("/memory/reflect", { task })}
          >
            Reflect on history
          </Button>
        </div>
      </div>
      {data.activity.map((r) => (
        <article key={r.id} className={panel}>
          <strong>{r.title}</strong>
          {r.body.hypothesis ? (
            <p>Reflection hypothesis: {r.body.hypothesis}</p>
          ) : (
            <Units units={r.body.units ?? []} inspect={inspect} />
          )}
        </article>
      ))}
      <h3 className="font-semibold">Retention ledger</h3>
      {!data.events.length && (
        <p>
          Confirm a business constraint or complete an experiment to retain an
          experience.
        </p>
      )}
      {data.events.map((e) => (
        <article key={e.id} className={panel}>
          <p>{e.payload.text}</p>
          <p className={small}>
            {e.payload.category.replaceAll("_", " ")} · {e.payload.origin} ·{" "}
            {new Date(e.payload.at).toLocaleDateString("en-US", {
              timeZone: "UTC",
            })}
          </p>
          <Source id={e.source_id} inspect={inspect} />{" "}
          <span className="ml-2 rounded bg-muted px-2 py-1 text-xs font-medium">
            {e.status === "completed" ? "Ingestion confirmed" : e.status}
          </span>{" "}
          {e.error}
          {e.status === "failed" && (
            <Button
              variant="outline"
              onClick={() => act(`/memory/${e.id}/retry`, {})}
            >
              Retry retention
            </Button>
          )}
        </article>
      ))}
    </>
  );
}
