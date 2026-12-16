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
  Check,
  ChevronRight,
  Columns2,
  FlaskConical,
  History,
  Layers,
  Lightbulb,
  ListChecks,
  Radar,
} from "lucide-react";
import type { Navigate } from "./navigation";
import { Button } from "@/components/ui/button";
import { DashboardSelect } from "./select";
import {
  Card,
  CardHead,
  EmptyState,
  StatStrip,
  StatusPill,
} from "./cards";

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
      <div className="analytics-callout">
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
          Recommendation
        </p>
        <h4 className="mt-1.5 text-[15px] font-semibold tracking-[-.02em]">
          {rec.action}
        </h4>
        <p className="mt-2 text-[13px] leading-relaxed text-[#52606a]">
          {rec.rationale}
        </p>
      </div>
      {r.memory && (
        <div className="analytics-callout analytics-callout-mint space-y-2">
          <h4 className="flex items-center gap-2 text-[12.5px] font-semibold text-emerald-800">
            <BrainCircuit size={15} />
            Historical lessons
          </h4>
          <p className="text-[13px] leading-relaxed text-[#3f5449]">
            {rec.historicalLessons}
          </p>
          <details open={r.memories.length > 0}>
            <summary className="text-xs">Retrieved memories ({r.memories.length})</summary>
            <div className="pt-3">
              <Units units={r.memories} inspect={inspect} />
            </div>
          </details>
        </div>
      )}
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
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
            <dt className="mb-0.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              {k}
            </dt>
            <dd className="text-[13px] text-[#52606a]">{rec[k]}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary className="text-xs">Proposed experiment · {rec.experiment.days} days</summary>
        <div className="pt-3">
          <p className="font-semibold">{rec.experiment.title}</p>
          <p className="mt-1 text-[13px] text-[#52606a]">{rec.experiment.change}</p>
          <p className="mt-1 text-[13px] text-[#52606a]">{rec.experiment.criteria}</p>
        </div>
      </details>
      <details>
        <summary className="text-xs">
          Supporting records ({rec.evidenceIds.length})
        </summary>
        <div className="space-y-2 pt-3">
          {rec.evidenceIds.map((id) => (
            <div key={id}>
              <p className="text-[13px]">
                {r.evidence.find((e) => e.id === id)?.summary ??
                  r.memories.find((m) => m.sourceId === id)?.text ??
                  "Historical source"}
              </p>
              <Source id={id} inspect={inspect} />
            </div>
          ))}
        </div>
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
    <div className="analytics space-y-5">
      {!preview ? (
        <section className="analytics-card analytics-brief">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-emerald-800">
              <Radar size={16} />
              Ask Axiom
            </h3>
            <p>
              Investigate visibility, evidence, and experiments across your
              workspace. Every answer is grounded in captured sources and past
              decisions.
            </p>
            <label className="block">
              <span className="sr-only">Investigation question</span>
              <textarea
                id="axiom-task"
                className={input + " resize-y"}
                rows={initialTask ? 4 : 2}
                maxLength={1000}
                value={task}
                onChange={(e) => setTask(e.target.value)}
              />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2">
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
              className="mt-3 flex flex-wrap items-center gap-2"
              aria-label="Suggested investigations"
            >
              <span className="text-[11px] text-muted-foreground">Try</span>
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
        </section>
      ) : (
        <section className="analytics-card analytics-brief">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-emerald-800">
              <Radar size={16} />
              Investigation preview
            </h3>
            <p>
              These are scripted examples. Open your workspace to run a new
              investigation with live agents.
            </p>
            {initialTask && (
              <p className="mt-2 font-medium text-foreground">
                “{initialTask}”
              </p>
            )}
          </div>
        </section>
      )}

      <StatStrip
        items={[
          {
            label: "Investigations",
            value: runs.length,
            hint: "Saved and running sessions",
            icon: <Radar size={14} />,
          },
          {
            label: "In progress",
            value: pending,
            hint: pending ? "Worker is gathering evidence" : "Nothing queued",
            icon: <History size={14} />,
          },
          {
            label: "Completed",
            value: runs.filter((run) => run.status === "completed").length,
            hint: "Full recommendations ready",
            icon: <Check size={14} />,
          },
          {
            label: "Comparisons",
            value: benchmarks.length,
            hint: "Memory off versus memory on",
            icon: <Columns2 size={14} />,
          },
        ]}
      />

      <div className="analytics-main-grid">
        <Card>
          <CardHead
            title="Investigations"
            description="Open a saved session to review its recommendation"
            aside={
              <div className="flex items-center gap-2">
                <span className="analytics-count">{runs.length} saved</span>
                {!preview && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTask("");
                      setMode("runs");
                      document.getElementById("axiom-task")?.focus();
                    }}
                  >
                    New
                  </Button>
                )}
              </div>
            }
          />
          {runs.length ? (
            <ul className="workspace-list">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    className="workspace-row"
                    aria-pressed={mode === "runs" && selected?.id === run.id}
                    onClick={() => {
                      setSelectedId(run.id);
                      setMode("runs");
                    }}
                  >
                    <span className="workspace-icon">
                      <Radar size={14} />
                    </span>
                    <span className="workspace-row-body">
                      <span className="workspace-row-title">{run.title}</span>
                      <span className="workspace-row-meta">
                        {new Date(run.created_at).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          timeZone: "UTC",
                        })}
                        {" · "}
                        {run.origin}
                      </span>
                    </span>
                    <span className="workspace-row-aside">
                      <StatusPill status={run.status} />
                      <ChevronRight size={14} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Radar size={20} />}
              title="No investigations yet"
              action={
                !preview ? (
                  <Button
                    onClick={() => {
                      setTask("");
                      setMode("runs");
                      document.getElementById("axiom-task")?.focus();
                    }}
                  >
                    Start an investigation <ArrowRight />
                  </Button>
                ) : undefined
              }
            >
              Ask a question above to get a recommendation grounded in your
              captured evidence and project history.
            </EmptyState>
          )}
          <div className="analytics-card-footer flex flex-wrap items-center justify-between gap-2">
            <button
              className="link"
              aria-pressed={mode === "pairs"}
              onClick={() => setMode("pairs")}
            >
              <Columns2 size={15} /> Memory comparisons
            </button>
            {pending > 0 && (
              <span className="text-[11px] text-muted-foreground">
                {pending} in progress
              </span>
            )}
          </div>
        </Card>

        <Card aria-label="Investigation details">
          <CardHead
            title="Investigation details"
            description="Progress, steps and cited sources"
          />
          <div className="analytics-card-body">
            {mode === "pairs" ? (
              <p className={small}>
                Both arms use the same current evidence. The enabled arm
                retrieves project history.
              </p>
            ) : selected ? (
              <>
                <p className="flex items-center gap-2 text-xs font-medium capitalize">
                  <StatusPill status={selected.status} />
                  {selected.origin}
                </p>
                <ol className="space-y-2 border-l border-border pl-3 text-xs text-muted-foreground">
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
                      <summary className="text-xs">
                        Current evidence ({result.evidence.length})
                      </summary>
                      <ul className="space-y-2 pt-3">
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
          </div>
        </Card>
      </div>

      {mode === "pairs" ? (
        benchmarks.length ? (
          <div className="space-y-4">
            {benchmarks.map((r) => (
              <Card key={r.id}>
                <CardHead
                  title={r.title}
                  description={`${r.origin} · ${r.status}`}
                  aside={<StatusPill status={r.status} />}
                />
                <div className="analytics-card-body">
                  {r.status !== "completed" ? (
                    <JobState row={r} />
                  ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                      {(["off", "on"] as const).map((k) => (
                        <section
                          key={k}
                          className={`min-w-0 space-y-3 rounded-lg border p-4 ${
                            k === "on"
                              ? "border-emerald-200 bg-[#f7faf8]"
                              : ""
                          }`}
                        >
                          <h4
                            className={`flex items-center gap-2 text-[13px] font-semibold ${
                              k === "on"
                                ? "text-emerald-700"
                                : "text-muted-foreground"
                            }`}
                          >
                            <BrainCircuit size={16} />
                            Memory {k}
                          </h4>
                          <Answer result={r.body[k]} inspect={inspect} />
                          {!preview && (
                            <details>
                              <summary className="text-xs">
                                Measured results
                              </summary>
                              <div className="pt-2">
                                {Object.entries(
                                  k === "on" ? r.body.onScore : r.body.offScore,
                                ).map(([label, value]) => (
                                  <div
                                    className="flex justify-between gap-2 border-t py-2 text-xs"
                                    key={label}
                                  >
                                    <span className="capitalize text-muted-foreground">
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
                              </div>
                            </details>
                          )}
                        </section>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={<Columns2 size={20} />}
              title="No comparisons yet"
              action={
                !preview ? (
                  <Button
                    disabled={!valid}
                    onClick={() => act("/benchmark", { task })}
                  >
                    Run a comparison <ArrowRight />
                  </Button>
                ) : undefined
              }
            >
              Run a comparison to see how project history changes the
              recommendation.
            </EmptyState>
          </Card>
        )
      ) : selected ? (
        <article className="analytics-card" key={selected.id}>
          <CardHead
            title={<span className="break-words">{selected.title}</span>}
            description={`Investigation result · ${selected.status.replaceAll("_", " ")}`}
            aside={
              !preview ? (
                <details>
                  <summary className="text-[11px] text-muted-foreground">
                    Rename
                  </summary>
                  <form
                    className="mt-2 flex flex-wrap gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      void act(
                        `/strategist/runs/${selected.id}`,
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
                      defaultValue={selected.title.slice(0, 180)}
                      maxLength={180}
                      required
                    />
                    <Button size="sm">Save title</Button>
                  </form>
                </details>
              ) : undefined
            }
          />
          <div className="analytics-card-body">
            {selected.status === "completed" ? (
              <>
                <Answer result={selected.body} inspect={inspect} />
                {!preview && (
                  <div className="space-y-4 border-t pt-4">
                    <Button
                      onClick={() =>
                        act("/experiments", { runId: selected.id })
                      }
                    >
                      <FlaskConical size={14} />
                      Propose experiment
                    </Button>
                    <form
                      className="grid items-center gap-2 md:grid-cols-[auto_minmax(0,1fr)_auto]"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        act(
                          `/strategist/runs/${selected.id}/feedback`,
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
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <JobState row={selected} />
                {!preview && selected.status === "failed" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setTask(selected.body.task || selected.title)
                    }
                  >
                    Reopen question
                  </Button>
                )}
              </div>
            )}
          </div>
        </article>
      ) : null}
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
  const count = (statuses: string[]) =>
    rows.filter((r) => statuses.includes(r.status)).length;
  const active = count(["proposed", "approved", "running", "evaluating"]);
  const advance = {
    proposed: "approved",
    approved: "running",
    running: "evaluating",
  } as Record<string, string>;
  return (
    <div className="analytics space-y-5">
      <StatStrip
        items={[
          {
            label: "Experiments",
            value: rows.length,
            hint: "Across this workspace",
            icon: <FlaskConical size={14} />,
          },
          {
            label: "Active",
            value: active,
            hint: "Proposed, running or evaluating",
            icon: <History size={14} />,
          },
          {
            label: "In evaluation",
            value: count(["running", "evaluating"]),
            hint: "Collecting measured evidence",
            icon: <ListChecks size={14} />,
          },
          {
            label: "Completed",
            value: count(["completed"]),
            hint: "Outcomes saved to Knowledge",
            icon: <Check size={14} />,
          },
        ]}
      />
      {!rows.length ? (
        <Card>
          <EmptyState
            icon={<FlaskConical size={20} />}
            title="Plan your first experiment"
            action={
              <Button onClick={() => go("Axiom")}>
                Open Axiom <ArrowRight />
              </Button>
            }
          >
            Run an Axiom investigation, review the evidence and propose a
            measurable change.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <Card key={r.id} id={r.id}>
              <CardHead
                title={r.title}
                description={`${r.origin} · ${r.body.days} days · ${r.body.targetPage}`}
                aside={<StatusPill status={r.status} />}
              />
              <div className="analytics-card-body">
                {r.body.outcome && (
                  <div className="analytics-callout analytics-callout-mint space-y-1.5">
                    <strong className="text-[13px] capitalize text-emerald-800">
                      {r.body.outcome.simulated ? "Simulated · " : ""}
                      {r.body.outcome.classification}
                    </strong>
                    <p className="text-[13px]">{r.body.outcome.observed}</p>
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
                  <summary className="text-xs">Experiment plan</summary>
                  <dl className="grid gap-4 pt-3 sm:grid-cols-2">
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
                            <dt className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                              {k === "startedAt" ? "Started" : k}
                            </dt>
                            <dd className="mt-0.5 text-[13px] text-[#52606a]">
                              {r.body[k]}
                            </dd>
                          </div>
                        ),
                    )}
                  </dl>
                  <p className={`${small} pt-3`}>Record · {r.id}</p>
                </details>
                {r.status === "evaluating" && (
                  <form
                    className="space-y-2 border-t pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      act(`/experiments/${r.id}/outcome`, {
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                        simulated: demo,
                      });
                    }}
                  >
                    <p className="text-[12.5px] font-medium">
                      Record the outcome
                    </p>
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
                    <Button>
                      Record {demo ? "simulated" : "observed"} outcome
                    </Button>
                  </form>
                )}
              </div>
              {(advance[r.status] || !["cancelled", "completed"].includes(r.status)) && (
                <div className="analytics-card-footer flex flex-wrap items-center gap-2">
                  {advance[r.status] && (
                    <Button
                      onClick={() =>
                        act(
                          `/experiments/${r.id}`,
                          { status: advance[r.status] },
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
                        act(
                          `/experiments/${r.id}`,
                          { status: "cancelled" },
                          "PATCH",
                        )
                      }
                    >
                      Cancel experiment
                    </Button>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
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
  const saved = data.events.filter((e) => e.status === "completed");
  const pending = data.events.filter((e) => e.status !== "completed");
  const categories = new Set(saved.map((e) => e.payload.category)).size;
  const context = [profile.audience, profile.goals, profile.constraints].filter(
    Boolean,
  ).length;
  return (
    <div className="analytics space-y-5">
      <StatStrip
        items={[
          {
            label: "Saved memories",
            value: saved.length,
            hint: "Observations and decisions",
            icon: <BrainCircuit size={14} />,
          },
          {
            label: "Pending sync",
            value: pending.length,
            hint: pending.length ? "Awaiting the memory bank" : "All caught up",
            icon: <History size={14} />,
          },
          {
            label: "Categories",
            value: categories,
            hint: "Distinct memory types",
            icon: <Layers size={14} />,
          },
          {
            label: "Context fields",
            value: `${context}/3`,
            hint: "Audience, goals and constraints",
            icon: <ListChecks size={14} />,
          },
        ]}
      />

      <Card>
        <CardHead
          title="Business context"
          description="What Axiom knows about your goals and constraints"
          aside={<span className="analytics-count">{context}/3 filled</span>}
        />
        <div className="analytics-card-body">
          {context ? (
            <dl className="grid gap-4 sm:grid-cols-3">
              {[
                ["Audience", profile.audience],
                ["Goals", profile.goals],
                ["Constraints", profile.constraints],
              ].map(
                ([name, value]) =>
                  value && (
                    <div key={name}>
                      <dt className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                        {name}
                      </dt>
                      <dd className="mt-0.5 text-[13px] text-[#52606a]">
                        {value}
                      </dd>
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
        </div>
      </Card>

      <Card className="analytics-brief">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-emerald-800">
            <BrainCircuit size={16} />
            Explore past decisions
          </h3>
          <p>Search project history and summarize what it has learned.</p>
          <label className="block">
            <span className="sr-only">Question about your history</span>
            <input
              className={input}
              value={task}
              maxLength={1000}
              onChange={(e) => set(e.target.value)}
              placeholder="What constraints and experiment outcomes should inform the next decision?"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              disabled={task.trim().length < 3}
              onClick={() => act("/memory/recall", { task })}
            >
              Find past evidence
            </Button>
            <Button
              variant="outline"
              disabled={task.trim().length < 3}
              onClick={() => act("/memory/reflect", { task })}
            >
              Summarize findings
            </Button>
          </div>
        </div>
      </Card>

      {data.activity.map((r) => (
        <Card key={r.id}>
          <CardHead title={r.title} description="Memory response" />
          <div className="analytics-card-body">
            {r.body.hypothesis ? (
              <p className="text-[13px]">{r.body.hypothesis}</p>
            ) : (
              <Units units={r.body.units ?? []} inspect={inspect} />
            )}
          </div>
        </Card>
      ))}

      <Card>
        <CardHead
          title="Saved observations and decisions"
          description="Confirmed context and experiment outcomes"
          aside={<span className="analytics-count">{saved.length} saved</span>}
        />
        {saved.length ? (
          <ul className="workspace-list">
            {saved.map((e) => (
              <li key={e.id} className="space-y-1.5 px-5 py-4">
                <p className="text-[13px]">{e.payload.text}</p>
                <p className={small}>
                  {e.payload.category.replaceAll("_", " ")} ·{" "}
                  {e.payload.origin} ·{" "}
                  {new Date(e.payload.at).toLocaleDateString("en-US", {
                    timeZone: "UTC",
                  })}
                </p>
                <Source id={e.source_id} inspect={inspect} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Lightbulb size={20} />} title="No memory yet">
            Confirm business context or record an experiment outcome to build
            your history.
          </EmptyState>
        )}
      </Card>

      {pending.length > 0 && (
        <Card>
          <CardHead
            title="Knowledge sync diagnostics"
            description="Entries still being written to the memory bank"
            aside={<span className="analytics-count">{pending.length}</span>}
          />
          <div className="analytics-card-body space-y-3">
            {pending.map((event) => (
              <div
                key={event.id}
                className="space-y-2 rounded-lg border bg-[#fafbfc] p-3"
              >
                <p className="text-[13px]">{event.payload.text}</p>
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
          </div>
        </Card>
      )}
    </div>
  );
}
