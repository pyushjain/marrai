import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  originLabel,
  pct,
  points,
  type Card,
} from "../model";

const colors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-3)",
  "var(--muted-foreground)",
];
const ticks = [0, 0.25, 0.5, 0.75, 1];
const axis = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltip = {
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12,
};

export function Period({
  period,
}: {
  period?: NonNullable<Card<"metrics">["period"]>;
}) {
  if (!period) return null;
  return (
    <p className="ax-muted ax-small">
      Measured{" "}
      {dateLabel(
        period.from,
        period.from.slice(0, 4) !== period.to.slice(0, 4),
      )}{" "}
      – {dateLabel(period.to)} · {originLabel(period.origin)}
    </p>
  );
}

export function MetricsCard({
  card,
  inferred,
  hasComparison,
}: {
  card: Card<"metrics">;
  inferred?: Card<"metrics">["period"];
  hasComparison: boolean;
}) {
  return (
    <>
      <Period period={card.period ?? inferred} />
      <dl className="ax-kpis">
        {card.items.map((item) => {
          const [change, ...detail] = item.note.split(" · ");
          const old = change.trim();
          const missing =
            /^(?:[—–-]\s+vs prior period|no comparison(?: vs prior period)?)$/i.test(
              old,
            );
          const delta = /vs prior period/i.test(old);
          const Icon =
            !missing && /^\+?0(?:\.0+)?\b/.test(old)
              ? Minus
              : old.startsWith("-")
                ? ArrowDown
                : old.startsWith("+")
                  ? ArrowUp
                  : null;
          return (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd className="ax-kpi-value">
                {/^(?:—|unavailable)$/i.test(item.value) ? (
                  <span>Not measured</span>
                ) : (
                  item.value
                )}
              </dd>
              {missing ? (
                <dd className="ax-kpi-detail">
                  Prior-period change unavailable
                </dd>
              ) : delta ? (
                <dd className="ax-kpi-change">
                  {Icon && <Icon size={12} aria-hidden="true" />}{" "}
                  {change.replace(/ pts?\b/, " pp")}
                </dd>
              ) : (
                change && <dd className="ax-kpi-detail">{change}</dd>
              )}
              {!!detail.length && (
                <dd className="ax-kpi-detail">{detail.join(" · ")}</dd>
              )}
            </div>
          );
        })}
      </dl>
      {!hasComparison &&
        card.items.some((item) =>
          /[—–-]\s+vs prior period|no comparison/i.test(item.note),
        ) && (
          <p className="ax-note">
            Change cannot be measured for metrics without comparable
            observations in both periods.
          </p>
        )}
    </>
  );
}

