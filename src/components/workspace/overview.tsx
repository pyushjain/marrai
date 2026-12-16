import { useState } from "react";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ChartSpline,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Eye,
  FlaskConical,
  Globe,
  Link2,
  MessageSquareText,
  PieChart,
  ScanSearch,
  Settings2,
  Sparkles,
  Star,
  type LucideIcon,
} from "lucide-react";
import {
  usePlotArea,
  useXAxisInverseDataSnapScale,
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ZIndexLayer,
} from "recharts";
import type { Snapshot, SignalReport } from "@marrai/contracts";
import type { Navigate } from "./navigation";
import { Button } from "@/components/ui/button";

const percent = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(n);
const date = (at: string) =>
  new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const colors = ["#00a47a", "#6483ed", "#f09a53", "#9773de"];
const rate = (n: number, total: number) => (total ? n / total : null);
const point = (d: SignalReport["trend"][number]) => ({
  at: d.at,
  visibility: rate(d.mentions, d.responses),
  citation: rate(d.cited, d.responses),
  share: rate(d.brandCount, d.totalCount),
  recommendation: rate(d.recommended, d.classified),
});

function Metric({
  label,
  icon: Icon,
  value,
  values,
  color,
  hint,
}: {
  label: string;
  icon: LucideIcon;
  value: number | null;
  values: (number | null)[];
  color: string;
  hint: string;
}) {
  const list = values.map((v) => v ?? 0);
  const min = Math.min(...list),
    max = Math.max(...list);
  const line = list
    .map(
      (v, i) =>
        `${(i * 84) / Math.max(1, list.length - 1)},${max === min ? 18 : 32 - ((v - min) * 27) / (max - min)}`,
    )
    .join(" ");
  return (
    <div className="metric panel">
      <div className="flex items-center gap-2 text-xs font-medium text-[#555f6a] sm:text-[13px]">
        <Icon size={15} />
        {label}
      </div>
      <div className="my-2.5 flex items-center justify-between gap-2">
        <b>{percent(value)}</b>
        {values.length > 1 && !values.includes(null) && (
          <svg
            aria-hidden
            className="min-w-0 max-w-[40%]"
            width="86"
            height="36"
            viewBox="-1 0 86 36"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={"mini" + color.slice(1)} x2="0" y2="1">
                <stop stopColor={color} stopOpacity=".18" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon
              points={`0,36 ${line} 84,36`}
              fill={`url(#mini${color.slice(1)})`}
            />
            <polyline
              points={line}
              fill="none"
              stroke={color}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground sm:text-xs">{hint}</p>
    </div>
  );
}

// Resolve the actual click or tap, even when there was no preceding hover.
function SamplePicker({ select }: { select: (at: string) => void }) {
  const area = usePlotArea(),
    nearest = useXAxisInverseDataSnapScale();
  if (!area || !nearest) return null;
  return (
    <rect
      {...area}
      fill="transparent"
      className="cursor-crosshair"
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const at = nearest(
          area.x + ((event.clientX - bounds.left) * area.width) / bounds.width,
        );
        if (typeof at === "string") select(at);
      }}
    />
  );
}

