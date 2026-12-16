import { useRef, useState } from "react";
import { BrainCircuit, CheckCircle2, CircleAlert } from "lucide-react";
import type { StrategyResult } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { dateLabel, humanize, type Benchmark } from "./model";

type ScoreCard = {
  historicalSourceRecall?: number | null;
  historicalCitationAccuracy?: number | null;
  evidenceValidity?: number | null;
  metadataRepeatFlag?: boolean;
  redesignFlag?: boolean;
  latencyMs?: number;
};

function fmtPct(v: unknown) {
  return typeof v === "number" ? `${Math.round(v * 100)}%` : null;
}

function ScoreBadges({
  score,
  memoriesCount,
  enabled,
}: {
  score?: ScoreCard;
  memoriesCount: number;
  enabled: boolean;
}) {
  const repeatedMetadata = Boolean(score?.metadataRepeatFlag);
  const repeatedRedesign = Boolean(score?.redesignFlag);
  const recallPct = fmtPct(score?.historicalSourceRecall);
  const citePct = fmtPct(score?.historicalCitationAccuracy);
  const validityPct = fmtPct(score?.evidenceValidity);

  return (
    <div className="ax-pill-row">
      <span
        className={`ax-pill ${
          enabled && memoriesCount > 0 ? "ax-pill-ok" : "ax-pill-neutral"
        }`}
      >
        <BrainCircuit size={11} />
        {memoriesCount} {memoriesCount === 1 ? "memory" : "memories"} recalled
      </span>
      {repeatedMetadata && (
        <span className="ax-pill ax-pill-bad">
          <CircleAlert size={11} /> Repeated failed metadata tactic
        </span>
      )}
      {repeatedRedesign && (
        <span className="ax-pill ax-pill-bad">
          <CircleAlert size={11} /> Violated redesign rejection
        </span>
      )}
      {enabled && !repeatedMetadata && !repeatedRedesign && memoriesCount > 0 && (
        <span className="ax-pill ax-pill-ok">
          <CheckCircle2 size={11} /> Respects past outcomes
        </span>
      )}
      {recallPct && (
        <span className="ax-pill ax-pill-ok">Source recall: {recallPct}</span>
      )}
      {citePct && (
        <span className="ax-pill ax-pill-ok">Memory cited: {citePct}</span>
      )}
      {validityPct && (
        <span className="ax-pill ax-pill-neutral">
          Valid citations: {validityPct}
        </span>
      )}
    </div>
  );
}

function Arm({
  title,
  result,
  score,
  enabled,
  source,
}: {
  title: string;
  result: StrategyResult;
  score?: ScoreCard;
  enabled: boolean;
  source: (id: string) => void;
}) {
  const r = result.recommendation;
  return (
    <section
      className={`ax-inspector-item ax-arm ${enabled ? "ax-arm-on" : ""}`}
    >
      <div className="ax-bank-row-head">
        <p className="ax-overline">{title}</p>
        <small className="ax-muted">
          {(result.latencyMs / 1000).toFixed(1)}s
        </small>
      </div>
      <ScoreBadges
        score={score}
        memoriesCount={result.memories.length}
        enabled={enabled}
      />
      <h3>{r.action}</h3>
      <p>{r.rationale}</p>
      <div className="ax-annotation">
        <strong>Historical context</strong>
        <p>{r.historicalLessons}</p>
        {result.memories.length > 0 ? (
          <details>
            <summary>
              {result.memories.length} retrieved{" "}
              {result.memories.length === 1 ? "experience" : "experiences"} from
              Hindsight
            </summary>
            {result.memories.slice(0, 4).map((m) => (
              <blockquote key={m.id} className="ax-small">
                <strong>
                  {humanize(m.category)}
                  {m.at ? ` · ${dateLabel(m.at)}` : ""}:
                </strong>{" "}
                {m.text}
              </blockquote>
            ))}
          </details>
        ) : (
          <small>0 retrieved experiences</small>
        )}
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
      "Which action should we prioritize next within our budget?",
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

  const offScore = row?.body.offScore as ScoreCard | undefined;
  const onScore = row?.body.onScore as ScoreCard | undefined;
  const memoryChangedAction =
    row?.status === "completed" &&
    row.body.off &&
    row.body.on &&
    row.body.off.recommendation.action.trim().toLowerCase() !==
      row.body.on.recommendation.action.trim().toLowerCase();

  return (
    <div className="ax-inspector-stack">
      <p>
        {run
          ? "Both runs receive the exact same current observations and model. Only the Memory ON arm can recall verified project experience from Hindsight."
          : "Compare recommendations for the same observations with and without Hindsight memory."}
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
            <>
              <div className="ax-compare-banner">
                <strong>Hindsight impact summary</strong>
                <div className="ax-pill-row">
                  <span className="ax-pill ax-pill-neutral">
                    Identical evidence snapshot ({row.body.on.evidence.length}{" "}
                    sources)
                  </span>
                  <span className="ax-pill ax-pill-ok">
                    +{row.body.on.memories.length} Hindsight{" "}
                    {row.body.on.memories.length === 1
                      ? "experience"
                      : "experiences"}{" "}
                    recalled
                  </span>
                  {memoryChangedAction && (
                    <span className="ax-pill ax-pill-ok">
                      <CheckCircle2 size={11} /> Recommendation adapted by memory
                    </span>
                  )}
                  {(offScore?.metadataRepeatFlag && !onScore?.metadataRepeatFlag) ||
                  (offScore?.redesignFlag && !onScore?.redesignFlag) ? (
                    <span className="ax-pill ax-pill-ok">
                      <CheckCircle2 size={11} /> Prevented repeating a past
                      mistake
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="ax-arms">
                <Arm
                  title="Memory OFF (Stateless baseline)"
                  result={row.body.off}
                  score={offScore}
                  enabled={false}
                  source={source}
                />
                <Arm
                  title="Memory ON (Hindsight-powered)"
                  result={row.body.on}
                  score={onScore}
                  enabled={true}
                  source={source}
                />
              </div>
            </>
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
          No recorded comparisons in this workspace yet. Run one above to see
          Memory OFF vs. Memory ON side by side.
        </p>
      )}
    </div>
  );
}
