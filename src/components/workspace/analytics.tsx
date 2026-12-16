"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  Globe2,
  Info,
  Link2,
  ListOrdered,
  MapPin,
  MessageSquareText,
  Radar,
  Search,
  SlidersHorizontal,
  UsersRound,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  aggregateVisibility,
  platformLabel,
  type AnalyticsMetric,
  type AnalyticsQuery,
  type Snapshot,
  type SourceType,
  type VisibilityAnalytics,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { percent } from "./metrics";
import { DashboardSelect } from "./select";

export type LoadAnalytics = (
  query: AnalyticsQuery,
) => Promise<VisibilityAnalytics>;
const colors = ["#4d79e6", "#d6a653", "#73a79a", "#ba87b9", "#ea947a"];
const dateRanges = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];
const originLabel: Record<AnalyticsQuery["origin"], string> = {
  live: "Live captures",
  imported: "Imported data",
  synthetic: "Simulated data",
  combined: "Imported + simulated",
};
const originNote: Record<AnalyticsQuery["origin"], string> = {
  live: "Live captures",
  imported: "Measured imports",
  synthetic: "Simulated observations",
  combined: "Includes simulated answers",
};
function OriginFilter({
  data,
  origin,
  onChange,
}: {
  data: VisibilityAnalytics | undefined;
  origin: AnalyticsQuery["origin"];
  onChange: (origin: AnalyticsQuery["origin"]) => void;
}) {
  const options = new Set<AnalyticsQuery["origin"]>([
    "live",
    "imported",
    ...(data?.options.origins ?? []),
    origin,
  ]);
  if (options.has("synthetic") && data?.options.origins?.includes("imported"))
    options.add("combined");
  return (
    <DashboardSelect
      label="Data origin"
      icon={<SlidersHorizontal />}
      value={origin}
      onValueChange={(value) => onChange(value as AnalyticsQuery["origin"])}
      options={[...options].map((value) => ({
        value,
        label: originLabel[value],
      }))}
    />
  );
}
const types: Record<SourceType, { label: string; color: string }> = {
  first_party: { label: "Your website", color: "#4d79e6" },
  competitor: { label: "Competitors", color: "#ba87b9" },
  community: { label: "Community", color: "#d6a653" },
  reference: { label: "Reference", color: "#73a79a" },
  other: { label: "Other websites", color: "#c8cdd6" },
};
const date = (at: string) =>
  new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const position = (n: number | null) => (n === null ? "—" : n.toFixed(1));
const country = (id: string) =>
  id === "default"
    ? "Provider default"
    : new Intl.DisplayNames(["en"], { type: "region" }).of(id) || id;
const queryKey = (q: AnalyticsQuery) =>
  JSON.stringify([
    q.days,
    q.platform || "",
    q.country || "",
    q.promptId || "",
    q.origin,
  ]);

function useAnalytics(
  s: Snapshot,
  query: AnalyticsQuery,
  load?: LoadAnalytics,
) {
  const [remote, setRemote] = useState<{
    key: string;
    data?: VisibilityAnalytics;
    error?: string;
  }>();
  const key = queryKey(query);
  const initial =
    s.analytics && queryKey(s.analytics.query) === key
      ? s.analytics
      : undefined;
  const synthetic = useMemo(
    () =>
      s.analyticsPreview
        ? aggregateVisibility(
            s.analyticsPreview.brands,
            s.analyticsPreview.observations,
            query,
            s.analyticsPreview.now,
          )
        : undefined,
    [s.analyticsPreview, query],
  );
  useEffect(() => {
    if (synthetic || initial || !load) return;
    let active = true;
    load(query)
      .then((data) => {
        if (active) setRemote({ key, data });
      })
      .catch((e: unknown) => {
        if (active)
          setRemote({
            key,
            error:
              e instanceof Error
                ? e.message
                : "Could not load visibility data.",
          });
      });
    return () => {
      active = false;
    };
  }, [load, key, query, synthetic, initial, s]);
  return {
    data:
      synthetic ?? initial ?? (remote?.key === key ? remote.data : undefined),
    error: remote?.key === key ? remote.error : undefined,
  };
}

