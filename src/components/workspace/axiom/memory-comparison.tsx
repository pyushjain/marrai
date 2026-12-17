import { useRef, useState } from "react";
import type { StrategyResult } from "@marrai/contracts";
import type { RequestApi } from "../client";
import type { Benchmark } from "./model";
import { TurnComparisonView } from "./turn-comparison";

function arm(r: StrategyResult) {
  const a = r.recommendation;
  return {
    answer: [
      a.action,
      a.rationale,
      a.observations,
      a.historicalLessons,
      a.effort,
      a.alternatives,
      a.measurement,
      a.uncertainty,
    ].join("\n\n"),
    memoryEnabled: r.memory,
    latencyMs: r.latencyMs,
    evidenceCount: r.evidence.length,
    memoriesUsed: r.memories.length,
  };
}
export function MemoryComparison({
  request,
  benchmarks,
  inspect,
  initial,
}: {
  request: RequestApi;
  benchmarks: Benchmark[];
  inspect: (id: string) => void;
  initial: string;
}) {
  const [task, setTask] = useState(
    initial ||
      "What should we prioritize next within our current team and budget constraints?",
  );
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Benchmark>();
  const history = benchmarks.filter(
    (b) => b.status === "completed" && b.body.on && b.body.off,
  );
  const row = selected ?? history[0];
  async function run() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      setSelected(
        await request<Benchmark>("/benchmark", "POST", { task: task.trim() }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Comparison failed.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <section className="hs-list">
      <h3>Controlled memory comparison</h3>
      <p>
        Both runs use the same workspace evidence. Only the second retrieves
        Hindsight memory.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <textarea
          aria-label="Comparison question"
          value={task}
          onChange={(e) => setTask(e.target.value)}
          maxLength={1000}
          required
          minLength={3}
        />
        <button
          className="hs-primary"
          disabled={busy || task.trim().length < 3}
        >
          {busy ? "Comparing…" : "Compare OFF vs. ON"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!busy && row && (
        <>
          <h4>{row.title}</h4>
          <TurnComparisonView
            onRetry={run}
            onInspectSource={inspect}
            units={row.body.on.memories}
            comparison={{
              id: row.id,
              createdAt: row.created_at,
              question: row.title,
              status: "completed",
              withoutMemory: arm(row.body.off),
              withMemory: arm(row.body.on),
              diff: row.body.diff,
            }}
          />
        </>
      )}
      {history.length > 1 && (
        <details>
          <summary>Recent comparisons</summary>
          {history.map((b) => (
            <button
              className="hs-link"
              key={b.id}
              onClick={() => {
                setSelected(b);
                setTask(b.title);
              }}
            >
              {b.title}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
