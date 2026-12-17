import { useMemo, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CalendarDays,
  ChartLine,
  Check,
  CheckSquare,
  Clipboard,
  Download,
  FileText,
  Maximize2,
  Square,
  Table2,
} from "lucide-react";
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
import type { AxiomUiBlock } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { ApprovalCard, type Decide } from "./cards/decisions";
import { dateLabel, humanize, number, pct, points } from "./model";

const SERIES_COLORS = [
  "var(--ax-series-own)",
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-3)",
  "var(--muted-foreground)",
];
const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

export interface GenUiContext {
  domain: string;
  turnId?: string;
  compact?: boolean;
  onOpenArtifact?: (artifactId: string) => void;
  onInspectSource?: (sourceId: string) => void;
  onAskFollowUp?: (prompt: string) => void;
  onDecideApproval?: (
    investigationId: string,
    approvalId: string,
    decision: "approved" | "rejected",
    reason?: string,
  ) => Promise<unknown>;
}

type BlockOf<T extends AxiomUiBlock["type"]> = Extract<
  AxiomUiBlock,
  { type: T }
>;

function downloadCsv(filename: string, headers: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function MetricSummaryBlock({ block }: { block: BlockOf<"metric_summary"> }) {
  return (
    <div className="ax-gen-metrics">
      {block.period && (
        <p className="ax-period">
          <CalendarDays size={12} />
          {dateLabel(block.period.from, false)} – {dateLabel(block.period.to)}
        </p>
      )}
      <dl className="ax-kpis">
        {block.metrics.map((m) => (
          <div key={m.label}>
            <dt>{m.label}</dt>
            <dd className="ax-kpi-value">
              {/^(?:—|unavailable)$/i.test(m.value) ? (
                <span>Not measured</span>
              ) : (
                m.value
              )}
            </dd>
            {m.delta && (
              <dd className="ax-kpi-change" data-tone={m.tone ?? "neutral"}>
                {m.delta}
              </dd>
            )}
            {m.note && <dd className="ax-kpi-detail">{m.note}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

function LineChartBlock({ block }: { block: BlockOf<"line_chart"> }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [asTable, setAsTable] = useState(false);

  const series = useMemo(
    () =>
      [...block.series].sort(
        (a, b) => Number(Boolean(b.own)) - Number(Boolean(a.own)),
      ),
    [block.series],
  );
  const visible = series.filter((s) => !hidden.includes(s.key));
  const data = useMemo(
    () =>
      block.points.map((pt) => ({
        label: pt.label,
        ...Object.fromEntries(
          series.map((s) => [s.key, pt.values[s.key] ?? null]),
        ),
      })),
    [block.points, series],
  );

  const fmtVal = (v: number | null) =>
    v == null
      ? "—"
      : block.unit === "percent"
        ? pct(v)
        : number.format(v);

  return (
    <div className="ax-gen-chart-wrap">
      <div className="ax-plot-tools">
        <div className="ax-legend" aria-label="Series">
          {series.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={!hidden.includes(s.key)}
              disabled={!hidden.includes(s.key) && visible.length === 1}
              onClick={() =>
                setHidden((curr) =>
                  curr.includes(s.key)
                    ? curr.filter((k) => k !== s.key)
                    : [...curr, s.key],
                )
              }
            >
              <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
              {s.label}
            </button>
          ))}
        </div>
        <div className="ax-segment" aria-label="Display mode">
          <button
            type="button"
            aria-pressed={!asTable}
            title="Chart view"
            onClick={() => setAsTable(false)}
          >
            <ChartLine size={13} />
          </button>
          <button
            type="button"
            aria-pressed={asTable}
            title="Table view"
            onClick={() => setAsTable(true)}
          >
            <Table2 size={13} />
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="ax-table-wrap ax-data-scroll">
          <table className="ax-table">
            <thead>
              <tr>
                <th>Date</th>
                {visible.map((s) => (
                  <th key={s.key}>{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.points.map((pt) => (
                <tr key={pt.label}>
                  <th scope="row">{dateLabel(pt.label, false)}</th>
                  {visible.map((s) => (
                    <td key={s.key}>{fmtVal(pt.values[s.key] ?? null)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ax-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 10, right: 14, bottom: 0, left: 0 }}
            >
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="2 4"
              />
              <XAxis
                dataKey="label"
                tickFormatter={(v) => dateLabel(String(v), false)}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                minTickGap={22}
              />
              <YAxis
                domain={block.unit === "percent" ? [0, 1] : ["auto", "auto"]}
                tickFormatter={(v) =>
                  block.unit === "percent"
                    ? `${Math.round(Number(v) * 100)}%`
                    : String(v)
                }
                width={38}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelFormatter={(v) => dateLabel(String(v))}
                formatter={(v) => fmtVal(typeof v === "number" ? v : null)}
              />
              {series.map((s, i) => (
                <Line
                  key={s.key}
                  name={s.label}
                  dataKey={s.key}
                  hide={hidden.includes(s.key)}
                  type="monotone"
                  stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                  strokeWidth={s.own ? 2.6 : 1.75}
                  dot={data.length <= 12 ? { r: 3 } : false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {block.note && <small className="ax-footnote">{block.note}</small>}
    </div>
  );
}

function BarChartBlock({ block }: { block: BlockOf<"bar_chart"> }) {
  const data = block.bars.map((b) => ({
    label: b.label.length > 32 ? b.label.slice(0, 31) + "…" : b.label,
    fullLabel: b.label,
    value: b.value,
    highlight: b.highlight,
  }));

  return (
    <div className="ax-gen-chart-wrap">
      <div className="ax-chart" style={{ height: Math.max(170, Math.min(280, data.length * 32 + 30)) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout={block.orientation === "horizontal" ? "vertical" : "horizontal"}
            margin={{ top: 6, right: 16, bottom: 4, left: 6 }}
          >
            <CartesianGrid
              stroke="var(--border)"
              strokeDasharray="2 4"
              horizontal={block.orientation !== "horizontal"}
              vertical={block.orientation === "horizontal"}
            />
            {block.orientation === "horizontal" ? (
              <>
                <XAxis type="number" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={132}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
              </>
            ) : (
              <>
                <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} />
              </>
            )}
            <Tooltip
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
              }}
              formatter={(v) =>
                block.unit === "percent"
                  ? pct(typeof v === "number" ? v : null)
                  : number.format(Number(v ?? 0))
              }
            />
            <Bar dataKey="value" radius={[4, 4, 4, 4]} isAnimationActive={false}>
              {data.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.highlight ? "var(--ax-series-own)" : "var(--chart-2)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {block.note && <small className="ax-footnote">{block.note}</small>}
    </div>
  );
}

function ComparisonChartBlock({
  block,
  domain,
}: {
  block: BlockOf<"comparison_chart">;
  domain: string;
}) {
  const [sortKey, setSortKey] = useState<"visibility" | "delta" | "mentions">(
    "visibility",
  );
  const [asc, setAsc] = useState(false);

  const sorted = useMemo(() => {
    return [...block.rows].sort((a, b) => {
      const x = a[sortKey];
      const y = b[sortKey];
      if (x == null) return y == null ? 0 : 1;
      if (y == null) return -1;
      return asc ? x - y : y - x;
    });
  }, [block.rows, sortKey, asc]);

  const chartData = sorted.map((r) => ({
    name: r.name,
    visibilityPct: r.visibility == null ? 0 : Math.round(r.visibility * 1000) / 10,
    own: r.own || r.domain.toLowerCase() === domain.toLowerCase(),
  }));

  return (
    <div className="ax-gen-comparison">
      {block.period && (
        <p className="ax-period">
          <CalendarDays size={12} />
          {dateLabel(block.period.from, false)} – {dateLabel(block.period.to)}
        </p>
      )}
      <div className="ax-chart" style={{ height: Math.max(150, Math.min(230, chartData.length * 34 + 26)) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 18, bottom: 4, left: 6 }}
          >
            <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="2 4" />
            <XAxis
              type="number"
              domain={[0, 100]}
              tickFormatter={(v) => `${v}%`}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={108}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
              }}
              formatter={(v) => [`${v}%`, "AI Visibility"]}
            />
            <Bar dataKey="visibilityPct" radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.own ? "var(--ax-series-own)" : "var(--chart-5)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="ax-table-wrap">
        <table className="ax-table ax-ranking">
          <thead>
            <tr>
              <th>Brand</th>
              {(
                [
                  ["visibility", "Visibility"],
                  ["delta", "Change"],
                  ["mentions", "Mentions"],
                ] as const
              ).map(([key, label]) => (
                <th key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (sortKey === key) setAsc((v) => !v);
                      else {
                        setSortKey(key);
                        setAsc(false);
                      }
                    }}
                  >
                    {label} <ArrowDownUp size={10} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const isOwn = r.own || r.domain.toLowerCase() === domain.toLowerCase();
              return (
                <tr key={r.domain} data-own={isOwn}>
                  <th scope="row">
                    <div>
                      <i>{r.name.charAt(0)}</i>
                      <span>{r.name}</span>
                      {isOwn && <small>You</small>}
                    </div>
                  </th>
                  <td>{pct(r.visibility)}</td>
                  <td>{r.delta == null ? "—" : points(r.delta)}</td>
                  <td>{number.format(r.mentions)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {block.note && <small className="ax-footnote">{block.note}</small>}
    </div>
  );
}

function CitationBreakdownBlock({
  block,
}: {
  block: BlockOf<"citation_breakdown">;
}) {
  const maxAnswers = Math.max(1, ...block.sources.map((s) => s.answers));
  return (
    <div className="ax-gen-citations">
      {block.period && (
        <p className="ax-period">
          <CalendarDays size={12} />
          {dateLabel(block.period.from, false)} – {dateLabel(block.period.to)} ·{" "}
          {block.firstPartyAnswers} first-party cited answers
        </p>
      )}
      <div className="ax-citation-rows">
        {block.sources.map((s) => (
          <div key={s.domain} className="ax-citation-row" data-own={Boolean(s.firstParty)}>
            <div className="ax-citation-meta">
              <strong>
                {s.domain}
                {s.firstParty && <span className="ax-chip-own">First-party</span>}
              </strong>
              <span>
                {s.answers} answers · {s.citations} citations
                {s.competitorOnly ? ` · ${s.competitorOnly} competitor-only` : ""}
              </span>
            </div>
            <div className="ax-citation-bar-track" aria-hidden="true">
              <div
                className="ax-citation-bar-fill"
                style={{ width: `${Math.max(4, Math.round((s.answers / maxAnswers) * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      {block.note && <small className="ax-footnote">{block.note}</small>}
    </div>
  );
}

function DataTableBlock({ block }: { block: BlockOf<"data_table"> }) {
  return (
    <div className="ax-gen-table">
      <div className="ax-table-wrap ax-data-scroll" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table className="ax-table">
          <thead>
            <tr>
              {block.columns.map((col) => (
                <th
                  key={col.key}
                  data-align={col.align ?? "left"}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, idx) => (
              <tr key={idx}>
                {block.columns.map((col, cIdx) => {
                  const val = row[col.key];
                  const formatted =
                    val == null
                      ? "—"
                      : typeof val === "number"
                        ? number.format(val)
                        : val;
                  return cIdx === 0 ? (
                    <th key={col.key} scope="row" data-align={col.align ?? "left"}>
                      {formatted}
                    </th>
                  ) : (
                    <td key={col.key} data-align={col.align ?? "left"}>
                      {formatted}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ax-gen-table-foot">
        {block.note && <small className="ax-footnote">{block.note}</small>}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() =>
            downloadCsv(
              `${block.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
              block.columns.map((c) => c.label),
              block.rows.map((r) => block.columns.map((c) => r[c.key] ?? "")),
            )
          }
        >
          <Download size={12} /> CSV
        </Button>
      </div>
    </div>
  );
}

function HistoricalTimelineBlock({
  block,
  onInspectSource,
}: {
  block: BlockOf<"historical_timeline">;
  onInspectSource?: (id: string) => void;
}) {
  return (
    <ol className="ax-gen-timeline">
      {block.items.map((item) => (
        <li key={item.id}>
          <div className="ax-gen-timeline-rail" aria-hidden="true">
            <span />
          </div>
          <div className="ax-gen-timeline-card">
            <header>
              <span className="ax-mem-cat">{humanize(item.category)}</span>
              {item.date && <time>{dateLabel(item.date)}</time>}
            </header>
            <h4>{item.title}</h4>
            <p>{item.summary}</p>
            {item.outcome && (
              <p className="ax-mem-influence">
                <BrainCircuit size={11} />
                <span>{item.outcome}</span>
              </p>
            )}
            {item.sourceId && onInspectSource && (
              <button
                type="button"
                className="ax-mem-source-btn"
                onClick={() => onInspectSource(item.sourceId!)}
              >
                Open record <ArrowUpRight size={11} />
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ActionPlanBlock({
  block,
  onAskFollowUp,
}: {
  block: BlockOf<"action_plan">;
  onAskFollowUp?: (prompt: string) => void;
}) {
  return (
    <ol className="ax-gen-actions">
      {block.items.map((item, idx) => (
        <li key={item.id} className="ax-gen-action-item">
          <div className="ax-gen-action-rank">
            <span className="ax-priority-tag" data-priority={item.priority}>
              {item.priority}
            </span>
            <span className="ax-rank">{String(idx + 1).padStart(2, "0")}</span>
          </div>
          <div className="ax-gen-action-body">
            <h4>{item.title}</h4>
            <p>{item.rationale}</p>
            {item.memoryNote && (
              <p className="ax-mem-influence">
                <BrainCircuit size={11} />
                <span>Memory context: {item.memoryNote}</span>
              </p>
            )}
            <div className="ax-gen-action-meta">
              <span>Effort: {item.effort}</span>
              <span>Confidence: {item.confidence}</span>
              {onAskFollowUp && (
                <button
                  type="button"
                  className="ax-inline-cta"
                  onClick={() =>
                    onAskFollowUp(
                      `Create a detailed execution plan and content brief for: ${item.title}`,
                    )
                  }
                >
                  Draft execution brief <ArrowRight size={11} />
                </button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ChecklistBlock({
  block,
  storageKey,
}: {
  block: BlockOf<"checklist">;
  storageKey: string;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of block.items) {
      if (item.defaultChecked) initial[item.id] = true;
    }
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) return { ...initial, ...(JSON.parse(saved) as Record<string, boolean>) };
    } catch {
      // Ignore storage failures.
    }
    return initial;
  });

  const doneCount = block.items.filter((i) => checked[i.id]).length;

  function toggle(id: string) {
    setChecked((curr) => {
      const next = { ...curr, [id]: !curr[id] };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }

  return (
    <div className="ax-gen-checklist">
      <div className="ax-checklist-progress">
        <span>
          {doneCount} of {block.items.length} completed
        </span>
        <div className="ax-checklist-bar" aria-hidden="true">
          <div
            style={{
              width: `${block.items.length ? Math.round((doneCount / block.items.length) * 100) : 0}%`,
            }}
          />
        </div>
      </div>
      <ul>
        {block.items.map((item) => {
          const isChecked = Boolean(checked[item.id]);
          return (
            <li key={item.id} data-checked={isChecked}>
              <button type="button" onClick={() => toggle(item.id)}>
                {isChecked ? <CheckSquare size={15} /> : <Square size={15} />}
                <span>
                  <strong>{item.label}</strong>
                  {item.detail && <small>{item.detail}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ContentBriefBlock({ block }: { block: BlockOf<"content_brief"> }) {
  const [copied, setCopied] = useState(false);

  async function copyBrief() {
    const md = [
      `# ${block.title}`,
      `**Target page:** ${block.targetPage}`,
      `**Angle:** ${block.angle}`,
      "",
      "## Outline",
      ...block.outline.map((line, i) => `${i + 1}. ${line}`),
      block.notes ? `\n## Notes\n${block.notes}` : "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  return (
    <div className="ax-gen-brief">
      <dl className="ax-fields">
        <div>
          <dt>Target page</dt>
          <dd>{block.targetPage}</dd>
        </div>
        <div>
          <dt>Angle</dt>
          <dd>{block.angle}</dd>
        </div>
      </dl>
      {!!block.outline.length && (
        <ol className="ax-highlights">
          {block.outline.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      )}
      {block.notes && <p className="ax-note">{block.notes}</p>}
      <Button type="button" variant="outline" size="xs" onClick={() => void copyBrief()}>
        {copied ? <Check size={12} /> : <Clipboard size={12} />}{" "}
        {copied ? "Copied brief" : "Copy brief"}
      </Button>
    </div>
  );
}

function EvidenceListBlock({
  block,
  onInspectSource,
}: {
  block: BlockOf<"evidence_list">;
  onInspectSource?: (id: string) => void;
}) {
  return (
    <div className="ax-gen-evidence">
      {block.items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="ax-source-list"
          onClick={() => onInspectSource?.(item.id)}
        >
          <FileText size={13} />
          <span>
            <strong>{item.title}</strong>
            <small>
              {humanize(item.kind)} · {dateLabel(item.at)}
            </small>
          </span>
          <ArrowUpRight size={12} />
        </button>
      ))}
    </div>
  );
}

export function GenerativeUiBlockView({
  block,
  context,
}: {
  block: AxiomUiBlock;
  context: GenUiContext;
}) {
  const decide: Decide | undefined =
    block.type === "approval_request" && context.onDecideApproval
      ? (approvalId, decision, reason) =>
          context.onDecideApproval!(
            block.investigationId,
            approvalId,
            decision,
            reason,
          )
      : undefined;

  return (
    <section
      className="ax-gen-block"
      data-block-type={block.type}
      aria-label={block.title}
    >
      <header className="ax-gen-block-head">
        <div>
          <h4>{block.title}</h4>
          {block.subtitle && <p>{block.subtitle}</p>}
        </div>
        {block.artifactId && context.onOpenArtifact && !context.compact && (
          <button
            type="button"
            className="ax-gen-expand-btn"
            title="Open in artifact workspace"
            onClick={() => context.onOpenArtifact!(block.artifactId!)}
          >
            <Maximize2 size={12} />
            <span>Workspace</span>
          </button>
        )}
      </header>
      <div className="ax-gen-block-body">
        {block.type === "metric_summary" && <MetricSummaryBlock block={block} />}
        {block.type === "line_chart" && <LineChartBlock block={block} />}
        {block.type === "bar_chart" && <BarChartBlock block={block} />}
        {block.type === "comparison_chart" && (
          <ComparisonChartBlock block={block} domain={context.domain} />
        )}
        {block.type === "citation_breakdown" && (
          <CitationBreakdownBlock block={block} />
        )}
        {block.type === "data_table" && <DataTableBlock block={block} />}
        {block.type === "historical_timeline" && (
          <HistoricalTimelineBlock
            block={block}
            onInspectSource={context.onInspectSource}
          />
        )}
        {block.type === "memory_cards" && (
          <div className="ax-mem-cards">
            {block.memories.map((m) => (
              <article key={m.id} className="ax-mem-item">
                <header className="ax-mem-item-head">
                  <span className="ax-mem-cat">{humanize(m.category)}</span>
                  {m.at && <time>{dateLabel(m.at)}</time>}
                </header>
                <h4 className="ax-mem-item-title">{m.title}</h4>
                <p className="ax-mem-item-text">{m.text}</p>
              </article>
            ))}
          </div>
        )}
        {block.type === "action_plan" && (
          <ActionPlanBlock
            block={block}
            onAskFollowUp={context.onAskFollowUp}
          />
        )}
        {block.type === "checklist" && (
          <ChecklistBlock
            block={block}
            storageKey={`marrai:checklist:${context.turnId ?? "chat"}:${block.id}`}
          />
        )}
        {block.type === "content_brief" && <ContentBriefBlock block={block} />}
        {block.type === "evidence_list" && (
          <EvidenceListBlock
            block={block}
            onInspectSource={context.onInspectSource}
          />
        )}
        {block.type === "approval_request" && (
          <ApprovalCard
            approval={{
              id: block.approvalId,
              action: block.action,
              title: block.title,
              description: block.description,
              status: block.status,
              decidedAt: block.decidedAt,
              resultId: block.resultId,
            }}
            decide={decide}
            inspect={(id) => context.onInspectSource?.(id)}
          />
        )}
      </div>
    </section>
  );
}

export function GenerativeUiList({
  blocks,
  context,
}: {
  blocks: AxiomUiBlock[];
  context: GenUiContext;
}) {
  if (!blocks.length) return null;
  return (
    <div className="ax-gen-list">
      {blocks.map((block) => (
        <GenerativeUiBlockView key={block.id} block={block} context={context} />
      ))}
    </div>
  );
}
