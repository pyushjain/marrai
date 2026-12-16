import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { Entry } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { dateLabel, humanize, originLabel } from "./model";

type LoadState =
  { record: Entry; error?: never } | { record?: never; error: string };
function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function RecordPreview({
  id,
  fetchRecord,
  follow,
}: {
  id: string;
  fetchRecord: (id: string) => Promise<Entry>;
  follow: (id: string) => void;
}) {
  const [state, setState] = useState<LoadState>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchRecord(id)
      .then((record) => {
        if (active) setState({ record });
      })
      .catch((e) => {
        if (active)
          setState({
            error: e instanceof Error ? e.message : "Source unavailable",
          });
      });
    return () => {
      active = false;
    };
  }, [fetchRecord, id, attempt]);
  if (!state)
    return (
      <p role="status" className="ax-muted">
        Opening source record…
      </p>
    );
  if (state.error !== undefined)
    return (
      <>
        <p role="alert" className="ax-error">
          {state.error}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setState(undefined);
            setAttempt(attempt + 1);
          }}
        >
          Retry source
        </Button>
      </>
    );
  const { record } = state;
  const body = record.body;
  const strings = (keys: string[]) => [
    ...new Set(
      keys
        .map((key) => body[key])
        .filter((v): v is string => typeof v === "string" && !!v),
    ),
  ];
  const outcome =
    typeof body.outcome === "object" && body.outcome
      ? (body.outcome as Record<string, unknown>)
      : undefined;
  const citations = (
    Array.isArray(body.citations) ? body.citations : []
  ).flatMap((v) => (typeof v?.url === "string" ? [v.url as string] : []));
  return (
    <section className="ax-inspector-item ax-record">
      <p className="ax-overline">
        {humanize(record.kind)} · {originLabel(record.origin)} · Recorded{" "}
        {dateLabel(record.observed_at)}
      </p>
      <h3>{record.title}</h3>
      {typeof body.from === "string" && typeof body.to === "string" && (
        <p className="ax-muted">
          Measurement period: {dateLabel(body.from)} – {dateLabel(body.to)}
        </p>
      )}
      {strings([
        "summary",
        "hypothesis",
        "change",
        "text",
        "experience",
        "feedback",
        "reason",
        "error",
      ]).map((s) => (
        <p className="whitespace-pre-wrap" key={s}>
          {s}
        </p>
      ))}
      {record.kind === "decision" && typeof body.decision === "string" && (
        <p>
          <strong>Previous decision:</strong> {humanize(body.decision)}
        </p>
      )}
      {outcome && typeof outcome.observed === "string" && (
        <div className="ax-annotation">
          <h4>
            {outcome.simulated ? "Simulated outcome" : "Recorded outcome"}
            {typeof outcome.classification === "string"
              ? ` · ${humanize(outcome.classification)}`
              : ""}
          </h4>
          <p>{outcome.observed}</p>
          {typeof outcome.confounders === "string" && (
            <p className="ax-muted">Confounders: {outcome.confounders}</p>
          )}
        </div>
      )}
      {citations.length > 0 && (
        <div className="ax-memory-links">
          <h4>Captured citations</h4>
          {[...new Set(citations)].map((url) => (
            <a key={url} href={safeUrl(url)} target="_blank" rel="noreferrer">
              {url} <ArrowUpRight size={12} />
            </a>
          ))}
        </div>
      )}
      {typeof body.resultId === "string" && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => follow(body.resultId as string)}
        >
          Open linked{" "}
          {body.action === "propose_experiment"
            ? "experiment and outcome"
            : "result"}{" "}
          <ArrowUpRight />
        </Button>
      )}
      <details>
        <summary>Full source record</summary>
        <pre>{JSON.stringify(body, null, 2)}</pre>
      </details>
    </section>
  );
}
