"use client";
import { useState } from "react";
import { ScanSearch, UsersRound, Globe2 } from "lucide-react";
import { type Snapshot } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { CompetitorDashboard, type LoadAnalytics } from "./analytics";
import { JobState, input, small, type Act } from "./learning";
import { Card, CardHead, StatStrip } from "./cards";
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
  const latest = s.imports[0];
  return (
    <Card>
      <CardHead
        title="Google Search Console"
        description="Import a query or date CSV and compare clicks, impressions and average position"
        aside={
          <span className="analytics-count">{s.imports.length} imports</span>
        }
      />
      <div className="analytics-card-body space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Average position
            </p>
            <p className="mt-1 text-lg font-semibold">
              {latest?.body.position?.toFixed(1) ?? "Unavailable"}
            </p>
            <p className={small}>
              Latest comparable, impression-weighted export
            </p>
          </div>
          <label className="block">
            <span className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Import a query or date CSV
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className={`${input} mt-1`}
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
        </div>
        {fileError && (
          <p role="alert" className="text-xs text-rose-700">
            {fileError}
          </p>
        )}
        {s.keywordChanges.length > 0 && (
          <div className="space-y-1.5 border-t pt-4">
            <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Position changes
            </p>
            {s.keywordChanges.map((v) => (
              <p key={v.query} className="text-[13px]">
                {v.query}:{" "}
                <span className="text-muted-foreground">
                  {v.previousPosition} → {v.position}
                </span>{" "}
                <span className={small}>
                  ({v.previousDate} → {v.date})
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
      {s.imports.length > 0 && (
        <div className="border-t bg-[#fafbfc] px-5 py-3">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
            Import history
          </p>
          {s.imports.map((r) => (
            <details key={r.id}>
              <summary className="text-[12.5px]">
                {date(r.observed_at)} · {r.body.summary} · {r.origin}
              </summary>
              <div className="overflow-x-auto pb-2">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="text-muted-foreground">
                      {[
                        "Query / date",
                        "Clicks",
                        "Impressions",
                        "Avg. position",
                      ].map((v) => (
                        <th key={v} className="py-1 font-medium">
                          {v}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.body.rows.slice(0, 100).map((v, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-1">
                          {[v.query, v.date].filter(Boolean).join(" · ")}
                        </td>
                        <td className="py-1">{v.clicks}</td>
                        <td className="py-1">{v.impressions}</td>
                        <td className="py-1">{v.position}</td>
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
        </div>
      )}
    </Card>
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
    <div className="analytics space-y-5">
      <StatStrip
        items={[
          {
            label: "Connected sources",
            value: 2,
            hint: "Bright Data and website crawler",
            icon: <Globe2 size={14} />,
          },
          {
            label: "Search Console imports",
            value: s.imports.length,
            hint: "CSV exports analysed",
            icon: <ScanSearch size={14} />,
          },
          {
            label: "Tracked queries",
            value: s.keywordChanges.length,
            hint: "Position changes detected",
            icon: <ScanSearch size={14} />,
          },
          {
            label: "Completed audits",
            value: s.scans.filter((scan) => scan.status === "completed").length,
            hint: "Crawler runs on your site",
            icon: <Globe2 size={14} />,
          },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHead
            title={
              <span className="flex items-center gap-2">
                <Globe2 size={15} /> Bright Data
              </span>
            }
            description="Capture responses from ChatGPT, Gemini, and Google AI Mode."
            aside={
              <span className="analytics-count">
                {(preview
                  ? "preview"
                  : captureStatus?.replaceAll(" ", "_")
                )?.replaceAll("_", " ") ?? "unavailable"}
              </span>
            }
          />
          <div className="analytics-card-body">
            <Button
              variant="outline"
              size="sm"
              onClick={() => go("AI Visibility")}
            >
              Open AI Visibility
            </Button>
          </div>
        </Card>
        <Card>
          <CardHead
            title={
              <span className="flex items-center gap-2">
                <ScanSearch size={15} /> Website crawler
              </span>
            }
            description="Inspect reachable public pages, crawl coverage, and discovery files."
            aside={
              <span className="analytics-count">
                {s.scans.some((scan) => scan.status === "completed")
                  ? "audit ready"
                  : "ready"}
              </span>
            }
          />
          <div className="analytics-card-body">
            <Button variant="outline" size="sm" onClick={() => go("Site Audit")}>
              Open Site Audit
            </Button>
          </div>
        </Card>
      </div>
      {preview ? (
        <Card>
          <CardHead
            title="Google Search Console"
            description="Import a Search Console CSV in your workspace to compare clicks, impressions, and average position."
          />
        </Card>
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