type Investigate = (question: string) => void;
function Trend({
  report: g,
  investigate,
}: {
  report: SignalReport;
  investigate: Investigate;
}) {
  const [selected, setSelected] = useState("");
  const index = g.trend.findIndex((d) => d.at === selected);
  const day = g.trend[index];
  const describe = (d: SignalReport["trend"][number]) =>
    `On ${d.at}, ${d.mentions} of ${d.responses} responses mentioned our brand and ${d.cited} cited our site.`;
  function ask() {
    const previous = g.trend[index - 1];
    investigate(
      `Review ${g.provider} (${g.model}, ${g.origin}). ${previous ? describe(previous) + " " : ""}${describe(day)} What might explain these observations? What experiment should we run next within our budget?`,
    );
  }
  const [series, setSeries] = useState<"both" | "visibility" | "citation">(
    "both",
  );
  const points = g.trend.map(point);
  return (
    <section className="panel flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3>Visibility over time</h3>
        <div className="flex gap-3">
          {(["visibility", "citation"] as const).map((k, i) => (
            <button
              key={k}
              aria-pressed={series === "both" || series === k}
              className="flex items-center gap-1.5 text-xs text-muted-foreground aria-[pressed=false]:opacity-50"
              onClick={() =>
                setSeries(
                  series !== "both" ? "both" : i ? "visibility" : "citation",
                )
              }
            >
              <span
                className="size-2 rounded-full"
                style={{
                  background: colors[i],
                  opacity: series === "both" || series === k ? 1 : 0.2,
                }}
              />
              {i ? "Citation rate" : "AI visibility"}
            </button>
          ))}
        </div>
      </div>
      <div
        className="mt-6 min-h-[211px] flex-1"
        aria-label="Observed brand mention and citation rates by date"
      >
        <ResponsiveContainer width="100%" height="100%" minHeight={211}>
          <AreaChart
            data={points}
            margin={{ top: 8, right: 14, bottom: 2, left: 0 }}
          >
            <defs>
              {colors.slice(0, 2).map((c, i) => (
                <linearGradient key={c} id={"trend" + i} x2="0" y2="1">
                  <stop stopColor={c} stopOpacity={i ? 0.1 : 0.17} />
                  <stop offset="100%" stopColor={c} stopOpacity=".01" />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              strokeDasharray="4 4"
              vertical={false}
              stroke="#e7ebee"
            />
            <XAxis
              dataKey="at"
              tickFormatter={date}
              tickLine={false}
              axisLine={false}
              tickMargin={12}
              minTickGap={20}
              fontSize={11}
              stroke="#717b86"
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[0, 1]}
              ticks={[0, 0.25, 0.5, 0.75, 1]}
              tickFormatter={percent}
              width={41}
              tickLine={false}
              axisLine={false}
              fontSize={11}
              stroke="#717b86"
            />
            {day && (
              <ReferenceLine
                x={day.at}
                stroke="#8ba29d"
                strokeDasharray="3 3"
              />
            )}
            <Tooltip
              cursor={{ stroke: "#a5b0b4", strokeDasharray: "4 3" }}
              labelFormatter={(v) => date(String(v))}
              formatter={(v) => percent(Number(v))}
              contentStyle={{
                borderRadius: 10,
                border: "1px solid #e4e7ea",
                fontSize: 12,
                boxShadow: "0 4px 14px #0001",
              }}
            />
            {["visibility", "citation"].map((k, i) => (
              <Area
                key={k}
                hide={series !== "both" && series !== k}
                type="monotone"
                dataKey={k}
                name={i ? "Citation rate" : "AI visibility"}
                stroke={colors[i]}
                strokeWidth={2.25}
                fill={`url(#trend${i})`}
                isAnimationActive={false}
                dot={
                  points.length <= 8
                    ? {
                        r: 3.5,
                        fill: colors[i],
                        stroke: "white",
                        strokeWidth: 1.5,
                      }
                    : false
                }
              />
            ))}
            <ZIndexLayer zIndex={1000}>
              <SamplePicker select={setSelected} />
            </ZIndexLayer>
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {g.n} of {g.attempted} responses · {g.origin} · {g.model}
        </span>
        <label className="relative text-emerald-700">
          <select
            className="cursor-pointer appearance-none py-1 pr-5 text-xs text-emerald-700!"
            aria-label="Inspect sample date"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Inspect a date</option>
            {g.trend.map((d) => (
              <option key={d.at} value={d.at}>
                {date(d.at)}, {d.at.slice(0, 4)}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-1.5 right-0"
            size={14}
          />
        </label>
      </div>
      {day && (
        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2"
          aria-live="polite"
        >
          <span>
            {day.mentions} mentions · {day.cited} citations in {day.responses}{" "}
            answers
          </span>
          <button className="link" onClick={ask}>
            <Sparkles size={14} /> Investigate <ArrowRight size={13} />
          </button>
        </div>
      )}
    </section>
  );
}

function Orb() {
  return (
    <svg
      viewBox="0 0 100 100"
      width="94"
      height="94"
      aria-hidden
      className="pointer-events-none absolute -right-1 -top-1 -z-10"
    >
      <defs>
        <linearGradient id="silk" x1="0" x2="1" y2="1">
          <stop stopColor="#87eac0" />
          <stop offset=".55" stopColor="#0abb89" />
          <stop offset="1" stopColor="#006e60" />
        </linearGradient>
      </defs>
      {Array.from({ length: 38 }, (_, i) => (
        <ellipse
          key={i}
          cx="50"
          cy="50"
          rx={36 - i * 0.16}
          ry={12 + i * 0.5}
          transform={`rotate(${i * 5} 50 50)`}
          stroke="url(#silk)"
          fill="none"
          strokeWidth=".95"
        />
      ))}
    </svg>
  );
}

function StrategistCard({
  s,
  g,
  go,
}: {
  s: Snapshot;
  g?: SignalReport;
  go: Navigate;
}) {
  const result = s.runs.find((r) => r.status === "completed")?.body;
  const reflection = s.memory.activity.find((a) => a.body.hypothesis)?.body
    .hypothesis;
  const [now, before] = g?.trend.slice(-2).reverse().map(point) ?? [];
  const retained = s.memory.events.filter(
    (e) => e.status === "completed",
  ).length;
  const changed = before && now.visibility !== before.visibility;
  return (
    <section className="panel agent flex flex-col">
      <Orb />
      <div className="mb-8 flex items-center gap-2 font-semibold text-emerald-800">
        <Sparkles size={16} />
        Strategist
      </div>
      <h2 className="mb-2 line-clamp-3 pr-3 text-[18px] font-semibold leading-snug tracking-tight">
        {result?.recommendation.action ??
          (changed
            ? `Visibility ${Number(now.visibility) > Number(before.visibility) ? "rose" : "fell"} from ${percent(before.visibility)} to ${percent(now.visibility)}`
            : "What should you test next?")}
      </h2>
      <p className="mb-4 line-clamp-4 text-[13px] leading-[1.65] text-[#55625f]">
        {result?.recommendation.rationale ??
          reflection ??
          (changed
            ? `Compare the last two samples (${date(before.at)} and ${date(now.at)}) and check past experiments before choosing your next test.`
            : "Ask for an experiment that fits your budget. Compare the recommendation with and without project memory.")}
      </p>
      <div className="mt-auto space-y-4">
        <button
          className="flex items-center gap-1.5 text-xs text-emerald-800 hover:underline"
          onClick={() => go(result ? "Strategist" : "Memory")}
        >
          <BrainCircuit size={15} />
          {result
            ? `${result.memories.length} memories retrieved`
            : retained
              ? `${retained} recent memories saved`
              : "Explore project memory"}
          <ChevronRight size={13} />
        </button>
        <Button
          variant="outline"
          className="w-full justify-between! border-emerald-900/15! text-emerald-950"
          onClick={() => go("Strategist")}
        >
          {result ? "Review recommendation" : "Compare with memory"}
          <ArrowRight />
        </Button>
      </div>
    </section>
  );
}

const icons: Record<string, LucideIcon> = {
  visibility: Eye,
  experiment: FlaskConical,
  strategy: Sparkles,
  benchmark: Sparkles,
  memory_activity: BrainCircuit,
  keywords: ChartSpline,
  prompt: MessageSquareText,
  scan: ScanSearch,
  context: Settings2,
};
export function ActivityList({
  rows,
  inspect,
}: {
  rows: Snapshot["timeline"];
  inspect: (id: string) => void;
}) {
  return (
    <div className="divide-y">
      {!rows.length && (
        <p className="py-3 text-muted-foreground">
          Your first audit, prompt or decision will appear here.
        </p>
      )}
      {rows.map((r) => {
        const Icon = icons[r.kind] ?? Activity;
        return (
          <button
            className="group flex w-full items-center gap-3 py-3 text-left"
            key={r.id}
            onClick={() => inspect(r.id)}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-[#5c6a75]">
              <Icon size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium group-hover:text-emerald-700">
                {r.title}
              </p>
              <p className="truncate text-[11px] capitalize text-muted-foreground">
                {r.kind.replaceAll("_", " ")} · {r.status} · {r.origin}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {date(r.observed_at)}
            </span>
            <ChevronRight size={14} className="text-zinc-400" />
          </button>
        );
      })}
    </div>
  );
}
function Setup({ s, go }: { s: Snapshot; go: Navigate }) {
  const tracked = s.prompts.some((p) => p.status === "active");
  const steps = [
    [
      "Confirm your business goals",
      "Settings",
      !!s.project.profile.brand,
      Settings2,
    ],
    [
      "Audit your website",
      "Site audit",
      s.scans.some((r) => r.status === "completed"),
      Globe,
    ],
    [
      tracked ? "Run a tracked prompt" : "Track your first prompt",
      "Visibility",
      false,
      MessageSquareText,
    ],
  ] as const;
  return (
    <section className="panel">
      <h3>Start tracking {s.project.domain}</h3>
      <p className="mb-4 mt-1 text-muted-foreground">
        Run a prompt to see which brands AI mentions and which pages it cites.
      </p>
      {steps.map(([title, tab, done, Icon]) => (
        <button
          key={title}
          className="flex w-full items-center gap-3 border-t py-4 text-left font-medium hover:text-emerald-700"
          onClick={() => go(tab)}
        >
          {done ? (
            <CircleCheck size={18} className="text-emerald-600" />
          ) : (
            <Icon size={18} className="text-muted-foreground" />
          )}
          {title}
          <ArrowRight className="ml-auto" size={15} />
        </button>
      ))}
    </section>
  );
}

export function Overview({
  s,
  go,
  inspect,
  investigate,
}: {
  investigate: Investigate;
  s: Snapshot;
  go: Navigate;
  inspect: (id: string) => void;
}) {
  const [key, select] = useState("");
  const reports = s.reports.filter((r) => r.n);
  const name = (r: SignalReport) => [r.provider, r.model, r.origin].join(" · ");
  const g = reports.find((r) => name(r) === key) ?? reports[0];
  const points = g?.trend.map(point);
  const brand = g?.competitors.find((c) => c.domain === s.project.domain);
  const active = s.experiments.filter((r) =>
    ["approved", "running", "evaluating"].includes(r.status),
  ).length;
  return (
    <>
      {g && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            {reports.length > 1 ? (
              <label className="relative max-w-full">
                <select
                  aria-label="Report source"
                  className="w-full appearance-none rounded-lg border py-2 pl-3 pr-8"
                  value={name(g)}
                  onChange={(e) => select(e.target.value)}
                >
                  {reports.map((r) => (
                    <option key={name(r)}>{name(r)}</option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-2.5"
                  size={14}
                />
              </label>
            ) : (
              <span className="flex items-center gap-2">
                <Globe size={14} />
                {g.provider}
              </span>
            )}
            <span>
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              })
                .formatRange(new Date(g.from), new Date(g.to))
                .replace(/\s/g, " ")}
            </span>
          </div>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:gap-5">
            <Metric
              label="AI visibility"
              icon={Eye}
              value={g.visibility}
              values={points.map((d) => d.visibility)}
              color={colors[0]}
              hint={`${g.trend.reduce((n, d) => n + d.mentions, 0)} of ${g.n} responses`}
            />
            <Metric
              label="Citation rate"
              icon={Link2}
              value={rate(brand?.citedResponses ?? 0, g.n)}
              values={points.map((d) => d.citation)}
              color={colors[1]}
              hint={`${g.citations.filter((c) => c.firstParty).length} unique brand URLs`}
            />
            <Metric
              label="Share of voice"
              icon={PieChart}
              value={brand?.share ?? null}
              values={points.map((d) => d.share)}
              color={colors[2]}
              hint={`${brand?.mentions ?? 0} brand mentions`}
            />
            <Metric
              label="Recommendation"
              icon={Star}
              value={g.recommendation}
              values={points.map((d) => d.recommendation)}
              color={colors[3]}
              hint={`${g.eligibleRecommendations} classified answers`}
            />
          </section>
        </>
      )}
      <div className="chart-grid">
        {g ? (
          <Trend key={name(g)} report={g} investigate={investigate} />
        ) : (
          <Setup s={s} go={go} />
        )}
        <StrategistCard s={s} g={g} go={go} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <section className="panel">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3>{g ? "Brand rankings" : "Experiments"}</h3>
            <button
              className="link"
              onClick={() => go(g ? "Competitors" : "Experiments")}
            >
              View all <ArrowRight size={13} />
            </button>
          </div>
          {g ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th>Mentions</th>
                    <th>Share of voice</th>
                  </tr>
                </thead>
                <tbody>
                  {[...g.competitors]
                    .sort((a, b) => b.mentions - a.mentions)
                    .map((c) => {
                      const color = colors[g.competitors.indexOf(c)];
                      return (
                        <tr key={c.domain}>
                          <td>
                            <span className="flex items-center gap-2.5 font-medium">
                              <span
                                className="grid size-6 place-items-center rounded-md font-semibold uppercase text-white"
                                style={{ background: color }}
                              >
                                {c.domain[0]}
                              </span>
                              {c.domain === s.project.domain
                                ? s.project.profile.brand || c.domain
                                : c.domain}
                            </span>
                          </td>
                          <td>{c.mentions}</td>
                          <td>
                            <div className="flex items-center gap-2.5 tabular-nums">
                              <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted xl:block">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    background: color,
                                    width: percent(c.share ?? 0),
                                  }}
                                />
                              </div>
                              {percent(c.share)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              <p className="mb-3 text-muted-foreground">
                {active} active experiments
              </p>
              {s.experiments.slice(0, 3).map((e) => (
                <p key={e.id} className="border-t py-2">
                  {e.title}
                </p>
              ))}
              <button className="link" onClick={() => go("Strategist")}>
                Plan an experiment <ArrowRight size={14} />
              </button>
            </>
          )}
        </section>
        <section className="panel">
          <div className="mb-2 flex items-center justify-between">
            <h3>Recent activity</h3>
            <button className="link" onClick={() => go("Activity")}>
              View all <ArrowRight size={13} />
            </button>
          </div>
          <ActivityList rows={s.timeline.slice(0, 4)} inspect={inspect} />
        </section>
      </div>
    </>
  );
}
