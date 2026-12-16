import type { VisibilityAnalytics } from "@marrai/contracts";
import { dateLabel, pct } from "./model";
import { TrendCard } from "./cards/analytics";

// A new question has no run evidence yet. Show the actual workspace sample with its own scope.
export function WorkspaceBaseline({
  analytics: a,
  domain,
}: {
  analytics: VisibilityAnalytics;
  domain: string;
}) {
  return (
    <section className="ax-baseline" aria-label="Workspace baseline">
      <header>
        <h3>Workspace baseline</h3>
        <small>
          {dateLabel(a.from, false)} –{" "}
          {dateLabel(a.to)}
        </small>
      </header>
      <dl className="ax-kpis">
        {[
          ["Visibility", pct(a.summary.visibility.value)],
          ["Citation rate", pct(a.summary.citationRate.value)],
          ["Sampled answers", a.summary.completed.toLocaleString("en-US")],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="ax-kpi-value">{value}</dd>
          </div>
        ))}
      </dl>
      {!!a.summary.completed && (
        <TrendCard
          ownId={a.brands.find((b) => b.own)?.id ?? domain}
          card={{
            kind: "trend",
            id: "workspace-baseline",
            title: "Visibility over time",
            brands: a.brands,
            points: a.trend.map((row) => ({
              at: row.at,
              values: row.visibility,
            })),
            evidenceIds: [],
            note: "Share of sampled answers mentioning each brand.",
          }}
        />
      )}
    </section>
  );
}
