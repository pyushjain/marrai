import { useRef, useState } from "react";
import type { StrategyResult } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { dateLabel, humanize, type Benchmark } from "./model";

function Arm({
  title,
  result,
  source,
}: {
  title: string;
  result: StrategyResult;
  source: (id: string) => void;
}) {
  const r = result.recommendation;
  return (
    <section className="ax-inspector-item ax-arm">
      <p className="ax-overline">{title}</p>
      <h3>{r.action}</h3>
      <p>{r.rationale}</p>
      <div className="ax-annotation">
        <strong>Historical context</strong>
        <p>{r.historicalLessons}</p>
        <small>
          {result.memories.length} retrieved{" "}
          {result.memories.length === 1 ? "experience" : "experiences"}
        </small>
      </div>
      <p className="ax-muted">{r.uncertainty}</p>
      <details>
        <summary>Sources and test plan</summary>
        <p>{r.observations}</p>
        <p>{r.measurement}</p>
        {r.evidenceIds.map((id) => (
          <Button
            key={id}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => source(id)}
          >
            {result.evidence.find((e) => e.id === id)?.title ??
              (result.memories.some((m) => m.sourceId === id)
                ? "Historical source"
                : "Source record")}
          </Button>
        ))}
      </details>
    </section>
  );
}

export function MemoryComparison({
  rows,
  initialTask,
  run,
  source,
}: {
  rows: Benchmark[];
  initialTask: string;
  run?: (task: string) => Promise<Benchmark>;
  source: (id: string) => void;
}) {
  const [task, setTask] = useState(
    initialTask ||
      "Which experiment should we prioritize next within our budget?",
  );
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const row = rows.find((b) => b.id === id) ?? rows[0];
  async function submit() {
    if (!run || task.trim().length < 3 || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      setId((await run(task.trim())).id);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Comparison could not be queued.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="ax-inspector-stack">
      <p>
        {run
          ? "Both runs receive the same current observations. Only the memory-enabled run can recall relevant project experience. Compare the recommendations and the evidence each one cites."
          : "This fictional example illustrates how the same observations can lead to different recommendations when past experience is available."}
      </p>
      {run && (
        <form
          className="ax-inspector-item"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label>
            Comparison question
            <textarea
              className="ax-input"
              value={task}
              maxLength={1000}
              rows={2}
              onChange={(e) => setTask(e.target.value)}
            />
          </label>
          <Button
            type="submit"
            size="sm"
            disabled={busy || task.trim().length < 3}
          >
            {busy ? "Preparing comparison…" : "Run comparison"}
          </Button>
          {error && (
            <p className="ax-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
      {row ? (
        <>
          {rows.length > 1 && (
            <label>
              Recorded comparisons
              <select
                className="ax-input"
                value={row.id}
                onChange={(e) => setId(e.target.value)}
              >
                {rows.map((b) => (
                  <option value={b.id} key={b.id}>
                    {dateLabel(b.observed_at)} · {b.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            <p className="ax-overline">
              {humanize(row.status)} · {dateLabel(row.observed_at)}
            </p>
            <h3>{row.title}</h3>
          </div>
          {row.status === "completed" && row.body.off && row.body.on ? (
            <div className="ax-arms">
              <Arm title="Memory off" result={row.body.off} source={source} />
              <Arm title="Memory on" result={row.body.on} source={source} />
            </div>
          ) : (
            <p role="status" className="ax-note">
              {row.status === "failed"
                ? "This comparison did not finish. You can submit it again."
                : "Results will appear when both runs finish."}
            </p>
          )}
        </>
      ) : (
        <p className="ax-empty-inline">
          No recorded comparisons in this workspace.
        </p>
      )}
    </div>
  );
}
