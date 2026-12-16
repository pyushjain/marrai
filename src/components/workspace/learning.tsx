"use client";
import { useState } from "react";
import type {
  Entry,
  Experiment,
  MemoryUnit,
  Project,
  Profile,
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
  Radar,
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
  const [selectedId, setSelectedId] = useState("");
  const [task, setTask] = useState(
    initialTask ||
      "Which experiment should we prioritize next within our budget?",
  );
  const [mode, setMode] = useState<"runs" | "pairs">("runs");
  const selected = runs.find((run) => run.id === selectedId) ?? runs[0];
  const result = selected?.status === "completed" ? selected.body : undefined;
  const pending = runs.filter((run) =>
    ["queued", "running"].includes(run.status),
  ).length;
  const valid = task.trim().length >= 3;
  const suggestions = [
    [
      "Explain the citation gap",
      "Why do AI engines recommend our brand without citing our website? Use measured evidence and propose one test.",
    ],
    [
      "Investigate competitor visibility",
      "Which prompts favor our tracked competitors, and what could we test in response?",
    ],
    [
      "Prioritize site improvements",
      "Use our latest site audit and citation evidence to prioritize one measurable website improvement.",
    ],
  ];
  return (
    <div className="axiom-center">
      <aside className={panel} aria-label="Investigations">
        <div className="flex items-center justify-between gap-2">
          <h3>Investigations</h3>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setTask("");
              setMode("runs");
              document.getElementById("axiom-task")?.focus();
            }}
            disabled={preview}
          >
            New
          </Button>
        </div>
        {pending > 0 && <p className={small}>{pending} in progress</p>}
        {runs.length ? (
          <ul className="axiom-runs">
            {runs.map((run) => (
              <li key={run.id}>
                <button
                  aria-pressed={mode === "runs" && selected?.id === run.id}
                  onClick={() => {
                    setSelectedId(run.id);
                    setMode("runs");
                  }}
                >
                  <span>{run.title}</span>
                  <span className={small}>
                    {run.status.replaceAll("_", " ")} ·{" "}
                    {new Date(run.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={small}>Saved investigations will appear here.</p>
        )}
        <button
          className="link text-left"
          aria-pressed={mode === "pairs"}
          onClick={() => setMode("pairs")}
        >
          <Columns2 size={15} /> Memory comparisons
        </button>
      </aside>
      <section
        className="min-w-0 space-y-4"
        aria-label="Investigation workspace"
      >
        {!preview ? (
          <div className={panel}>
            <label className="font-semibold">
              <span className="flex items-center gap-2 text-emerald-800">
                <Radar size={16} />
                Investigation question
              </span>
              <textarea
                id="axiom-task"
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
                  setSelectedId("");
                  act("/strategist/runs", { task });
                }}
              >
                Run investigation <ArrowRight />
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
            <div
              className="flex flex-wrap gap-2"
              aria-label="Suggested investigations"
            >
              {suggestions.map(([label, question]) => (
                <Button
                  key={label}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTask(question);
                    setMode("runs");
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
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
        {mode === "pairs" && <h3>Memory comparisons</h3>}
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
          selected &&
          [selected].map((r) => (
            <article className={panel} key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                <div className="min-w-0">
                  <p className={small}>Investigation result · {r.status}</p>
                  <h2 className="break-words text-base font-semibold">
                    {r.title}
                  </h2>
                </div>
                {!preview && (
                  <details>
                    <summary className={small}>Rename</summary>
                    <form
                      className="mt-2 flex flex-wrap gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = event.currentTarget;
                        void act(
                          `/strategist/runs/${r.id}`,
                          { title: new FormData(form).get("title") },
                          "PATCH",
                        ).then((ok) => {
                          if (ok)
                            form.closest("details")?.removeAttribute("open");
                        });
                      }}
                    >
                      <input
                        className={input}
                        name="title"
                        aria-label="Investigation title"
                        defaultValue={r.title.slice(0, 180)}
                        maxLength={180}
                        required
                      />
                      <Button size="sm">Save title</Button>
                    </form>
                  </details>
                )}
              </div>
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
                            {
                              value: "approved",
                              label: "Approve recommendation",
                            },
                            {
                              value: "rejected",
                              label: "Reject recommendation",
                            },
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
                <div className="space-y-3">
                  <JobState row={r} />
                  {!preview && r.status === "failed" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTask(r.body.task || r.title)}
                    >
                      Reopen question
                    </Button>
                  )}
                </div>
              )}
            </article>
          ))}
      </section>
      <aside className={panel} aria-label="Investigation details">
        <h3>Investigation details</h3>
        {mode === "pairs" ? (
          <p className={small}>
            Both arms use the same current evidence. The enabled arm retrieves
            project history.
          </p>
        ) : selected ? (
          <>
            <p className="text-xs font-semibold capitalize">
              {selected.status}
            </p>
            <ol className="space-y-2 border-l pl-3 text-xs text-muted-foreground">
              <li>Investigation submitted</li>
              {result?.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
              {!result && selected.status === "running" && (
                <li>Worker is processing the investigation</li>
              )}
            </ol>
            {result && (
              <>
                <details open>
                  <summary>Current evidence ({result.evidence.length})</summary>
                  <ul className="space-y-2 pt-2">
                    {result.evidence.map((item) => (
                      <li key={item.id}>
                        <button
                          className="link text-left"
                          onClick={() => inspect(item.id)}
                        >
                          {item.title} <ArrowUpRight size={12} />
                        </button>
                        <p className={small}>
                          {item.origin} · {item.at.slice(0, 10)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
                <p className={small}>
                  {result.memories.length} past experiences retrieved ·{" "}
                  {result.recommendation.evidenceIds.length} supporting
                  references
                </p>
              </>
            )}
          </>
        ) : (
          <p className={small}>
            Select an investigation to inspect its progress and sources.
          </p>
        )}
      </aside>
    </div>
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
            Run an Axiom investigation, review the evidence and propose a
            measurable change.
          </p>
          <Button onClick={() => go("Axiom")}>
            Open Axiom <ArrowRight />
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
              <button className="link" onClick={() => go("Knowledge")}>
                {events.find((e) => e.source_id === r.id)?.status ===
                "completed"
                  ? "View saved outcome"
                  : "View outcome in Knowledge"}{" "}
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
export function Knowledge({
  data,
  act,
  inspect,
  profile,
}: {
  data: MemoryView;
  act: Act;
  inspect: Inspect;
  profile: Partial<Profile>;
}) {
  const [task, set] = useState(
    "What constraints and experiment outcomes should inform the next decision?",
  );
  return (
    <>
      <section className={panel}>
        <h3>Business context</h3>
        {profile.audience || profile.goals || profile.constraints ? (
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              ["Audience", profile.audience],
              ["Goals", profile.goals],
              ["Constraints", profile.constraints],
            ].map(
              ([name, value]) =>
                value && (
                  <div key={name}>
                    <dt className="text-xs text-muted-foreground">{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
        ) : (
          <p className={small}>
            Add audience, goals, and constraints in Settings to give Axiom
            business context.
          </p>
        )}
      </section>
      <div className={panel + " agent"}>
        <h3 className="flex items-center gap-2">
          <BrainCircuit size={17} className="text-emerald-700" /> Explore past
          decisions
        </h3>
        <label className="block font-medium">
          Question about your history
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
            Find past evidence
          </Button>{" "}
          <Button
            variant="outline"
            disabled={task.trim().length < 3}
            onClick={() => act("/memory/reflect", { task })}
          >
            Summarize findings
          </Button>
        </div>
      </div>
      {data.activity.map((r) => (
        <article key={r.id} className={panel}>
          <strong>{r.title}</strong>
          {r.body.hypothesis ? (
            <p>{r.body.hypothesis}</p>
          ) : (
            <Units units={r.body.units ?? []} inspect={inspect} />
          )}
        </article>
      ))}
      <h3 className="font-semibold">Saved observations and decisions</h3>
      {!data.events.length && (
        <p>
          Confirm business context or record an experiment outcome to build your
          history.
        </p>
      )}
      {data.events
        .filter((e) => e.status === "completed")
        .map((e) => (
          <article key={e.id} className={panel}>
            <p>{e.payload.text}</p>
            <p className={small}>
              {e.payload.category.replaceAll("_", " ")} · {e.payload.origin} ·{" "}
              {new Date(e.payload.at).toLocaleDateString("en-US", {
                timeZone: "UTC",
              })}
            </p>
            <Source id={e.source_id} inspect={inspect} />
          </article>
        ))}
      {data.events.some((event) => event.status !== "completed") && (
        <details className={panel}>
          <summary className="font-medium">Knowledge sync diagnostics</summary>
          {data.events
            .filter((event) => event.status !== "completed")
            .map((event) => (
              <div key={event.id} className="space-y-2 border-t pt-3">
                <p>{event.payload.text}</p>
                <p className={small}>{event.error ?? event.status}</p>
                {event.status === "failed" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => act(`/memory/${event.id}/retry`, {})}
                  >
                    Retry sync
                  </Button>
                )}
              </div>
            ))}
        </details>
      )}
    </>
  );
}
