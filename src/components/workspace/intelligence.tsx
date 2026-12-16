"use client";
import { useState } from "react";
import { visibilityPlatforms, type Snapshot } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { JobState, input, panel, small, type Act } from "./learning";
const pct = (n: number | null) =>
  n === null ? "No sample" : `${(100 * n).toFixed(1)}%`;
const date = (v: string) =>
  new Date(v).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
type Props = { s: Snapshot; act: Act };
export function SearchConsoleImports({ s, act }: Props) {
  const [fileError, setFileError] = useState("");
  return (
    <section className={panel}>
      <h3 className="font-semibold">Search Console imports</h3>
      <p className={small}>
        Average position ·{" "}
        {s.imports[0]?.body.position?.toFixed(1) ?? "Unavailable"} · Latest
        comparable, impression-weighted export
      </p>
      {s.keywordChanges.map((v) => (
        <p key={v.query}>
          {v.query}: avg. position {v.previousPosition} → {v.position}{" "}
          <span className={small}>
            ({v.previousDate} → {v.date})
          </span>
        </p>
      ))}
      <label className="block">
        Import a query or date CSV
        <input
          type="file"
          accept=".csv,text/csv"
          className={input}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 400000) {
              setFileError("Limit: 400 KB per export.");
              return;
            }
            setFileError("");
            act("/keywords/import", { csv: await f.text() });
          }}
        />
      </label>
      {fileError && <p role="alert">{fileError}</p>}
      {s.imports.map((r) => (
        <details key={r.id}>
          <summary>
            {date(r.observed_at)} · {r.body.summary} · {r.origin}
          </summary>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Query / date",
                    "Clicks",
                    "Impressions",
                    "Avg. position",
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.body.rows.slice(0, 100).map((v, i) => (
                  <tr key={i}>
                    <td>{[v.query, v.date].filter(Boolean).join(" · ")}</td>
                    <td>{v.clicks}</td>
                    <td>{v.impressions}</td>
                    <td>{v.position}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={small}>
            First 100 rows · GSC average position, not live SERP rank.
          </p>
        </details>
      ))}
    </section>
  );
}
export function Competitors({ s, act }: Props) {
  return (
    <>
      <p className={small}>
        Tracked domains:{" "}
        {[s.project.domain, ...s.project.competitors].join(" · ")}
      </p>
      <section className={panel}>
        <h3 className="font-semibold">Public content observations</h3>
        {!s.project.competitors.length && (
          <p className={small}>This project has no tracked competitors.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {s.project.competitors.map((d) => (
            <Button
              key={d}
              variant="outline"
              onClick={() => act("/competitors/scan", { domain: d })}
            >
              Audit {d}
            </Button>
          ))}
        </div>
        {s.rivals.map((r) => (
          <div key={r.id}>
            <strong>
              {r.title} · {r.status}
            </strong>
            {r.status === "completed" ? (
              r.body.pages.map((p) => (
                <p key={p.url}>
                  {p.title} · {p.words} words · {p.url}
                </p>
              ))
            ) : (
              <JobState row={r} />
            )}
          </div>
        ))}
        {s.scans
          .find((r) => r.status === "completed")
          ?.body.pages.map((p) => (
            <p className={small} key={p.url}>
              Your site: {p.title} · {p.words} words · {p.url}
            </p>
          ))}
      </section>
      {s.reports.length === 0 && (
        <p className={panel}>
          Run a tracked prompt to compare observed mentions and cited domains.
        </p>
      )}
      {s.reports.map((g) => (
        <section
          key={[g.provider, g.model, g.origin, g.platform, g.country].join()}
          className={panel}
        >
          <h3 className="font-semibold">
            {g.platform ? visibilityPlatforms[g.platform].label : g.provider} ·{" "}
            {g.country ?? g.model}
          </h3>
          <p className={small}>
            {g.n} successful responses · {g.origin} · {date(g.from)} –{" "}
            {date(g.to)}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  {["Domain", "Mentions", "Share", "Cited responses"].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {g.competitors.map((c) => (
                  <tr key={c.domain}>
                    <td>{c.domain}</td>
                    <td>{c.mentions}</td>
                    <td>{pct(c.share)}</td>
                    <td>{c.citedResponses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={small}>
            Share denominator: total counted mentions of the tracked business
            and its competitors in these samples. A mention does not establish a
            citation.
          </p>
          <details>
            <summary>
              Responses citing competitors without a first-party citation (
              {g.gaps.length} recent sources)
            </summary>
            {g.gaps.map((v) => (
              <p key={v.recordId + v.url}>
                {v.prompt}:{" "}
                <a
                  className="underline"
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {v.domain}
                </a>{" "}
                · {v.recordId}
              </p>
            ))}
          </details>
        </section>
      ))}
    </>
  );
}