function Delta({
  value,
  inverse = false,
  points = true,
}: {
  value: number | null;
  inverse?: boolean;
  points?: boolean;
}) {
  if (value === null)
    return (
      <span className="text-[11px] text-muted-foreground">No prior data</span>
    );
  if (Math.abs(value) < 0.0005)
    return <span className="text-[11px] text-muted-foreground">No change</span>;
  const Icon = value > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${value > 0 !== inverse ? "text-emerald-600" : "text-rose-500"}`}
    >
      <Icon size={11} />
      {(Math.abs(value) * (points ? 100 : 1)).toFixed(1)}
      {points ? " pp" : ""}
    </span>
  );
}
export function BrandMark({
  name,
  color,
  small = false,
}: {
  name: string;
  color: string;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`brand-mark ${small ? "small" : ""}`}
      style={{ color, background: `${color}16` }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="analytics-empty">
      <span className="grid size-11 place-items-center rounded-xl border bg-white">
        <Radar size={20} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function exportCsv(data: VisibilityAnalytics) {
  const rows: (string | number | null)[][] = [
    [
      "Brand",
      "Domain",
      "Visibility (%)",
      "Share of voice (%)",
      "Average position",
      "Mentioned answers",
      "Cited answers",
      "Completed answers",
      "From (UTC)",
      "To (UTC)",
      "Platform",
      "Market",
      "Prompt",
      "Origin",
    ],
    ...data.brands.map((b) => [
      b.name,
      b.domain,
      b.visibility === null ? null : b.visibility * 100,
      b.shareOfVoice === null ? null : b.shareOfVoice * 100,
      b.position,
      b.mentionedAnswers,
      b.citedAnswers,
      data.summary.completed,
      data.from,
      data.to,
      data.query.platform || "All platforms",
      data.query.country || "All markets",
      data.query.promptId || "All prompts",
      data.query.origin,
    ]),
  ];
  const csv = rows
    .map((r) =>
      r
        .map((v) => {
          const text = String(v ?? "");
          return `"${(/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `visibility-${data.from}-${data.to}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnalyticsDashboard({
  s,
  load,
  inspect,
  mode = "overview",
  promptManager,
  onTrack,
  investigate,
}: {
  s: Snapshot;
  load?: LoadAnalytics;
  inspect: (id: string) => void;
  mode?: "overview" | "visibility";
  promptManager?: ReactNode;
  onTrack?: () => void;
  investigate: (task: string) => void;
}) {
  const [query, setQuery] = useState<AnalyticsQuery>({
    days: 30,
    origin:
      s.analytics?.query.origin ?? (s.project.demo ? "synthetic" : "live"),
  });
  const [view, setView] = useState<"performance" | "prompts" | "answers">(
    "performance",
  );
  const { data, error } = useAnalytics(s, query, load);
  const options = data?.options ?? s.analytics?.options;
  const change = (patch: Partial<AnalyticsQuery>) =>
    setQuery((q) => ({ ...q, ...patch }));
  const filterPrompt = (id: string) => {
    change({ promptId: id || undefined });
    setView("answers");
  };
  return (
    <div className="analytics space-y-5">
      <div className="analytics-toolbar">
        <div className="analytics-filters">
          <DashboardSelect
            label="Date range"
            icon={<CalendarDays />}
            value={String(query.days)}
            onValueChange={(v) =>
              change({ days: Number(v) as AnalyticsQuery["days"] })
            }
            options={dateRanges}
          />
          <DashboardSelect
            label="Filter by platform"
            icon={<Globe2 />}
            value={query.platform || ""}
            onValueChange={(v) => change({ platform: v || undefined })}
            options={[
              { value: "", label: "All platforms" },
              ...(options?.platforms ?? []).map((p) => ({
                value: p.id,
                label: p.label,
              })),
            ]}
          />
          <DashboardSelect
            label="Filter by market"
            icon={<MapPin />}
            value={query.country || ""}
            onValueChange={(v) => change({ country: v || undefined })}
            options={[
              { value: "", label: "All markets" },
              ...(options?.countries ?? []).map((c) => ({
                value: c,
                label: country(c),
              })),
            ]}
          />
          <DashboardSelect
            label="Filter by prompt"
            icon={<MessageSquareText />}
            className="analytics-prompt-filter"
            value={query.promptId || ""}
            onValueChange={(v) => change({ promptId: v || undefined })}
            options={[
              { value: "", label: "All prompts" },
              ...s.prompts.map((p) => ({ value: p.id, label: p.title })),
            ]}
          />
          {!s.project.demo && (
            <OriginFilter
              data={data ?? s.analytics}
              origin={query.origin}
              onChange={(origin) =>
                change({ origin, platform: undefined, country: undefined })
              }
            />
          )}
        </div>
        <Button
          variant="outline"
          disabled={!data?.summary.completed}
          onClick={() => data && exportCsv(data)}
        >
          <Download size={13} />
          Export
        </Button>
      </div>
      {mode === "visibility" && (
        <div className="analytics-tabs" aria-label="Visibility views">
          {(
            [
              ["performance", "Performance", Eye],
              ["prompts", "Prompts", MessageSquareText],
              ["answers", "Responses", ListOrdered],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              <Icon size={14} />
              {label}
              {id === "prompts" && (
                <span>
                  {s.prompts.filter((p) => p.status === "active").length}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-100 bg-red-50 p-4 text-red-800"
        >
          {error}
          <button
            className="ml-3 underline"
            onClick={() => setQuery((q) => ({ ...q }))}
          >
            Try again
          </button>
        </div>
      ) : !data ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading visibility analytics</span>
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-80 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : (
        <>
          {view === "performance" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span
                    className={`size-1.5 rounded-full ${data.summary.completed ? "bg-emerald-500" : "bg-zinc-300"}`}
                  />
                  {data.summary.completed.toLocaleString()} completed answers
                  <span className="px-1 text-zinc-300">/</span>
                  {date(data.from)} – {date(data.to)}
                  <span className="text-zinc-400">UTC</span>
                </span>
                <span className="flex items-center gap-1">
                  {data.summary.pending > 0 && (
                    <>
                      <button
                        className="hover:underline"
                        onClick={() => setView("answers")}
                      >
                        {data.summary.pending} capturing
                      </button>
                      ·
                    </>
                  )}
                  {data.summary.failed > 0 && (
                    <>
                      <button
                        className="hover:underline"
                        onClick={() => setView("answers")}
                      >
                        {data.summary.failed} failed
                      </button>
                      ·
                    </>
                  )}
                  {originNote[data.query.origin]}
                </span>
              </div>
              <Summary data={data} />
              {data.summary.completed ? (
                <>
                  <VisibilityBrief
                    data={data}
                    domain={s.project.domain}
                    investigate={investigate}
                  />
                  <div className="analytics-main-grid">
                    <VisibilityTrend data={data} />
                    <BrandRankings data={data} />
                  </div>
                  <div className="analytics-main-grid">
                    <Sources data={data} />
                    <SourceMix data={data} />
                  </div>
                  <div className="analytics-main-grid">
                    <PromptPerformance data={data} onSelect={filterPrompt} />
                    <Platforms
                      data={data}
                      onSelect={(platform) => change({ platform })}
                    />
                  </div>
                </>
              ) : (
                <section className="analytics-card">
                  <Empty title="Your AI visibility starts here">
                    {query.promptId || query.platform || query.country
                      ? "No completed answers match these filters. Try another selection or capture a new answer."
                      : "Track the questions your customers ask. Your first capture will reveal the brands and sources AI recommends."}
                  </Empty>
                  <div className="mb-7 flex justify-center">
                    <Button
                      onClick={() =>
                        mode === "visibility" ? setView("prompts") : onTrack?.()
                      }
                    >
                      <MessageSquareText size={14} />
                      Track prompts
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
          {view === "prompts" && promptManager}
          {view === "answers" && (
            <>
              {mode === "overview" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setView("performance")}
                >
                  <ArrowLeft size={14} />
                  Back to overview
                </Button>
              )}
              <Responses
                data={data}
                inspect={inspect}
                onClear={() => change({ promptId: undefined })}
              />
            </>
          )}
          <details className="analytics-methodology">
            <summary>
              <Info size={13} />
              How these metrics are calculated
            </summary>
            <div className="grid gap-3 text-xs leading-relaxed text-muted-foreground sm:grid-cols-2">
              <p>
                <strong>Visibility</strong> is the percentage of completed
                answers that mention a tracked brand. Share of voice is the
                brand’s share of all tracked brand mentions. Repeated mentions
                count toward share of voice, not visibility.
              </p>
              <p>
                <strong>First-party citation rate</strong> uses answers with
                citation data and counts those citing your domain or a
                subdomain. All observed citations count distinct cited URLs per
                answer across domains. Citation coverage shows how many answers
                supplied citation data, including answers with zero citations.
              </p>
              <p>
                <strong>Recommendation rate</strong> uses answers with an
                explicit recommendation judgment. Average position uses explicit
                numbered brand lists. A dash means no eligible observations.
              </p>
              <p>
                <strong>Change</strong> compares the selected period with the
                previous {query.days} days using the same filters. Rates are
                sample-weighted across selected platforms and prompts. Samples
                can vary between periods. Missing days remain gaps.
              </p>
            </div>
          </details>
        </>
      )}
      {mode === "visibility" && view === "performance" && (
        <div className="flex items-center justify-between rounded-xl border border-dashed px-5 py-4">
          <div>
            <h3 className="text-sm!">Build your prompt coverage</h3>
            <p className="text-xs text-muted-foreground">
              Capture the questions that matter to your customers.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setView("prompts")}
          >
            Manage prompts
            <ChevronRight size={13} />
          </Button>
        </div>
      )}
    </div>
  );
}

function VisibilityBrief({
  data,
  domain,
  investigate,
}: {
  data: VisibilityAnalytics;
  domain: string;
  investigate: (task: string) => void;
}) {
  const s = data.summary;
  const ask = (task: string) =>
    investigate(
      `${task} Use the project evidence for ${domain} and check the ${originLabel[data.query.origin].toLowerCase()} selection from ${data.from} through ${data.to} UTC. ${data.query.platform ? `Focus on ${platformLabel(data.query.platform)}. ` : ""}${data.query.country ? `Market ${country(data.query.country)}.` : ""}`,
    );
  const citationGap = s.recommendedWithoutFirstPartyCitation > 0;
  const focus = data.prompts.find(
    (prompt) => prompt.id === data.query.promptId,
  );
  const change = s.visibility.delta;
  return (
    <section
      className="analytics-card analytics-brief"
      aria-label="Visibility briefing"
    >
      <div className="min-w-0">
        <h3>
          {citationGap
            ? "Recommendations without first-party citations"
            : "Search visibility briefing"}
        </h3>
        {citationGap ? (
          <p>
            {s.recommendedWithoutFirstPartyCitation} of{" "}
            {s.recommendedWithCitationCoverage} recommendations with citation
            data omitted a link to your domain.
          </p>
        ) : (
          <p>
            {s.mentionedAnswers} of {s.completed} answers mentioned your brand.{" "}
            {change === null
              ? "There is no comparable prior window."
              : Math.abs(change) < 0.0005
                ? "Mention rate held steady."
                : `Mention rate moved ${change > 0 ? "up" : "down"} ${Math.abs(change * 100).toFixed(1)} percentage points from the prior window.`}
          </p>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            ask(
              `${citationGap ? "Investigate the gap between recommendations and first-party citations. Separate each possible explanation from observed evidence." : "Investigate the visibility results and propose one measurable next step."}${focus ? ` Prompt: ${focus.prompt}` : ""}`.slice(
                0,
                750,
              ),
            )
          }
        >
          <Radar size={14} /> Investigate with Axiom
        </Button>
      </div>
      <dl className="analytics-coverage">
        <div>
          <dt>Citation data available</dt>
          <dd>
            {s.citationSamples} / {s.completed}
          </dd>
        </div>
        <div>
          <dt>Answers with any citation</dt>
          <dd>{s.answersWithCitations}</dd>
        </div>
        <div>
          <dt>All observed citations</dt>
          <dd>{s.observedCitations.toLocaleString()}</dd>
        </div>
      </dl>
    </section>
  );
}

function Summary({ data }: { data: VisibilityAnalytics }) {
  const s = data.summary;
  const items: {
    label: string;
    icon: ReactNode;
    metric: AnalyticsMetric;
    hint: string;
    rank?: boolean;
  }[] = [
    {
      label: "Brand mentions",
      icon: <Eye size={14} />,
      metric: s.visibility,
      hint: `${s.mentionedAnswers} of ${s.completed} answers mention your brand`,
    },
    {
      label: "Share of voice",
      icon: <MessageSquareText size={14} />,
      metric: s.shareOfVoice,
      hint: "Your share of tracked brand mentions",
    },
    {
      label: "First-party citation rate",
      icon: <Link2 size={14} />,
      metric: s.citationRate,
      hint: `${s.citedAnswers} of ${s.citationSamples} citation-eligible answers`,
    },
    {
      label: "Brand recommendations",
      icon: <Check size={14} />,
      metric: s.recommendationRate,
      hint: s.recommendationSamples
        ? `${s.recommendedAnswers} of ${s.recommendationSamples} judged answers`
        : "No recommendation judgments",
    },
    {
      label: "Average position",
      icon: <ListOrdered size={14} />,
      metric: s.position,
      hint: `${s.rankedAnswers} explicitly ranked answers · lower is better`,
      rank: true,
    },
  ];
  return (
    <section
      className="analytics-summary visibility-summary"
      aria-label="Visibility metrics"
    >
      {items.map((item) => (
        <div className="analytics-stat" key={item.label}>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {item.icon}
            {item.label}
          </span>
          <div className="my-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <strong>
              {item.rank
                ? position(item.metric.value)
                : percent(item.metric.value)}
            </strong>
            <Delta
              value={item.metric.delta}
              inverse={item.rank}
              points={!item.rank}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">{item.hint}</p>
        </div>
      ))}
    </section>
  );
}

function VisibilityTrend({ data }: { data: VisibilityAnalytics }) {
  const [metric, setMetric] = useState<"visibility" | "position">("visibility");
  const [hidden, setHidden] = useState<string[]>([]);
  const brands = [...data.brands].sort(
    (a, b) => Number(b.own) - Number(a.own) || a.domain.localeCompare(b.domain),
  );
  const plotted = data.trend.map((p) => ({
    at: p.at,
    ...Object.fromEntries(brands.map((b, i) => [`brand${i}`, p[metric][b.id]])),
  }));
  const hasRanks = data.brands.some((b) => b.rankedAnswers);
  const ownIndex = Math.max(
    0,
    brands.findIndex((b) => b.own),
  );
  return (
    <section
      className="analytics-card trend-card"
      aria-label="Visibility over time"
    >
      <div className="analytics-card-head">
        <div>
          <h3>Visibility over time</h3>
          <p>How often AI puts your brand in the conversation</p>
        </div>
        <div className="analytics-segment">
          {(["visibility", "position"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMetric(m)}
              aria-pressed={metric === m}
            >
              {m === "visibility" ? "Visibility" : "Position"}
            </button>
          ))}
        </div>
      </div>
      {metric === "position" && !hasRanks ? (
        <Empty title="No explicit rankings yet">
          Positions appear when a captured answer includes a numbered list of
          brands.
        </Empty>
      ) : (
        <div className="analytics-chart">
          <ResponsiveContainer width="100%" height={248}>
            <ComposedChart
              data={plotted}
              margin={{ top: 14, right: 16, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id="trend-own-area" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={colors[ownIndex % colors.length]}
                    stopOpacity={0.16}
                  />
                  <stop
                    offset="100%"
                    stopColor={colors[ownIndex % colors.length]}
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="#eef1f4"
                strokeDasharray="3 5"
              />
              <XAxis
                dataKey="at"
                tickFormatter={date}
                axisLine={false}
                tickLine={false}
                minTickGap={44}
                tickMargin={12}
                tick={{ fontSize: 10, fill: "#8a9099" }}
                interval="preserveStartEnd"
              />
              <YAxis
                width={43}
                domain={metric === "visibility" ? [0, 1] : [1, "dataMax"]}
                reversed={metric === "position"}
                tickCount={5}
                tickFormatter={
                  metric === "visibility" ? percent : (n) => String(n)
                }
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10, fill: "#8a9099" }}
              />
              <Tooltip
                cursor={{ stroke: "#d9dee4", strokeDasharray: "3 3" }}
                labelFormatter={(at) => date(String(at))}
                formatter={(v) =>
                  typeof v === "number"
                    ? metric === "visibility"
                      ? percent(v)
                      : v.toFixed(1)
                    : "—"
                }
                contentStyle={{
                  background: "#24272d",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontSize: 11,
                  padding: "12px 14px",
                  boxShadow: "0 8px 30px #0002",
                }}
                itemStyle={{ padding: "3px 0" }}
                labelStyle={{ color: "#b9bec7", marginBottom: 6 }}
              />
              {brands.map((b, i) => {
                const color = colors[i % colors.length];
                const sparse = data.trend.filter((p) => p.responses).length < 4;
                const dot = sparse ? { r: 2.5, strokeWidth: 0 } : false;
                if (b.own && metric === "visibility")
                  return (
                    <Area
                      key={b.id}
                      name={b.name}
                      dataKey={`brand${i}`}
                      type="monotone"
                      stroke={color}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="url(#trend-own-area)"
                      hide={hidden.includes(b.id)}
                      dot={dot}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  );
                return (
                  <Line
                    key={b.id}
                    name={b.name}
                    dataKey={`brand${i}`}
                    type="monotone"
                    stroke={color}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    hide={hidden.includes(b.id)}
                    dot={dot}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                );
              })}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="analytics-legend">
        {brands.map((b, i) => (
          <button
            key={b.id}
            aria-pressed={!hidden.includes(b.id)}
            onClick={() =>
              setHidden((h) =>
                h.includes(b.id) ? h.filter((v) => v !== b.id) : [...h, b.id],
              )
            }
          >
            <span style={{ background: colors[i % colors.length] }} />
            {b.name}
            {b.own && <em>You</em>}
          </button>
        ))}
      </div>
    </section>
  );
}

function BrandRankings({ data }: { data: VisibilityAnalytics }) {
  const [sort, setSort] = useState<"visibility" | "position">("visibility");
  const palette = [...data.brands].sort(
    (a, b) => Number(b.own) - Number(a.own) || a.domain.localeCompare(b.domain),
  );
  const rows = [...data.brands].sort((a, b) =>
    sort === "position"
      ? (a.position ?? Infinity) - (b.position ?? Infinity)
      : (b.visibility ?? -1) - (a.visibility ?? -1),
  );
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Competitive landscape</h3>
          <p>Your brand alongside tracked competitors</p>
        </div>
        <span className="analytics-count">{rows.length} brands</span>
      </div>
      <div className="analytics-table-scroll">
        <table className="analytics-table brand-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Brand</th>
              <th>
                <button
                  onClick={() => setSort("visibility")}
                  aria-label="Sort brands by visibility"
                >
                  Visibility{sort === "visibility" && <ChevronDown size={11} />}
                </button>
              </th>
              <th>
                <button
                  onClick={() => setSort("position")}
                  aria-label="Sort brands by position"
                >
                  Position{sort === "position" && <ChevronDown size={11} />}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b, i) => (
              <tr key={b.id} className={b.own ? "is-own" : ""}>
                <td className="text-muted-foreground">{i + 1}</td>
                <td>
                  <span className="flex items-center gap-2">
                    <BrandMark
                      small
                      name={b.name}
                      color={
                        colors[
                          palette.findIndex((p) => p.id === b.id) %
                            colors.length
                        ]
                      }
                    />
                    <span className="max-w-32 truncate" title={b.domain}>
                      {b.name}
                    </span>
                    {b.own && <span className="you-tag">You</span>}
                  </span>
                </td>
                <td>
                  <span className="font-semibold">{percent(b.visibility)}</span>
                  <span className="mt-0.5 block">
                    <Delta value={b.delta} />
                  </span>
                </td>
                <td title={`${b.rankedAnswers} explicitly ranked answers`}>
                  {position(b.position)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="analytics-footnote">
        Position is measured within explicit AI answer rankings.
      </p>
    </section>
  );
}

function Sources({ data }: { data: VisibilityAnalytics }) {
  const [view, setView] = useState<"domains" | "pages">("domains");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const rows = (view === "domains" ? data.sources : data.pages).filter((r) =>
    ("url" in r ? r.url : r.domain)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Citation sources</h3>
          <p>The websites shaping AI answers</p>
        </div>
        <div className="analytics-segment">
          <button
            aria-pressed={view === "domains"}
            onClick={() => setView("domains")}
          >
            Domains
          </button>
          <button
            aria-pressed={view === "pages"}
            onClick={() => setView("pages")}
          >
            URLs
          </button>
        </div>
      </div>
      <label className="analytics-search">
        <Search size={13} />
        <input
          aria-label="Search citation sources"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search sources…"
        />
      </label>
      {rows.length ? (
        <div className="analytics-table-scroll">
          <table className="analytics-table">
            <thead>
              <tr>
                <th>{view === "domains" ? "Domain" : "Source URL"}</th>
                <th>Type</th>
                <th>Used</th>
                <th>Answers</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, expanded ? 100 : 5).map((r) => (
                <tr key={"url" in r ? r.url : r.domain}>
                  <td>
                    <a
                      href={"url" in r ? r.url : `https://${r.domain}`}
                      target="_blank"
                      rel="noreferrer"
                      className="source-link"
                    >
                      <BrandMark
                        small
                        name={r.domain}
                        color={types[r.type].color}
                      />
                      <span title={"url" in r ? r.url : r.domain}>
                        {"url" in r
                          ? r.url.replace(/^https?:\/\//, "")
                          : r.domain}
                      </span>
                      <ArrowUpRight size={11} />
                    </a>
                  </td>
                  <td>
                    <span
                      className="source-type"
                      style={{
                        color: types[r.type].color,
                        background: `${types[r.type].color}12`,
                      }}
                    >
                      {types[r.type].label}
                    </span>
                  </td>
                  <td className="font-medium">{percent(r.usage)}</td>
                  <td className="text-muted-foreground">{r.answers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-5 py-12 text-center text-xs text-muted-foreground">
          {search
            ? "No sources match your search."
            : "No citations observed in these answers."}
        </div>
      )}
      <div className="analytics-table-footer">
        <span>
          {rows.length} {view} · usage across {data.summary.citationSamples}{" "}
          eligible answers
        </span>
        {rows.length > 5 && (
          <button onClick={() => setExpanded(!expanded)}>
            {expanded
              ? "Show less"
              : `View ${Math.min(rows.length, 100)} ${view}`}
            <ChevronRight size={12} />
          </button>
        )}
      </div>
    </section>
  );
}

function SourceMix({ data }: { data: VisibilityAnalytics }) {
  const mix = Object.entries(types)
    .map(([key, type]) => ({
      ...type,
      key,
      count: data.sources
        .filter((s) => s.type === key)
        .reduce((n, s) => n + s.citations, 0),
    }))
    .filter((t) => t.count);
  const total = mix.reduce((n, t) => n + t.count, 0);
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Sources by type</h3>
          <p>Where the cited information comes from</p>
        </div>
        <Info size={13} className="text-zinc-400" />
      </div>
      <div className="source-mix">
        <div className="relative h-44 w-44 shrink-0">
          {total ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={mix}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={61}
                  outerRadius={76}
                  paddingAngle={3}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {mix.map((m) => (
                    <Cell key={m.key} fill={m.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v) => `${v} citations`}
                  contentStyle={{ borderRadius: 8, fontSize: 11 }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="absolute inset-3 rounded-full border-15 border-muted" />
          )}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <strong className="text-[29px] font-medium tracking-tight">
              {total}
            </strong>
            <span className="text-[10px] text-muted-foreground">Citations</span>
          </div>
        </div>
        <div className="w-full space-y-3 px-1">
          {mix.map((m) => (
            <div key={m.key} className="flex items-center gap-2 text-xs">
              <span
                className="size-2 rounded-full"
                style={{ background: m.color }}
              />
              <span className="text-muted-foreground">{m.label}</span>
              <span className="ml-auto font-medium tabular-nums">
                {percent(m.count / total)}
              </span>
            </div>
          ))}
          {!total && (
            <p className="text-center text-xs text-muted-foreground">
              Waiting for citation data
            </p>
          )}
        </div>
      </div>
      <p className="analytics-footnote">
        One citation per unique URL per answer.
      </p>
    </section>
  );
}

function PromptPerformance({
  data,
  onSelect,
}: {
  data: VisibilityAnalytics;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Prompt performance</h3>
          <p>Understand which conversations you’re part of</p>
        </div>
        <span className="analytics-count">{data.prompts.length} prompts</span>
      </div>
      <div className="analytics-table-scroll">
        <table className="analytics-table">
          <thead>
            <tr>
              <th>Prompt</th>
              <th>Visibility</th>
              <th>Answers</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.prompts.map((p) => (
              <tr key={p.id}>
                <td>
                  <button
                    className="prompt-link"
                    onClick={() => onSelect(p.id)}
                  >
                    {p.prompt}
                  </button>
                </td>
                <td className="font-medium">{percent(p.visibility)}</td>
                <td className="text-muted-foreground">{p.answers}</td>
                <td>
                  <button
                    aria-label={`Inspect answers: ${p.prompt}`}
                    onClick={() => onSelect(p.id)}
                  >
                    <ArrowUpRight size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Platforms({
  data,
  onSelect,
}: {
  data: VisibilityAnalytics;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Platform breakdown</h3>
          <p>Your visibility across AI search</p>
        </div>
      </div>
      <div className="space-y-5 px-5 pb-5">
        {data.platforms.map((p, i) => (
          <button
            className="block w-full text-left"
            key={p.id}
            onClick={() => onSelect(p.id)}
          >
            <span className="mb-2 flex items-center gap-2 text-xs">
              <BrandMark small name={p.label} color={colors[i]} />
              <span className="font-medium">{p.label}</span>
              <span className="ml-auto font-semibold">
                {percent(p.visibility)}
              </span>
              <ChevronRight size={12} className="text-muted-foreground" />
            </span>
            <span className="block h-1 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(p.visibility ?? 0) * 100}%`,
                  background: colors[i % colors.length],
                }}
              />
            </span>
            <span className="mt-1.5 block text-[10px] text-muted-foreground">
              {p.answers} answers · {percent(p.citationRate)} first-party
              citation rate
              {p.recommendationRate !== null &&
                ` · ${percent(p.recommendationRate)} recommended`}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Responses({
  data,
  inspect,
  onClear,
}: {
  data: VisibilityAnalytics;
  inspect: (id: string) => void;
  onClear: () => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const own = data.brands.find((b) => b.own)?.id;
  const rows = data.recent.filter(
    (r) =>
      r.prompt.toLowerCase().includes(search.toLowerCase()) &&
      (!status || r.status === status),
  );
  return (
    <section className="analytics-card" aria-label="Recent answers">
      <div className="analytics-card-head">
        <div>
          <h3>Recent answers</h3>
          <p>Inspect captured responses and the evidence behind your metrics</p>
        </div>
        {data.query.promptId && (
          <button
            className="text-xs text-muted-foreground underline"
            onClick={onClear}
          >
            Clear prompt
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <label className="analytics-search m-0! flex-1">
          <Search size={13} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search responses…"
            aria-label="Search responses"
          />
        </label>
        <DashboardSelect
          label="Response status"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "", label: "All statuses" },
            { value: "completed", label: "Completed" },
            { value: "queued", label: "Queued" },
            { value: "running", label: "Running" },
            { value: "failed", label: "Failed" },
          ]}
        />
      </div>
      {rows.length ? (
        <div className="analytics-table-scroll">
          <table className="analytics-table response-table">
            <thead>
              <tr>
                <th>Prompt</th>
                <th>Platform</th>
                <th>Brand</th>
                <th>Citations</th>
                <th>Captured</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button
                      className="prompt-link"
                      onClick={() => inspect(r.id)}
                    >
                      {r.prompt}
                      <ArrowUpRight size={12} />
                    </button>
                  </td>
                  <td>
                    <span className="block text-xs">
                      {platformLabel(r.platform)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {country(r.country)}
                    </span>
                  </td>
                  <td>
                    {r.status !== "completed" ? (
                      "—"
                    ) : r.mentions.some((m) => m.brandId === own) ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                        <Check size={12} />
                        Mentioned
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Absent
                      </span>
                    )}
                    {typeof r.recommended === "boolean" &&
                      r.status === "completed" && (
                        <span className="block text-[10px] text-muted-foreground">
                          {r.recommended ? "Recommended" : "No recommendation"}
                        </span>
                      )}
                  </td>
                  <td>{r.citationsObserved ? r.citations.length : "—"}</td>
                  <td className="text-xs text-muted-foreground">
                    {date(r.at)}
                  </td>
                  <td>
                    <span className={`response-status ${r.status}`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No matching responses">
          Try another prompt, platform, date range, or status.
        </Empty>
      )}
      <p className="analytics-footnote">
        Showing up to 25 latest answers in this selection. Metrics include the
        entire selected period.
      </p>
    </section>
  );
}

const relative = (at: string) => {
  const diff = Date.now() - Date.parse(at);
  if (!Number.isFinite(diff)) return "";
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

export function CompetitorDashboard({
  s,
  load,
  inspect,
  investigate,
}: {
  s: Snapshot;
  load?: LoadAnalytics;
  inspect: (id: string) => void;
  investigate: (task: string) => void;
}) {
  const [query, setQuery] = useState<AnalyticsQuery>({
    days: 30,
    origin:
      s.analytics?.query.origin ?? (s.project.demo ? "synthetic" : "live"),
  });
  const [focusId, setFocusId] = useState("");
  const [chartView, setChartView] = useState<"line" | "bar">("line");
  const { data, error } = useAnalytics(s, query, load);
  const options = data?.options ?? s.analytics?.options;
  const change = (patch: Partial<AnalyticsQuery>) =>
    setQuery((q) => ({ ...q, ...patch }));
  const focus =
    focusId || data?.brands.find((b) => b.own)?.id || data?.brands[0]?.id || "";
  const palette = useMemo(
    () =>
      new Map(
        [...(data?.brands ?? [])]
          .sort(
            (a, b) =>
              Number(b.own) - Number(a.own) || a.domain.localeCompare(b.domain),
          )
          .map((b, i) => [b.id, colors[i % colors.length]]),
      ),
    [data],
  );
  return (
    <div className="analytics space-y-5">
      <div className="analytics-toolbar">
        <div className="analytics-filters">
          <DashboardSelect
            label="Focus brand"
            icon={<UsersRound />}
            value={focus}
            onValueChange={setFocusId}
            options={(data?.brands ?? []).map((b) => ({
              value: b.id,
              label: b.own ? `${b.name} (you)` : b.name,
            }))}
          />
          <DashboardSelect
            label="Date range"
            icon={<CalendarDays />}
            value={String(query.days)}
            onValueChange={(v) =>
              change({ days: Number(v) as AnalyticsQuery["days"] })
            }
            options={dateRanges}
          />
          <DashboardSelect
            label="Filter by platform"
            icon={<Globe2 />}
            value={query.platform || ""}
            onValueChange={(v) => change({ platform: v || undefined })}
            options={[
              { value: "", label: "All platforms" },
              ...(options?.platforms ?? []).map((p) => ({
                value: p.id,
                label: p.label,
              })),
            ]}
          />
          <DashboardSelect
            label="Filter by prompt"
            icon={<MessageSquareText />}
            className="analytics-prompt-filter"
            value={query.promptId || ""}
            onValueChange={(v) => change({ promptId: v || undefined })}
            options={[
              { value: "", label: "All prompts" },
              ...s.prompts.map((p) => ({ value: p.id, label: p.title })),
            ]}
          />
          {!s.project.demo && (
            <OriginFilter
              data={data ?? s.analytics}
              origin={query.origin}
              onChange={(origin) => change({ origin, platform: undefined })}
            />
          )}
        </div>
        <Button
          variant="outline"
          disabled={!data?.summary.completed}
          onClick={() => data && exportCsv(data)}
        >
          <Download size={13} />
          Export
        </Button>
      </div>
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-100 bg-red-50 p-4 text-red-800"
        >
          {error}
          <button
            className="ml-3 underline"
            onClick={() => setQuery((q) => ({ ...q }))}
          >
            Try again
          </button>
        </div>
      ) : !data ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading competitor analytics</span>
          <div className="h-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-80 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span
                className={`size-1.5 rounded-full ${data.summary.completed ? "bg-emerald-500" : "bg-zinc-300"}`}
              />
              {data.summary.completed.toLocaleString()} answers
              <span className="px-1 text-zinc-300">/</span>
              {date(data.from)} – {date(data.to)}
              <span className="text-zinc-400">UTC</span>
            </span>
            <span className="flex items-center gap-1">
              {data.summary.pending > 0 && (
                <>{data.summary.pending} pending prompts · </>
              )}
              {originNote[data.query.origin]}
            </span>
          </div>
          {!data.summary.completed ? (
            <section className="analytics-card">
              <Empty title="Competitor visibility starts here">
                Track the prompts your customers ask. Your first captures will
                rank your brand against its competitors.
              </Empty>
            </section>
          ) : (
            <>
              <div className="analytics-main-grid">
                <CompetitorVisibility
                  data={data}
                  view={chartView}
                  setView={setChartView}
                  palette={palette}
                  focus={focus}
                />
                <IndustryRanking
                  data={data}
                  focus={focus}
                  onFocus={setFocusId}
                  palette={palette}
                />
              </div>
              <RecentMentions
                data={data}
                focus={focus}
                palette={palette}
                inspect={inspect}
              />
              <div className="analytics-main-grid">
                <TopSources data={data} />
                <UnderperformingPrompts
                  data={data}
                  onSelect={(id) => change({ promptId: id })}
                  investigate={investigate}
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function CompetitorVisibility({
  data,
  view,
  setView,
  palette,
  focus,
}: {
  data: VisibilityAnalytics;
  view: "line" | "bar";
  setView: (view: "line" | "bar") => void;
  palette: Map<string, string>;
  focus: string;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const brands = [...data.brands].sort(
    (a, b) => Number(b.own) - Number(a.own) || a.domain.localeCompare(b.domain),
  );
  const plotted = data.trend.map((p) => ({
    at: p.at,
    ...Object.fromEntries(
      brands.map((b, i) => [`brand${i}`, p.visibility[b.id]]),
    ),
  }));
  const areaId = focus || brands.find((b) => b.own)?.id || brands[0]?.id || "";
  const areaColor =
    palette.get(areaId) ??
    colors[
      Math.max(
        0,
        brands.findIndex((b) => b.id === areaId),
      ) % colors.length
    ];
  return (
    <section className="analytics-card" aria-label="Competitor visibility">
      <div className="analytics-card-head">
        <div>
          <h3>Visibility</h3>
          <p>How often AI mentions each brand in your tracked prompts</p>
        </div>
        <div className="analytics-segment">
          <button
            aria-pressed={view === "line"}
            onClick={() => setView("line")}
          >
            Line view
          </button>
          <button aria-pressed={view === "bar"} onClick={() => setView("bar")}>
            Bar view
          </button>
        </div>
      </div>
      <div className="analytics-chart">
        <ResponsiveContainer width="100%" height={248}>
          {view === "line" ? (
            <ComposedChart
              data={plotted}
              margin={{ top: 14, right: 16, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient
                  id="competitor-focus-area"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={areaColor} stopOpacity={0.15} />
                  <stop offset="100%" stopColor={areaColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="#eef1f4"
                strokeDasharray="3 5"
              />
              <XAxis
                dataKey="at"
                tickFormatter={date}
                axisLine={false}
                tickLine={false}
                minTickGap={44}
                tickMargin={12}
                tick={{ fontSize: 10, fill: "#8a9099" }}
                interval="preserveStartEnd"
              />
              <YAxis
                width={43}
                domain={[0, 1]}
                tickCount={5}
                tickFormatter={percent}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10, fill: "#8a9099" }}
              />
              <Tooltip
                cursor={{ stroke: "#d9dee4", strokeDasharray: "3 3" }}
                labelFormatter={(at) => date(String(at))}
                formatter={(v) => (typeof v === "number" ? percent(v) : "—")}
                contentStyle={{
                  background: "#24272d",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontSize: 11,
                  padding: "12px 14px",
                  boxShadow: "0 8px 30px #0002",
                }}
                itemStyle={{ padding: "3px 0" }}
                labelStyle={{ color: "#b9bec7", marginBottom: 6 }}
              />
              {brands.map((b, i) => {
                const color = palette.get(b.id) ?? colors[i % colors.length];
                const sparse = data.trend.filter((p) => p.responses).length < 4;
                const dot = sparse ? { r: 2.5, strokeWidth: 0 } : false;
                if (b.id === areaId)
                  return (
                    <Area
                      key={b.id}
                      name={b.name}
                      dataKey={`brand${i}`}
                      type="monotone"
                      stroke={color}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="url(#competitor-focus-area)"
                      hide={hidden.includes(b.id)}
                      dot={dot}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  );
                return (
                  <Line
                    key={b.id}
                    name={b.name}
                    dataKey={`brand${i}`}
                    type="monotone"
                    stroke={color}
                    strokeWidth={b.own ? 1.9 : 1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    hide={hidden.includes(b.id)}
                    dot={dot}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                );
              })}
            </ComposedChart>
          ) : (
            <BarChart
              data={plotted}
              margin={{ top: 14, right: 16, bottom: 0, left: 0 }}
              barCategoryGap="28%"
              barGap={2}
            >
              <CartesianGrid
                vertical={false}
                stroke="#eef1f4"
                strokeDasharray="3 5"
              />
              <XAxis
                dataKey="at"
                tickFormatter={date}
                axisLine={false}
                tickLine={false}
                minTickGap={44}
                tickMargin={12}
                tick={{ fontSize: 10, fill: "#8a9099" }}
                interval="preserveStartEnd"
              />
              <YAxis
                width={43}
                domain={[0, 1]}
                tickCount={5}
                tickFormatter={percent}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 10, fill: "#8a9099" }}
              />
              <Tooltip
                cursor={{ fill: "#f5f6f8" }}
                labelFormatter={(at) => date(String(at))}
                formatter={(v) => (typeof v === "number" ? percent(v) : "—")}
                contentStyle={{
                  background: "#24272d",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontSize: 11,
                  padding: "12px 14px",
                  boxShadow: "0 8px 30px #0002",
                }}
                itemStyle={{ padding: "3px 0" }}
                labelStyle={{ color: "#b9bec7", marginBottom: 6 }}
              />
              {brands.map((b, i) => (
                <Bar
                  key={b.id}
                  name={b.name}
                  dataKey={`brand${i}`}
                  fill={palette.get(b.id) ?? colors[i % colors.length]}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  hide={hidden.includes(b.id)}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="analytics-legend">
        {brands.map((b) => (
          <button
            key={b.id}
            aria-pressed={!hidden.includes(b.id)}
            onClick={() =>
              setHidden((h) =>
                h.includes(b.id) ? h.filter((v) => v !== b.id) : [...h, b.id],
              )
            }
          >
            <span style={{ background: palette.get(b.id) }} />
            {b.name}
            {b.own && <em>You</em>}
            {focus === b.id && !b.own && <em>Focus</em>}
          </button>
        ))}
      </div>
    </section>
  );
}

function IndustryRanking({
  data,
  focus,
  onFocus,
  palette,
}: {
  data: VisibilityAnalytics;
  focus: string;
  onFocus: (id: string) => void;
  palette: Map<string, string>;
}) {
  const previous = (b: VisibilityAnalytics["brands"][number]) =>
    b.visibility === null ? null : b.visibility - (b.delta ?? 0);
  const previousRank = new Map(
    [...data.brands]
      .sort(
        (a, b) =>
          (previous(b) ?? -1) - (previous(a) ?? -1) ||
          a.domain.localeCompare(b.domain),
      )
      .map((b, i) => [b.id, i + 1]),
  );
  const rows = [...data.brands].sort(
    (a, b) =>
      (b.visibility ?? -1) - (a.visibility ?? -1) ||
      a.domain.localeCompare(b.domain),
  );
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Industry ranking</h3>
          <p>Brands with the highest visibility</p>
        </div>
        <span className="analytics-count">{rows.length} brands</span>
      </div>
      <div className="analytics-table-scroll">
        <table className="analytics-table brand-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Brand</th>
              <th>Visibility</th>
              <th>Previous rank</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b, i) => {
              const prev = previousRank.get(b.id);
              const move = prev ? prev - (i + 1) : 0;
              return (
                <tr key={b.id} className={b.own ? "is-own" : ""}>
                  <td className="text-muted-foreground">{i + 1}</td>
                  <td>
                    <button
                      className="flex items-center gap-2 text-left"
                      onClick={() => onFocus(b.id)}
                    >
                      <BrandMark
                        small
                        name={b.name}
                        color={palette.get(b.id) ?? colors[0]}
                      />
                      <span className="max-w-32 truncate" title={b.domain}>
                        {b.name}
                      </span>
                      {b.own && <span className="you-tag">You</span>}
                      {focus === b.id && !b.own && (
                        <span className="you-tag">Focus</span>
                      )}
                    </button>
                  </td>
                  <td>
                    <span className="font-semibold">
                      {percent(b.visibility)}
                    </span>
                    <span className="mt-0.5 block">
                      <Delta value={b.delta} />
                    </span>
                  </td>
                  <td>
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      #{prev ?? "—"}
                      {move > 0 ? (
                        <span className="inline-flex items-center text-emerald-600">
                          <ArrowUp size={11} />
                          {move}
                        </span>
                      ) : move < 0 ? (
                        <span className="inline-flex items-center text-rose-500">
                          <ArrowDown size={11} />
                          {Math.abs(move)}
                        </span>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="analytics-footnote">
        Rank change compares with the previous period.
      </p>
    </section>
  );
}

function RecentMentions({
  data,
  focus,
  palette,
  inspect,
}: {
  data: VisibilityAnalytics;
  focus: string;
  palette: Map<string, string>;
  inspect: (id: string) => void;
}) {
  const brandById = new Map(data.brands.map((b) => [b.id, b]));
  const focusBrand = brandById.get(focus);
  const rows = data.recent
    .filter(
      (r) =>
        r.status === "completed" &&
        (!focus || r.mentions.some((m) => m.brandId === focus && m.count > 0)),
    )
    .slice(0, 6);
  const download = () => {
    const header = [
      "Prompt",
      "Captured (UTC)",
      "Brands mentioned",
      "Cited domains",
    ];
    const csv = [
      header,
      ...rows.map((r) => [
        r.prompt,
        r.at,
        r.mentions
          .filter((m) => m.count > 0)
          .map((m) => brandById.get(m.brandId)?.name ?? m.brandId)
          .join("; "),
        r.citations.map((c) => c.domain).join("; "),
      ]),
    ]
      .map((row) =>
        row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `competitor-mentions-${data.from}-${data.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Recent {focusBrand ? focusBrand.name : "brand"} mentions</h3>
          <p>
            Answers where {focusBrand?.name ?? "your brand"} appeared alongside
            competitors
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!rows.length}
          onClick={download}
        >
          <Download size={13} />
          Download
        </Button>
      </div>
      {rows.length ? (
        <ul className="mention-list">
          {rows.map((r) => {
            const focusMention = r.mentions.find((m) => m.brandId === focus);
            const mentioned = r.mentions
              .filter((m) => m.count > 0)
              .map((m) => brandById.get(m.brandId))
              .filter((b): b is NonNullable<typeof b> => Boolean(b));
            return (
              <li key={r.id}>
                <button className="mention-row" onClick={() => inspect(r.id)}>
                  <span className="mention-icon">
                    <MessageSquareText size={15} />
                  </span>
                  <span className="mention-body">
                    <span className="mention-title">{r.prompt}</span>
                    <span className="mention-meta">
                      <span>{relative(r.at)}</span>
                      <span className="mention-sep">·</span>
                      <span>
                        {focusMention?.position
                          ? `#${focusMention.position} position`
                          : "Mentioned"}
                      </span>
                      {!!r.citations.length && (
                        <>
                          <span className="mention-sep">·</span>
                          <span>
                            cited{" "}
                            {r.citations
                              .slice(0, 2)
                              .map((c) => c.domain)
                              .join(", ")}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="mention-brands">
                    {mentioned.slice(0, 4).map((b) => (
                      <BrandMark
                        key={b.id}
                        small
                        name={b.name}
                        color={palette.get(b.id) ?? colors[0]}
                      />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title="No recent mentions">
          Capture more answers or widen the date range to see where your brand
          is mentioned.
        </Empty>
      )}
    </section>
  );
}

function TopSources({ data }: { data: VisibilityAnalytics }) {
  const rows = data.sources
    .filter((s) => s.competitorOnlyAnswers > 0)
    .sort(
      (a, b) =>
        b.competitorOnlyAnswers - a.competitorOnlyAnswers ||
        a.domain.localeCompare(b.domain),
    )
    .slice(0, 5);
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Sources in competitor-only answers</h3>
          <p>
            Cited when a tracked competitor appeared and your brand was absent
          </p>
        </div>
      </div>
      {rows.length ? (
        <ul className="source-rank">
          {rows.map((s) => (
            <li key={s.domain}>
              <a
                href={`https://${s.domain}`}
                target="_blank"
                rel="noreferrer"
                className="source-rank-row"
              >
                <BrandMark small name={s.domain} color={types[s.type].color} />
                <span className="source-rank-body">
                  <span className="source-rank-domain">{s.domain}</span>
                  <span className="source-rank-track">
                    <i
                      style={{
                        width: `${(s.competitorOnlyAnswers / rows[0].competitorOnlyAnswers) * 100}%`,
                        background: types[s.type].color,
                      }}
                    />
                  </span>
                </span>
                <span className="source-rank-value">
                  {s.competitorOnlyAnswers}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No sources in this selection">
          Try a broader period to find competitor-only answers with citations.
        </Empty>
      )}
      <p className="analytics-footnote">
        Counts show answers per domain. An answer can cite several domains.
      </p>
    </section>
  );
}

function UnderperformingPrompts({
  data,
  onSelect,
  investigate,
}: {
  data: VisibilityAnalytics;
  onSelect: (id: string) => void;
  investigate: (task: string) => void;
}) {
  const rows = data.prompts
    .flatMap((prompt) =>
      prompt.competitorGap ? [{ ...prompt, gap: prompt.competitorGap }] : [],
    )
    .sort(
      (a, b) =>
        b.gap.missingAnswers - a.gap.missingAnswers ||
        a.prompt.localeCompare(b.prompt),
    )
    .slice(0, 5);
  return (
    <section className="analytics-card">
      <div className="analytics-card-head">
        <div>
          <h3>Prompt gaps</h3>
          <p>
            Questions where a tracked rival appeared and your brand was absent
          </p>
        </div>
        <span className="analytics-count">{rows.length} prompts</span>
      </div>
      {rows.length ? (
        <div className="analytics-table-scroll">
          <table className="analytics-table">
            <thead>
              <tr>
                <th>Prompt</th>
                <th>Tracked rival</th>
                <th>Missed answers</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button
                      className="prompt-link"
                      onClick={() => onSelect(p.id)}
                    >
                      {p.prompt}
                    </button>
                  </td>
                  <td className="font-medium">{p.gap.name}</td>
                  <td className="text-muted-foreground">
                    {p.gap.missingAnswers} / {p.answers}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No observed prompt gaps">
          No tracked rival appeared without your brand in this selection.
        </Empty>
      )}
      {rows[0] && (
        <div className="px-5 py-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              investigate(
                `Investigate why ${rows[0].gap.name} appears without our brand for this prompt: ${rows[0].prompt.slice(0, 600)}. Use project evidence from the ${originLabel[data.query.origin].toLowerCase()} cohort (${data.from} through ${data.to}) and suggest one measurable response.`,
              )
            }
          >
            <Radar size={14} /> Investigate top gap
          </Button>
        </div>
      )}
    </section>
  );
}
