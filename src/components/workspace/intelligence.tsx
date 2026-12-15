"use client";
import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { Snapshot, Profile } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import {
  ProfileForm,
  JobState,
  input,
  panel,
  small,
  type Act,
} from "./learning";
const pct = (n: number | null) =>
  n === null ? "No sample" : `${(100 * n).toFixed(1)}%`;
const date = (v: string) =>
  new Date(v).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
type Props = { s: Snapshot; act: Act };
export function Overview({
  s,
  act,
  inspect,
  draft,
}: { inspect: (id: string) => void; draft?: Profile } & Props) {
  const latest = s.imports[0]?.body;
  const strategy = s.runs.find((r) => r.status === "completed");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={panel}>
          <p className={small}>Active experiments</p>
          <strong className="text-3xl">
            {
              s.experiments.filter((r) =>
                ["approved", "running", "evaluating"].includes(r.status),
              ).length
            }
          </strong>
        </div>
        <div className={panel}>
          <p className={small}>
            Search Console average position · latest import
          </p>
          <strong className="text-3xl">
            {latest?.position?.toFixed(1) ?? "—"}
          </strong>
          <p className={small}>
            {latest
              ? "Shown only for comparable, impression-weighted rows."
              : "Import a query or date CSV in Visibility."}
          </p>
        </div>
      </div>
      {s.reports.length === 0 && (
        <p className={panel}>
          No AI visibility samples yet. Add a tracked prompt and run it in
          Visibility.
        </p>
      )}
      {s.reports.map((g) => (
        <div className={panel} key={[g.provider, g.model, g.origin].join()}>
          <h3 className="font-semibold">
            {g.provider} · {g.model}
          </h3>
          <p>
            {pct(g.visibility)} mention rate · {g.citations.length} distinct
            cited URLs · {pct(g.recommendation)} recommendation rate
          </p>
          <p className={small}>
            {g.n}/{g.attempted} successful samples · {g.eligibleRecommendations}{" "}
            classified recommendations · {date(g.from)} – {date(g.to)} ·{" "}
            {g.origin}
          </p>
          {g.trend.length > 1 && (
            <div
              className="h-48"
              aria-label="Observed brand mention rate by date"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={g.trend.map((v) => ({
                    ...v,
                    percent: Math.round((v.mentions * 100) / v.responses),
                  }))}
                >
                  <XAxis dataKey="at" fontSize={11} />
                  <YAxis domain={[0, 100]} unit="%" fontSize={11} />
                  <Tooltip />
                  <Line
                    type="linear"
                    dataKey="percent"
                    name="Brand mention rate (%)"
                    stroke="var(--primary)"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      ))}
      <div className={panel}>
        <h3 className="font-semibold">Next decision</h3>
        <p>
          {strategy?.body.recommendation.action ??
            "Ask the strategist for a first measurable experiment."}
        </p>
        <h3 className="font-semibold">Latest reflection</h3>
        <p>
          {s.memory.activity.find((a) => a.body.hypothesis)?.body.hypothesis ??
            "Use Reflect in Memory to synthesize lessons."}
        </p>
      </div>
      <div className="space-y-3">
        <Button variant="outline" onClick={() => act("/profile/suggest", {})}>
          Suggest profile from latest audit
        </Button>
        {draft && (
          <p className={small}>
            Unconfirmed draft from website evidence. Review and edit before
            retaining.
          </p>
        )}
        <ProfileForm
          key={JSON.stringify(draft ?? s.project.profile)}
          draft={!!draft}
          p={draft ? { ...s.project, profile: draft } : s.project}
          act={act}
        />
      </div>
      <section className={panel}>
        <h3 className="font-semibold">Decision timeline</h3>
        {!s.timeline.length && (
          <p>
            Confirmed context, observations and experiments will appear here.
          </p>
        )}
        {s.timeline.map((r) => (
          <button
            key={r.id}
            className="block text-left hover:underline"
            onClick={() => inspect(r.id)}
          >
            {date(r.observed_at)} · {r.title}
            <span className={"block " + small}>
              {r.kind} · {r.status} · {r.origin}
            </span>
          </button>
        ))}
      </section>
    </>
  );
}
export function VisibilityScreen({ s, act }: Props) {
  const [fileError, setFileError] = useState("");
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
          Audit {s.project.domain}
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
      <section className={panel}>
        <h3 className="font-semibold">Search Console imports</h3>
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
      <section className={panel}>
        <h3 className="font-semibold">Tracked prompts</h3>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act("/prompts", {
              prompt: new FormData(e.currentTarget).get("prompt"),
            });
            e.currentTarget.reset();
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
          <Button>Add prompt</Button>
        </form>
        {s.prompts
          .filter((p) => p.status === "active")
          .map((p) => (
            <div key={p.id}>
              <p>{p.title}</p>
              <Button
                variant="outline"
                onClick={() => act("/visibility/run", { promptId: p.id })}
              >
                Run search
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
        <h3 className="font-semibold">Visibility samples</h3>
        {!s.visibility.length && <p>No responses collected yet.</p>}
        {s.visibility.map((r) => (
          <details key={r.id}>
            <summary>
              {r.title} · {r.status} · {r.origin}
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
          {g.citations.map((c) => (
            <p key={c.source.url}>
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
        {s.project.competitors.map((d) => (
          <Button
            key={d}
            variant="outline"
            onClick={() => act("/competitors/scan", { domain: d })}
          >
            Audit {d}
          </Button>
        ))}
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
