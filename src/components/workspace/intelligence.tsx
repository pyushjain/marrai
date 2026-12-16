"use client";
import { useState } from "react";
import { ScanSearch, UsersRound, Globe2 } from "lucide-react";
import { type Snapshot } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { CompetitorDashboard, type LoadAnalytics } from "./analytics";
import { JobState, input, panel, small, type Act } from "./learning";
import type { Navigate } from "./navigation";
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
export function Competitors({
  s,
  act,
  load,
  inspect,
  investigate,
}: {
  s: Snapshot;
  act: Act;
  load?: LoadAnalytics;
  inspect?: (id: string) => void;
  investigate: (task: string) => void;
}) {
  return (
    <div className="space-y-5">
      <CompetitorDashboard
        s={s}
        load={load}
        inspect={inspect ?? (() => undefined)}
        investigate={investigate}
      />
      <CompetitorAudits s={s} act={act} />
    </div>
  );
}

export function Integrations({
  s,
  act,
  go,
  preview,
}: Props & { go: Navigate; preview: boolean }) {
  const captureStatus = s.capabilities.find(
    (p) => p.provider === "brightdata",
  )?.status;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <section className={panel}>
          <h3 className="flex items-center gap-2">
            <Globe2 size={16} /> Bright Data
          </h3>
          <p className={small}>
            Capture responses from ChatGPT, Gemini, and Google AI Mode.
          </p>
          <p className="text-xs font-medium">
            {preview
              ? "Available in your workspace"
              : (captureStatus?.replaceAll("_", " ") ?? "Status unavailable")}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("AI Visibility")}
          >
            Open AI Visibility
          </Button>
        </section>
        <section className={panel}>
          <h3 className="flex items-center gap-2">
            <ScanSearch size={16} /> Website crawler
          </h3>
          <p className={small}>
            Inspect reachable public pages, crawl coverage, and discovery files.
          </p>
          <p className="text-xs font-medium">
            {s.scans.some((scan) => scan.status === "completed")
              ? "Completed audit available"
              : "Ready to run an audit"}
          </p>
          <Button variant="outline" size="sm" onClick={() => go("Site Audit")}>
            Open Site Audit
          </Button>
        </section>
      </div>
      {preview ? (
        <section className={panel}>
          <h3>Google Search Console</h3>
          <p className={small}>
            Import a Search Console CSV in your workspace to compare clicks,
            impressions, and average position.
          </p>
        </section>
      ) : (
        <SearchConsoleImports s={s} act={act} />
      )}
    </div>
  );
}

function CompetitorAudits({ s, act }: { s: Snapshot; act: Act }) {
  const competitors = s.project.competitors;
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3 className="flex items-center gap-2">
            <UsersRound size={15} /> Competitor site observations
          </h3>
          <p>Audit competitor pages to compare public content coverage</p>
        </div>
        <span className="analytics-count">{competitors.length} tracked</span>
      </div>
      {!competitors.length ? (
        <div className="px-5 pb-6 text-xs text-muted-foreground">
          This project has no tracked competitors yet.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 border-t bg-[#fafbfc] px-5 py-3">
          {competitors.map((d) => (
            <Button
              key={d}
              variant="outline"
              size="sm"
              onClick={() => act("/competitors/scan", { domain: d })}
            >
              <ScanSearch size={13} />
              Audit {d}
            </Button>
          ))}
        </div>
      )}
      <div className="divide-y">
        {s.rivals.map((r) => (
          <div key={r.id} className="px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-[13px]">{r.title}</strong>
              <span
                className={`response-status ${r.status}`}
                aria-label={`Status: ${r.status}`}
              >
                {r.status}
              </span>
            </div>
            {r.status === "completed" ? (
              <ul className="mt-2 space-y-1">
                {r.body.pages.slice(0, 6).map((p) => (
                  <li key={p.url} className="text-[11px] text-muted-foreground">
                    <span className="text-foreground">{p.title || p.url}</span>{" "}
                    · {p.words} words ·{" "}
                    <a
                      className="underline underline-offset-2"
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {p.url.replace(/^https?:\/\//, "")}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <JobState row={r} />
            )}
          </div>
        ))}
        {!s.rivals.length && (
          <p className="px-5 py-6 text-[11px] text-muted-foreground">
            No competitor audits yet. Run one to compare page coverage and
            content depth.
          </p>
        )}
        {s.scans
          .find((r) => r.status === "completed")
          ?.body.pages.slice(0, 3)
          .map((p) => (
            <p
              className="border-t px-5 py-3 text-[11px] text-muted-foreground"
              key={p.url}
            >
              Your site ·{" "}
              <span className="text-foreground">{p.title || p.url}</span> ·{" "}
              {p.words} words · {p.url.replace(/^https?:\/\//, "")}
            </p>
          ))}
      </div>
    </section>
  );
}
