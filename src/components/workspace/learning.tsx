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
import { Button } from "@/components/ui/button";

export type Act = (path: string, payload: unknown, method?: string) => void;
export const panel =
  "min-w-0 space-y-3 rounded-xl border border-border bg-card p-5";
export const input =
  "block w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
export const small = "text-sm text-muted-foreground";
export function ProfileForm({
  p,
  act,
  draft,
}: {
  p: Project;
  act: Act;
  draft: boolean;
}) {
  return (
    <details open={draft || undefined} className={panel}>
      <summary className="cursor-pointer font-semibold">
        Confirm business context
      </summary>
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
    </details>
  );
}
export function Units({ units }: { units: MemoryUnit[] }) {
  return (
    <ul className="space-y-2">
      {units.map((u) => (
        <li className="border-l-2 border-primary pl-3" key={u.id}>
          {u.text}
          <div className={small}>
            {u.category} · {u.origin} · source {u.sourceId}
            {u.score !== undefined ? ` · relevance ${u.score.toFixed(3)}` : ""}
          </div>
        </li>
      ))}
    </ul>
  );
}
export function Answer({ result: r }: { result: StrategyResult }) {
  return (
    <div className="space-y-3">
      <h3 className="text-xl font-semibold">{r.recommendation.action}</h3>
      <p>{r.recommendation.rationale}</p>
      {(
        [
          "observations",
          "historicalLessons",
          "effort",
          "uncertainty",
          "alternatives",
          "measurement",
        ] as const
      ).map((k) => (
        <p key={k}>
          <strong className="capitalize">
            {k === "historicalLessons" ? "Historical lessons" : k}:
          </strong>{" "}
          {r.recommendation[k]}
        </p>
      ))}
      <p className={small}>
        {r.provider} · {r.model} · {(r.latencyMs / 1000).toFixed(1)}s ·{" "}
        {r.steps.join(" → ")}
      </p>
      <details>
        <summary>
          Supporting records ({r.recommendation.evidenceIds.length})
        </summary>
        {r.recommendation.evidenceIds.map((id) => (
          <p className={small} key={id}>
            {r.evidence.find((e) => e.id === id)?.summary ??
              "Historical source"}{" "}
            · {id}
          </p>
        ))}
      </details>
      <details open>
        <summary>Retrieved memories ({r.memories.length})</summary>
        <Units units={r.memories} />
      </details>
    </div>
  );
}
export function Strategy({
  runs,
  act,
  benchmarks,
}: {
  runs: Entry<StrategyResult>[];
  act: Act;
  benchmarks: Snapshot["benchmarks"];
}) {
  const [task, setTask] = useState(
    "What search experiment should we prioritize next?",
  );
  return (
    <>
      <div className={panel}>
        <label>
          Investigation
          <textarea
            className={input}
            value={task}
            onChange={(e) => setTask(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => act("/strategist/runs", { task })}>
            Start fresh session
          </Button>
          <Button variant="outline" onClick={() => act("/benchmark", { task })}>
            Compare memory off / on
          </Button>
        </div>
      </div>
      {benchmarks.map((r) => (
        <details key={r.id} className={panel} open>
          <summary>
            Paired evaluation · {r.title} · {r.status}
          </summary>
          {r.status !== "completed" ? (
            <JobState row={r} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {(["off", "on"] as const).map((mode) => (
                <section key={mode} className={panel}>
                  <h3 className="font-semibold text-primary">Memory {mode}</h3>
                  <Answer result={r.body[mode]} />
                  <details>
                    <summary>Measured results</summary>
                    <pre className="overflow-x-auto text-xs">
                      {JSON.stringify(
                        r.body[mode === "on" ? "onScore" : "offScore"],
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </section>
              ))}
            </div>
          )}
        </details>
      ))}
      {runs.map((r) => (
        <article className={panel} key={r.id}>
          <p className={small}>
            {r.title} · {r.origin} · {r.status}
          </p>
          {r.status === "completed" ? (
            <>
              <Answer result={r.body} />
              <Button onClick={() => act("/experiments", { runId: r.id })}>
                Propose experiment
              </Button>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  act(
                    `/strategist/runs/${r.id}/feedback`,
                    Object.fromEntries(f),
                  );
                }}
              >
                <select
                  name="decision"
                  aria-label="Recommendation decision"
                  className={input}
                >
                  <option value="approved">Approve recommendation</option>
                  <option value="rejected">Reject recommendation</option>
                </select>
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
          ) : (
            <JobState row={r} />
          )}
        </article>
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
}: {
  rows: Entry<Experiment>[];
  events: SyncEvent[];
  act: Act;
  demo: boolean;
}) {
  return (
    <>
      {!rows.length && (
        <p>Start a strategist session and propose its experiment here.</p>
      )}
      {rows.map((r) => (
        <article className={panel} key={r.id} id={r.id}>
          <p className={small}>
            {r.origin} · {r.status} · {r.id}
          </p>
          <h3 className="text-xl font-semibold">{r.title}</h3>
          {(
            [
              "hypothesis",
              "targetPage",
              "change",
              "baseline",
              "direction",
              "criteria",
              "days",
              "startedAt",
            ] as const
          ).map(
            (k) =>
              r.body[k] && (
                <p key={k}>
                  <strong>{k}:</strong> {r.body[k]}
                </p>
              ),
          )}
          {r.body.outcome && (
            <p>
              <strong>{r.body.outcome.classification}:</strong>{" "}
              {r.body.outcome.observed} · Confounders:{" "}
              {r.body.outcome.confounders}
              <span className={"block " + small}>
                Hindsight outcome sync:{" "}
                {events.find((e) => e.source_id === r.id)?.status ??
                  "No event in recent ledger"}
              </span>
            </p>
          )}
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
              <select
                aria-label="Outcome"
                className={input}
                name="classification"
              >
                {["promising", "unsuccessful", "inconclusive"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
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
export function Memory({ data, act }: { data: MemoryView; act: Act }) {
  const [task, set] = useState(
    "What constraints and experiment outcomes should inform the next decision?",
  );
  return (
    <>
      <div className={panel}>
        <p className={small}>Bank · {data.bank}</p>
        <label>
          Memory question
          <input
            className={input}
            value={task}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <Button onClick={() => act("/memory/recall", { task })}>
          Recall sources
        </Button>{" "}
        <Button
          variant="outline"
          onClick={() => act("/memory/reflect", { task })}
        >
          Reflect on history
        </Button>
      </div>
      {data.activity.map((r) => (
        <article key={r.id} className={panel}>
          <strong>{r.title}</strong>
          {r.body.hypothesis ? (
            <p>Reflection hypothesis: {r.body.hypothesis}</p>
          ) : (
            <Units units={r.body.units ?? []} />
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
            {e.payload.category} · {e.payload.origin} · {e.payload.at} · Source:{" "}
            {e.source_id}
          </p>
          <strong>
            {e.status === "completed" ? "Ingestion confirmed" : e.status}
          </strong>{" "}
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
