"use client";
import { useState } from "react";
import { Play, Plus, ScanSearch } from "lucide-react";
import type { Snapshot } from "@marrai/contracts";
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
export function Audit({ s, act }: Props) {
  const old = s.scans.filter((r) => r.status === "completed")[1];
  return (
    <>
      <section className={panel}>
        <h3 className="font-semibold">Technical audit</h3>
        <p className={small}>
          Homepage and up to two internal pages. Findings are timestamped
          observations.
        </p>
        <Button onClick={() => act("/scans", {})}>
          <ScanSearch /> Audit {s.project.domain}
        </Button>
        {s.scans.map((r, i) => (
          <details key={r.id}>
            <summary>
              {date(r.observed_at)} · {r.status} ·{" "}
              {r.body.provider ?? r.provider} · {r.origin}
            </summary>
            {r.status !== "completed" ? (
              <JobState row={r} />
            ) : (
              <>
                <p>{r.body.summary}</p>
                <p>
                  Sitemap:{" "}
                  {r.body.sitemap === null
                    ? "not verified"
                    : r.body.sitemap
                      ? "available"
                      : "not found at /sitemap.xml"}
                </p>
                {r.body.pages.map((p) => {
                  const prev =
                    i === 0
                      ? old?.body.pages.find((a) => a.url === p.url)
                      : undefined;
                  return (
                    <div key={p.url} className="my-2 border-l pl-3">
                      <strong>{p.title || p.url}</strong>
                      <p className={small}>
                        {p.status} · {p.url} · {p.words} words ·{" "}
                        {p.internalLinks} internal links · {p.jsonLd} JSON-LD
                        blocks
                      </p>
                      <p>
                        {p.issues.join("; ") || "No basic issues detected."}
                      </p>
                      {prev && (
                        <p>
                          Previous scan:{" "}
                          {prev.issues.join("; ") || "no basic issues"}.
                        </p>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </details>
        ))}
      </section>
    </>
  );
}
export function VisibilityScreen({ s, act }: Props) {
  const [fileError, setFileError] = useState("");
  const [filter, setFilter] = useState("");
  const samples = s.visibility.filter(
    (r) => !filter || r.body.promptId === filter,
  );
  const active = s.prompts.filter((p) => p.status === "active");
  return (
    <>
      <section className={panel}>
        <h3>
          Tracked prompts <span className={small}>{active.length} / 5</span>
        </h3>
        {active.length < 5 && (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (
                await act("/prompts", {
                  prompt: new FormData(e.currentTarget).get("prompt"),
                })
              )
                form.reset();
            }}
          >
            <input
              className={input}
              name="prompt"
              required
              minLength={3}
              maxLength={1000}
              aria-label="New tracked prompt"
              placeholder="Which tools would you recommend for…?"
            />
            <Button>
              <Plus /> Add prompt
            </Button>
          </form>
        )}
        {active.map((p) => (
          <div
            key={p.id}
            className="flex flex-wrap items-center gap-2 border-t pt-3"
          >
            <p className="mr-auto min-w-48 flex-1">{p.title}</p>
            <Button
              variant="outline"
              onClick={() => act("/visibility/run", { promptId: p.id })}
            >
              <Play /> Run search
            </Button>{" "}
            <Button
              variant="ghost"
              onClick={() =>
                act(`/prompts/${p.id}`, { status: "archived" }, "PATCH")
              }
            >
              Archive
            </Button>
          </div>
        ))}
      </section>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3>Recent answers</h3>
          <select
            aria-label="Filter by prompt"
            className={input + " w-full! sm:max-w-xs"}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All prompts</option>
            {s.prompts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
        {!samples.length && (
          <p className={small}>No recent responses for this selection.</p>
        )}
        {samples.map((r) => (
          <details key={r.id}>
            <summary>
              {r.title}{" "}
              <span className={small}>
                · {date(r.observed_at)} · {r.status} · {r.origin}
              </span>
            </summary>
            {r.status === "completed" ? (
              <>
                <p className={small}>
                  {r.body.provider} · {r.body.model} · {date(r.body.at)}
                </p>
                <p className="whitespace-pre-wrap">{r.body.text}</p>
                {r.body.citations.map((c) => (
                  <a
                    className="block underline"
                    key={c.url}
                    href={c.original}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {c.domain}
                  </a>
                ))}
              </>
            ) : (
              <JobState row={r} />
            )}
          </details>
        ))}
      </section>
      {s.reports.map((g) => (
        <section key={[g.provider, g.model, g.origin].join()} className={panel}>
          <h3 className="font-semibold">
            Citations · {g.provider} · {g.model} · {g.origin}
          </h3>
          <div className="divide-y">
            {g.citations.map((c) => (
              <p className="py-2" key={c.source.url}>
                <a
                  href={c.source.original}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all underline"
                >
                  {c.source.url}
                </a>{" "}
                · {c.count} samples ·{" "}
                {c.firstParty ? "first party" : "third party"}
              </p>
            ))}
          </div>
          {g.changes
            .filter((c) => c.gained.length + c.lost.length)
            .slice(0, 8)
            .map((c) => (
              <p className={small} key={c.id}>
                {c.prompt} · gained: {c.gained.join(", ") || "none"} · lost:{" "}
                {c.lost.join(", ") || "none"}
              </p>
            ))}
        </section>
      ))}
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
    </>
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
        <section key={[g.provider, g.model, g.origin].join()} className={panel}>
          <h3 className="font-semibold">
            {g.provider} · {g.model}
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
