import { useState } from "react";
import { ArrowDownUp, CalendarDays, ChartLine, Table2 } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  dateLabel,
  number,
  pct,
  points,
  type Card,
} from "../model";

const colors = [
  "var(--ax-series-own)",
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-3)",
  "var(--muted-foreground)",
];
const axis = { fill: "var(--muted-foreground)", fontSize: 10 };
export function Period({ period }: { period?: Card<"metrics">["period"] }) {
  return period ? (
    <p className="ax-period">
      <CalendarDays size={12} />
      {dateLabel(
        period.from,
        period.from.slice(0, 4) !== period.to.slice(0, 4),
      )}{" "}
      – {dateLabel(period.to)}
    </p>
  ) : null;
}

export function MetricsCard({
  card,
  inferred,
}: {
  card: Card<"metrics">;
  inferred?: Card<"metrics">["period"];
}) {
  const items = card.items.map((item) => {
    const [change, ...notes] = item.note.split(" · ");
    const missing =
      /^(?:[—–-]\s+vs prior period|no comparison(?: vs prior period)?)$/i.test(
        change.trim(),
      );
    return {
      ...item,
      change: change.replace(/ pts?\b/, " pp"),
      missing,
      detail: notes.join(" · "),
    };
  });
  const allMissing = !!items.length && items.every((i) => i.missing);
  return (
    <>
      <Period period={card.period ?? inferred} />
      <dl className="ax-kpis">
        {items.map((i) => (
          <div key={i.label}>
            <dt>{i.label}</dt>
            <dd className="ax-kpi-value">
              {/^(?:—|unavailable)$/i.test(i.value) ? (
                <span>Not measured</span>
              ) : (
                i.value
              )}
            </dd>
            {!i.missing && i.change && (
              <dd className="ax-kpi-change">{i.change}</dd>
            )}
            {i.missing && !allMissing && (
              <dd className="ax-kpi-detail">No comparison</dd>
            )}
            {i.detail && <dd className="ax-kpi-detail">{i.detail}</dd>}
          </div>
        ))}
      </dl>
      {allMissing && (
        <small className="ax-footnote">Prior-period change unavailable</small>
      )}
    </>
  );
}

