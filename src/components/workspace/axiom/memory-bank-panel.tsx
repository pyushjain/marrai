import { useState } from "react";
import type {
  BankLive,
  Entry,
  MemoryUnit,
  MemoryView,
} from "@marrai/contracts";
import type { RequestApi } from "../client";
import { MemoryCards } from "./memory-activity";
import { MemoryComparison } from "./memory-comparison";
import { AxiomMarkdown } from "./axiom-markdown";
import { dateLabel, humanize, type Benchmark } from "./model";

const tabs = [
  "Experiences & Facts",
  "Reflect & Mental Models",
  "Live Recall Tester",
  "Compare OFF vs. ON",
];
const filters = [
  "All",
  "Experiences",
  "Observations",
  "World Facts",
  "Constraints & Decisions",
];
const queries = [
  "What worked, what failed, and what constraints apply?",
  "Where are we losing citations to HubSpot?",
  "What tactics must we never repeat?",
];
const metrics = {
  experience: "Experiences",
  world: "World Facts",
  observation: "Observations",
  mentalModels: "Mental Models",
} as const;

function Console({
  reflect,
  request,
  inspect,
}: {
  reflect: boolean;
  request: RequestApi;
  inspect: (id: string) => void;
}) {
  const [task, setTask] = useState(queries[0]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<{
    units?: MemoryUnit[];
    hypothesis?: string;
    ms: number;
    title: string;
  }>();
  async function handleRun(query: string) {
    if (busy) return;
    setTask(query);
    setBusy(true);
    setError("");
    setResult(undefined);

    try {
      const row = await request<
        Entry<{ units?: MemoryUnit[]; hypothesis?: string; durationMs: number }>
      >(reflect ? "/memory/reflect" : "/memory/recall", "POST", {
        task: query,
      });
      setResult({
        ...row.body,
        title: row.title,
        ms: row.body.durationMs,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="hs-list">
      <h3>{reflect ? "Hindsight Reflect" : "Test live recall"}</h3>
      {reflect ? (
        <div className="hs-filters">
          {queries.map((q) => (
            <button key={q} disabled={busy} onClick={() => void handleRun(q)}>
              {q}
            </button>
          ))}
        </div>
      ) : (
        <p>
          Inspect returned memories from TEMPR search across semantic, keyword,
          graph and temporal signals.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleRun(task);
        }}
      >
        <textarea
          aria-label={reflect ? "Reflection question" : "Recall query"}
          maxLength={1000}
          value={task}
          onChange={(e) => setTask(e.target.value)}
        />
        <button
          className="hs-primary"
          disabled={busy || task.trim().length < 3}
        >
          {busy
            ? "Running…"
            : reflect
              ? "Run Hindsight Reflect"
              : "Run live recall"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <small>
            {result.title} · {result.ms.toLocaleString()} ms on server
          </small>
          {result.hypothesis && <AxiomMarkdown text={result.hypothesis} />}
          {result.units && (
            <>
              <b>{result.units.length} matching memories</b>
              <MemoryCards units={result.units} inspect={inspect} />
            </>
          )}
        </>
      )}
    </section>
  );
}

function AddExperience({
  request,
  refresh,
}: {
  request: RequestApi;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="hs-card">
      <summary>＋ Add Experience / Constraint</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const form = e.currentTarget,
            values = Object.fromEntries(new FormData(form));
          if (!values.outcome) delete values.outcome;
          setBusy(true);
          setMessage("");
          try {
            const result = await request<{
              receipt: { confirmedAt: string } | null;
              factType?: string;
            }>("/memory/experiences", "POST", values);
            setMessage(
              result.receipt?.confirmedAt
                ? result.factType === "experience"
                  ? "Ingested into Hindsight Experience Network"
                  : "Ingested into Hindsight · Experience classification unconfirmed."
                : "Retention queued · Check the ledger for confirmation.",
            );
            form.reset();
            refresh();
          } catch (e) {
            setMessage(
              e instanceof Error ? e.message : "Unable to save experience.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          aria-label="Experience title"
          name="title"
          placeholder="Title"
          required
          maxLength={180}
        />
        <select aria-label="Category" name="category">
          {["decision", "constraint", "learned_insight", "user_feedback"].map(
            (c) => (
              <option key={c} value={c}>
                {humanize(c)}
              </option>
            ),
          )}
        </select>
        <select aria-label="Outcome" name="outcome">
          <option value="">No outcome recorded</option>
          <option value="worked">Worked</option>
          <option value="failed">Failed</option>
        </select>
        <textarea
          name="text"
          aria-label="Experience"
          placeholder="What did you try, decide or learn?"
          maxLength={5000}
          required
        />
        <button disabled={busy} className="hs-primary">
          {busy ? "Retaining…" : "Save experience"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}

export function MemoryStudio({
  live,
  offline,
  memory,
  request,
  inspect,
  refresh,
  benchmarks,
  compare,
  task,
}: {
  live?: BankLive;
  offline: boolean;
  memory: MemoryView;
  request: RequestApi;
  inspect: (id: string) => void;
  refresh: () => void;
  benchmarks: Benchmark[];
  compare: boolean;
  task: string;
}) {
  const [retryError, setRetryError] = useState("");
  const [tab, setTab] = useState(compare ? 3 : 0),
    [filter, setFilter] = useState(0);
  const units =
    live?.units.filter(
      (m) =>
        !filter ||
        (filter === 4
          ? ["constraint", "decision"].includes(m.category)
          : m.factType === ["", "experience", "observation", "world"][filter]),
    ) ?? [];
  return (
    <div className="hs-studio hs-list">
      <div className="hs-line">
        <span className="hs-status" data-online={live?.connected}>
          {live?.connected
            ? "Connected"
            : live || offline
              ? "Bank unavailable"
              : "Checking connection…"}
        </span>
        <button className="hs-link" onClick={refresh}>
          Refresh
        </button>
      </div>
      <div className="hs-kpis">
        {Object.entries(metrics).map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <strong>{live?.counts[key as keyof typeof metrics] ?? "—"}</strong>
          </div>
        ))}
      </div>
      <nav className="hs-tabs" aria-label="Memory Studio">
        {tabs.map((name, i) => (
          <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </nav>
      <div hidden={tab !== 0}>
        <div className="hs-list">
          <AddExperience request={request} refresh={refresh} />
          <div className="hs-filters">
            {filters.map((name, i) => (
              <button
                key={name}
                aria-pressed={i === filter}
                onClick={() => setFilter(i)}
              >
                {name}
              </button>
            ))}
          </div>
          {live?.connected && (
            <small>
              {units.length} shown · Up to 60 recent items per network
            </small>
          )}
          <MemoryCards units={units} inspect={inspect} />
        </div>
      </div>
      <div hidden={tab !== 1}>
        <div className="hs-list">
          <Console reflect request={request} inspect={inspect} />
          <h3>Learned mental models</h3>
          {live?.models.map((m) => (
            <article className="hs-card" key={m.id}>
              <strong>{m.name}</strong>
              {m.last_refreshed_at && (
                <small> · {dateLabel(m.last_refreshed_at)}</small>
              )}
              {m.content ? (
                <AxiomMarkdown text={m.content} />
              ) : (
                <p>No synthesis returned yet.</p>
              )}
            </article>
          ))}
          {!live?.models.length && (
            <p>
              {live?.counts.mentalModels === 0
                ? "No models in this bank."
                : "Models unavailable."}
            </p>
          )}
          <h3>Active directives</h3>
          {live?.directives
            .filter((d) => d.is_active !== false)
            .map((d) => (
              <article className="hs-card" key={d.id}>
                <strong>{d.name}</strong>
                <p>{d.content}</p>
              </article>
            ))}
          {!live?.directives.length && (
            <p>
              {live?.counts.directives === 0
                ? "No directives configured."
                : "Directives unavailable."}
            </p>
          )}
          {memory.activity
            .filter((a) => a.body.hypothesis)
            .map((a) => (
              <details key={a.id}>
                <summary>{a.title}</summary>
                <AxiomMarkdown text={a.body.hypothesis!} />
              </details>
            ))}
        </div>
      </div>
      <div hidden={tab !== 2}>
        <Console reflect={false} request={request} inspect={inspect} />
      </div>
      <div hidden={tab !== 3}>
        <MemoryComparison
          request={request}
          benchmarks={benchmarks}
          inspect={inspect}
          initial={task}
        />
      </div>
      <details>
        <summary>Retain ledger</summary>
        {retryError && <p role="alert">{retryError}</p>}
        {memory.events.map((e) => (
          <div className="hs-card" key={e.id}>
            <header>
              {humanize(e.payload.category)} · {e.status}{" "}
              {e.result?.confirmedAt && dateLabel(e.result.confirmedAt)}
            </header>
            <p>{e.payload.text}</p>
            <button className="hs-link" onClick={() => inspect(e.source_id)}>
              View source ↗
            </button>
            {e.status === "failed" && (
              <>
                <p>{e.error}</p>
                <button
                  className="hs-link"
                  onClick={() =>
                    void request("/memory/" + e.id + "/retry", "POST", {})
                      .then(refresh)
                      .catch(() => setRetryError("Unable to retry retention."))
                  }
                >
                  Retry retention
                </button>
              </>
            )}
          </div>
        ))}
      </details>
      <details>
        <summary>Diagnostics</summary>
        <code>{memory.bank}</code>
        <pre>
          {JSON.stringify(
            {
              checkedAt: live?.checkedAt,
              directives: live?.counts.directives,
              ...live?.stats,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  );
}