export function TrendCard({
  card,
  domain,
}: {
  card: Card<"trend">;
  domain: string;
}) {
  const brands = [...card.brands].sort(
    (a, b) => Number(b.id === domain) - Number(a.id === domain),
  );
  const rows = [...card.points]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((row) => ({
      date: row.at,
      ...Object.fromEntries(
        brands.map((b, i) => [`series${i}`, row.values[b.id] ?? null]),
      ),
    }));
  const observed = card.points.some((p) =>
    card.brands.some((b) => p.values[b.id] != null),
  );
  const hasGaps = card.points.some((p) =>
    card.brands.some((b) => p.values[b.id] == null),
  );
  return (
    <>
      <Period period={card.period} />
      {observed ? (
        <>
          <div className="ax-legend" aria-label="Chart legend">
            {brands.map((b, i) => (
              <span key={b.id}>
                <i style={{ background: colors[i] }} />
                {b.name}
                {b.id === domain && " · You"}
              </span>
            ))}
          </div>
          <figure
            aria-label={`Daily AI answer visibility for ${card.brands.map((b) => b.name).join(", ")}. ${card.note} ${hasGaps ? "Gaps mean no measurement." : ""}`}
          >
            <figcaption className="ax-axis-label">
              Share of answers mentioning each brand
            </figcaption>
            <div className="ax-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={rows}
                  margin={{ left: 0, right: 16, top: 10, bottom: 2 }}
                  accessibilityLayer
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--border)"
                    strokeDasharray="3 4"
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(date: string) => dateLabel(date, false)}
                    tick={axis}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    width={44}
                    domain={[0, 1]}
                    ticks={ticks}
                    tickFormatter={(v: number) => `${v * 100}%`}
                    tick={axis}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltip}
                    labelFormatter={(v) => dateLabel(String(v))}
                    formatter={(v) => pct(typeof v === "number" ? v : null)}
                  />
                  {brands.map((brand, i) => (
                    <Line
                      key={brand.id}
                      name={brand.name}
                      dataKey={`series${i}`}
                      type="linear"
                      stroke={colors[i]}
                      strokeWidth={brand.id === domain ? 2.5 : 1.7}
                      dot={
                        hasGaps || rows.length === 1
                          ? { r: 2, strokeWidth: 1 }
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
        </>
      ) : (
        <p className="ax-empty-inline">
          No visibility observations in this window.
        </p>
      )}
      <p className="ax-note">
        {card.note}
        {observed && hasGaps && " Gaps indicate missing observations."}
      </p>
    </>
  );
}

export function ComparisonCard({
  card,
  domain,
  focused,
}: {
  card: Card<"comparison">;
  domain: string;
  focused?: boolean;
}) {
  const rows = [...card.rows].sort(
    (a, b) => (b.visibility ?? -1) - (a.visibility ?? -1),
  );
  return (
    <>
      <Period period={card.period} />
      {rows.some((r) => r.visibility !== null) && (
        <figure
          aria-label={`Visibility by brand, measured as the share of sampled answers mentioning the brand. ${card.note}`}
        >
          <figcaption className="ax-axis-label">
            Share of answers mentioning each brand
          </figcaption>
          <div style={{ height: rows.length * 29 + 36 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 4, right: 19, bottom: 0, left: 0 }}
                accessibilityLayer
              >
                <CartesianGrid
                  horizontal={false}
                  stroke="var(--border)"
                  strokeDasharray="3 4"
                />
                <XAxis
                  type="number"
                  domain={[0, 1]}
                  ticks={ticks}
                  tickFormatter={(v: number) => `${v * 100}%`}
                  tick={axis}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={92}
                  tickFormatter={(name: string) =>
                    name.length > 14 ? `${name.slice(0, 13)}…` : name
                  }
                  tick={axis}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={tooltip}
                  cursor={{ fill: "var(--muted)" }}
                  formatter={(v) => pct(typeof v === "number" ? v : null)}
                />
                <Bar
                  dataKey="visibility"
                  name="Visibility"
                  barSize={11}
                  radius={[0, 3, 3, 0]}
                  isAnimationActive={false}
                >
                  {rows.map((r) => (
                    <Cell
                      key={r.domain}
                      fill={r.domain === domain ? colors[0] : colors[1]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </figure>
      )}
      <div
        className="ax-table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Competitor measurements"
      >
        <table className="ax-table">
          <thead>
            <tr>
              <th>Brand</th>
              <th>Visibility</th>
              <th>Change</th>
              <th>Mentions</th>
              {focused && <th>Avg. position</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.domain}>
                <th scope="row">
                  {row.name}
                  {row.domain === domain && <span> You</span>}
                </th>
                <td>{pct(row.visibility)}</td>
                <td>{points(row.delta)}</td>
                <td>{number.format(row.mentions)}</td>
                {focused && (
                  <td>
                    {row.position === null
                      ? "Not measured"
                      : number.format(row.position)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ax-note">
        {card.note}
        {rows.length > 0 &&
          rows.every((r) => r.delta === null) &&
          " Prior-period change could not be measured."}
      </p>
    </>
  );
}

export function BreakdownCard({ card }: { card: Card<"breakdown"> }) {
  const max = Math.max(...card.rows.map((r) => r.value), 0);
  const unit = /^card-sources/.test(card.id)
    ? "answers"
    : /^card-gaps/.test(card.id)
      ? "missed answers"
      : /^card-audit/.test(card.id)
        ? "pages"
        : /^card-keywords/.test(card.id)
          ? "position"
          : "";
  return (
    <>
      <Period period={card.period} />
      {card.rows.length ? (
        <ol
          className="ax-breakdown"
          aria-label={unit ? `Breakdown by ${unit}` : card.title}
        >
          {card.rows.map((r, i) => (
            <li key={`${r.label}-${i}`}>
              <div>
                <strong>{r.label}</strong>
                {r.value > 0 || !r.label.startsWith("No ") ? (
                  <span>
                    {number.format(r.value)} {unit}
                  </span>
                ) : null}
              </div>
              {max > 0 && unit !== "position" && r.value >= 0 && (
                <div className="ax-bar-track" aria-hidden="true">
                  <i style={{ width: `${(r.value / max) * 100}%` }} />
                </div>
              )}
              <p className="ax-muted ax-small">{r.detail}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ax-empty-inline">
          No rows were returned for this breakdown.
        </p>
      )}
      <p className="ax-note">{card.note}</p>
    </>
  );
}