export function TrendCard({
  card,
  ownId,
}: {
  card: Card<"trend">;
  ownId?: string;
}) {
  const [hidden, setHidden] = useState<string[]>([]),
    [table, setTable] = useState(false),
    [full, setFull] = useState(false);
  const brands = [...card.brands].sort(
    (a, b) => Number(b.id === ownId) - Number(a.id === ownId),
  );
  const points = [...card.points].sort((a, b) => a.at.localeCompare(b.at));
  const sampled = points.filter((p) =>
    brands.some((b) => p.values[b.id] != null),
  );
  const sparse = sampled.length < points.length / 2;
  const plotted = sparse && !full ? sampled : points;
  // A sampled-days chart is a categorical dot plot: never interpolate across missing dates.
  const dotsOnly = sparse && !full;
  const rows = plotted.map((p) => ({
    date: p.at,
    ...Object.fromEntries(
      brands.map((b, i) => [`s${i}`, p.values[b.id] ?? null]),
    ),
  }));
  const visible = brands.filter((b) => !hidden.includes(b.id));
  return (
    <>
      <Period period={card.period} />
      {sampled.length ? (
        <>
          <div className="ax-plot-tools">
            <div className="ax-legend" aria-label="Chart series">
              {brands.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={!hidden.includes(b.id)}
                  disabled={!hidden.includes(b.id) && visible.length === 1}
                  onClick={() =>
                    setHidden(
                      hidden.includes(b.id)
                        ? hidden.filter((id) => id !== b.id)
                        : [...hidden, b.id],
                    )
                  }
                >
                  <i style={{ background: colors[i] }} />
                  {b.name}
                </button>
              ))}
            </div>
            <div className="ax-segment" aria-label="Trend display">
              {(
                [
                  [false, ChartLine, "Chart"],
                  [true, Table2, "Table"],
                ] as const
              ).map(([value, Icon, label]) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={table === value}
                  title={label}
                  aria-label={`Trend ${label}`}
                  onClick={() => setTable(value)}
                >
                  <Icon size={14} />
                </button>
              ))}
            </div>
          </div>
          {table ? (
            <div
              className="ax-table-wrap ax-data-scroll"
              tabIndex={0}
              aria-label="Daily visibility observations"
              role="region"
            >
              <table className="ax-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    {visible.map((b) => (
                      <th key={b.id}>{b.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {plotted.map((p) => (
                    <tr key={p.at}>
                      <th scope="row">{dateLabel(p.at, false)}</th>
                      {visible.map((b) => (
                        <td key={b.id}>{pct(p.values[b.id] ?? null)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : dotsOnly && sampled.length <= 7 ? (
            <div className="ax-table-wrap">
              <table
                className="ax-table ax-sample-matrix"
                aria-label="Visibility on sampled days"
              >
                <thead>
                  <tr>
                    <th>Brand</th>
                    {sampled.map((p) => (
                      <th key={p.at}>{dateLabel(p.at, false)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr key={b.id}>
                      <th scope="row">{b.name}</th>
                      {sampled.map((p) => {
                        const value = p.values[b.id];
                        return (
                          <td key={p.at}>
                            <span
                              style={
                                value == null
                                  ? undefined
                                  : {
                                      background: `color-mix(in srgb, var(--chart-1) ${Math.round(value * 45) + 5}%, var(--card))`,
                                    }
                              }
                            >
                              {pct(value ?? null)}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <figure aria-label="Share of sampled answers mentioning each brand by date">
              <div className="ax-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={rows}
                    margin={{ top: 12, right: 16, bottom: 0, left: 0 }}
                    accessibilityLayer
                  >
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--border)"
                      strokeDasharray="2 4"
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => dateLabel(v, false)}
                      tick={axis}
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[0, 1]}
                      ticks={[0, 0.25, 0.5, 0.75, 1]}
                      width={36}
                      tickFormatter={(v) => `${100 * v}%`}
                      tick={axis}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--popover)",
                        border: "1px solid var(--border)",
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                      labelFormatter={(v) => dateLabel(String(v))}
                      formatter={(v) => pct(typeof v === "number" ? v : null)}
                    />
                    {brands.map((b, i) => (
                      <Line
                        key={b.id}
                        name={b.name}
                        dataKey={`s${i}`}
                        hide={hidden.includes(b.id)}
                        type="linear"
                        stroke={colors[i]}
                        strokeWidth={dotsOnly ? 0 : b.id === ownId ? 2.6 : 1.7}
                        dot={
                          dotsOnly ||
                          sparse ||
                          points.length === 1 ||
                          points.some((p) => p.values[b.id] == null)
                            ? {
                                r: dotsOnly ? 4 : 2.5,
                                fill: colors[i],
                                stroke: "var(--card)",
                                strokeWidth: 1,
                              }
                            : false
                        }
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </figure>
          )}
          {sparse && (
            <button className="ax-window-choice" onClick={() => setFull(!full)}>
              {full ? "Show sampled days" : "Show full window"} ·{" "}
              {sampled.length} sampled {sampled.length === 1 ? "day" : "days"}
            </button>
          )}
        </>
      ) : (
        <p className="ax-empty-inline">
          No visibility observations in this window.
        </p>
      )}
      <details className="ax-method">
        <summary>Measurement notes</summary>
        <p>{card.note} Missing observations are not zero.</p>
      </details>
    </>
  );
}

type Order = "visibility" | "delta" | "mentions" | "position";
export function ComparisonCard({
  card,
  domain,
  focused,
}: {
  card: Card<"comparison">;
  domain: string;
  focused?: boolean;
}) {
  const [sort, setSort] = useState<{ key: Order; asc: boolean }>({
    key: "visibility",
    asc: false,
  });
  const rows = [...card.rows].sort((a, b) => {
    const x = a[sort.key],
      y = b[sort.key];
    return x == null
      ? Number(y != null)
      : y == null
        ? -1
        : (sort.asc ? x - y : y - x) || a.name.localeCompare(b.name);
  });
  const columns: [Order, string][] = [
    ["visibility", "Visibility"],
    ["delta", "Change"],
    ["mentions", "Mentions"],
    ...(focused ? [["position", "Avg. position"] as [Order, string]] : []),
  ];
  return (
    <>
      <Period period={card.period} />
      <div
        className="ax-table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Competitor measurements"
      >
        <table className="ax-table ax-ranking">
          <thead>
            <tr>
              <th>Brand</th>
              {columns.map(([key, title]) => (
                <th
                  key={key}
                  aria-sort={
                    sort.key === key
                      ? sort.asc
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <button
                    onClick={() =>
                      setSort({
                        key,
                        asc: sort.key === key ? !sort.asc : key === "position",
                      })
                    }
                  >
                    {title}
                    <ArrowDownUp size={10} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.domain} data-own={r.domain === domain}>
                <th scope="row">
                  <div>
                    <i>{r.name.charAt(0)}</i>
                    {r.name}
                    {r.domain === domain && <small>You</small>}
                  </div>
                </th>
                <td>{pct(r.visibility)}</td>
                <td>
                  {r.delta === null ? (
                    <abbr title="Prior-period change not measured">—</abbr>
                  ) : (
                    points(r.delta)
                  )}
                </td>
                <td>{number.format(r.mentions)}</td>
                {focused && (
                  <td>
                    {r.position === null
                      ? "Not measured"
                      : number.format(r.position)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="ax-footnote">{card.note}</small>
    </>
  );
}

export function BreakdownCard({ card }: { card: Card<"breakdown"> }) {
  const unit = card.id.startsWith("card-sources")
    ? "Answers"
    : card.id.startsWith("card-gaps")
      ? "Missed answers"
      : card.id.startsWith("card-audit")
        ? "Pages"
        : card.id.startsWith("card-keywords")
          ? "Position"
          : "Value";
  return (
    <>
      <Period period={card.period} />
      {card.rows.length ? (
        <div className="ax-table-wrap">
          <table className="ax-table ax-break-table">
            <thead>
              <tr>
                <th>
                  {card.id.startsWith("card-sources")
                    ? "Source domain"
                    : card.id.startsWith("card-gaps")
                      ? "Prompt"
                      : "Item"}
                </th>
                <th>{unit}</th>
              </tr>
            </thead>
            <tbody>
              {card.rows.map((r, i) => (
                <tr key={i}>
                  <th scope="row">
                    {r.label}
                    {r.detail && <small>{r.detail}</small>}
                  </th>
                  <td>{number.format(r.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ax-empty-inline">No observations in this breakdown.</p>
      )}
      <small className="ax-footnote">{card.note}</small>
    </>
  );
}
