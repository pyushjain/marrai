import { useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  CheckCircle2,
  CircleAlert,
  Clock3,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { Entry, MemoryUnit, MemoryView } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import type { RequestApi } from "../client";
import { recordLabel } from "../record-details";
import { dateLabel, humanize } from "./model";

export function MemoryBankPanel({
  memory,
  request,
  source,
  compare,
}: {
  memory?: MemoryView;
  request?: RequestApi;
  source: (id: string) => void;
  compare: () => void;
}) {
  const [question, setQuestion] = useState(
    "Synthesize what worked, what failed, and our current confirmed constraints.",
  );
  const [reflecting, setReflecting] = useState(false);
  const [retryingId, setRetryingId] = useState("");
  const [error, setError] = useState("");
  const [latestReflection, setLatestReflection] = useState<
    Entry<{ hypothesis?: string; units?: MemoryUnit[] }> | undefined
  >();

  if (!memory) {
    return (
      <p className="ax-empty-inline">
        Hindsight memory bank metadata is not loaded for this workspace yet.
      </p>
    );
  }

  const confirmed = memory.events.filter((e) => e.status === "completed");
  const pending = memory.events.filter((e) =>
    ["queued", "running"].includes(e.status),
  );
  const failed = memory.events.filter((e) => e.status === "failed");
  const reflections = [
    ...(latestReflection ? [latestReflection] : []),
    ...memory.activity.filter(
      (a) => Boolean(a.body.hypothesis) && a.id !== latestReflection?.id,
    ),
  ];

  async function runReflect() {
    const trimmed = question.trim();
    if (!request || trimmed.length < 3 || reflecting) return;
    setReflecting(true);
    setError("");
    try {
      const entry = await request<
        Entry<{ hypothesis?: string; units?: MemoryUnit[] }>
      >("/memory/reflect", "POST", { task: trimmed });
      setLatestReflection(entry);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not run Hindsight reflection.",
      );
    } finally {
      setReflecting(false);
    }
  }

  async function retryEvent(id: string) {
    if (!request || retryingId) return;
    setRetryingId(id);
    setError("");
    try {
      await request(`/memory/${id}/retry`, "POST", {});
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not retry memory ingestion.",
      );
    } finally {
      setRetryingId("");
    }
  }

  return (
    <div className="ax-inspector-stack">
      <div className="ax-memory-intro">
        <BrainCircuit size={20} />
        <div>
          <h3>Hindsight persistent bank</h3>
          <p className="ax-small ax-muted">
            Bank ID: <code>{memory.bank}</code>
          </p>
        </div>
      </div>

      <div className="ax-bank-stats">
        <div>
          <span>Confirmed</span>
          <strong>{confirmed.length}</strong>
        </div>
        <div>
          <span>Syncing</span>
          <strong>{pending.length}</strong>
        </div>
        <div>
          <span>Failed</span>
          <strong>{failed.length}</strong>
        </div>
        <div>
          <span>Reflections</span>
          <strong>{reflections.length}</strong>
        </div>
      </div>

      <section className="ax-inspector-item">
        <p className="ax-overline ax-inline-heading">
          <Sparkles size={12} />
          Hindsight Reflect · Learned mental model
        </p>
        {request && (
          <form
            className="ax-inspector-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void runReflect();
            }}
          >
            <textarea
              className="ax-input"
              aria-label="Reflection question"
              rows={2}
              maxLength={1000}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <div className="ax-action-buttons">
              <Button
                type="submit"
                size="sm"
                disabled={reflecting || question.trim().length < 3}
              >
                <Sparkles size={13} />
                {reflecting
                  ? "Reflecting with Hindsight…"
                  : "Run Hindsight Reflect"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={compare}
              >
                Compare memory off / on
              </Button>
            </div>
          </form>
        )}
        {error && (
          <p className="ax-error" role="alert">
            {error}
          </p>
        )}
        {reflections.length ? (
          reflections.slice(0, 3).map((item) => (
            <div key={item.id} className="ax-annotation">
              <p className="ax-overline">
                {dateLabel(item.observed_at)} · {item.title}
              </p>
              <p className="ax-conclusion">{item.body.hypothesis}</p>
            </div>
          ))
        ) : (
          <p className="ax-note">
            Run Reflect to synthesize patterns, failed tactics, and active
            constraints from this project&apos;s Hindsight bank.
          </p>
        )}
      </section>

      <section className="ax-inspector-item">
        <div className="ax-side-caption">
          <h3>Retained experiences ({memory.events.length})</h3>
          <span>Retain ledger</span>
        </div>
        {memory.events.length ? (
          memory.events.map((ev) => {
            const ok =
              ev.status === "completed" && Boolean(ev.result?.confirmedAt);
            const isPending = ["queued", "running"].includes(ev.status);
            return (
              <div key={ev.id} className="ax-memory-card">
                <div className="ax-bank-row-head">
                  <span className="ax-overline">
                    {humanize(ev.payload.category)} · {dateLabel(ev.payload.at)}
                  </span>
                  <span
                    className={`ax-pill ${
                      ok
                        ? "ax-pill-ok"
                        : isPending
                          ? "ax-pill-warn"
                          : "ax-pill-bad"
                    }`}
                  >
                    {ok ? (
                      <>
                        <CheckCircle2 size={11} /> Ingestion confirmed
                      </>
                    ) : isPending ? (
                      <>
                        <Clock3 size={11} /> {humanize(ev.status)}
                      </>
                    ) : (
                      <>
                        <CircleAlert size={11} /> Failed
                      </>
                    )}
                  </span>
                </div>
                <blockquote>{recordLabel(ev.payload.text)}</blockquote>
                {ev.error && <p className="ax-small ax-error">{ev.error}</p>}
                <div className="ax-action-buttons">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => source(ev.source_id)}
                  >
                    Open source record <ArrowUpRight size={12} />
                  </Button>
                  {ev.status === "failed" && request && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retryingId === ev.id}
                      onClick={() => void retryEvent(ev.id)}
                    >
                      <RefreshCw size={12} />
                      {retryingId === ev.id ? "Retrying…" : "Retry"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <p className="ax-empty-inline">
            No experiences have been retained in this workspace yet. Confirm a
            business profile or save feedback in Axiom to watch Hindsight ingest
            it live.
          </p>
        )}
      </section>
    </div>
  );
}
