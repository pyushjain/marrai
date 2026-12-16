"use client";

import { useMemo, useState } from "react";
import type {
  Entry,
  InvestigationCard,
  InvestigationResult,
  InvestigationSuggestion,
} from "@marrai/contracts";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  LoaderCircle,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Plus,
  Star,
  X,
} from "lucide-react";
import type { Act } from "./learning";
import { panel, input, small, JobState } from "./learning";
import { Button } from "@/components/ui/button";

type Inspect = (id: string) => void;
type Layout = InvestigationResult["layout"];
const kinds: Record<InvestigationCard["kind"], string> = {
  summary: "Summary",
  metrics: "Metrics",
  trend: "Trend",
  breakdown: "Breakdown",
  comparison: "Comparison",
  findings: "Findings",
  actions: "Actions",
  brief: "Content brief",
  experiment: "Experiment",
  approval: "Approval",
};
const pct = (v: number | null) =>
  v === null ? "—" : `${(v * 100).toFixed(1)}%`;
const pts = (v: number | null) =>
  v === null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)} pts`;
const dateLabel = (v: string) =>
  new Date(v).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const timeLabel = (v: string) =>
  new Date(v).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
const statusLabel = (v: string) => v.replaceAll("_", " ");
function refLabel(id: string, result: InvestigationResult) {
  const e = result.evidence.find((x) => x.id === id);
  if (e) return e.title;
  const m = result.memories.find((x) => x.sourceId === id);
  return m ? `Past context: ${m.text.slice(0, 36)}` : `Source ${id.slice(0, 8)}`;
}
function orderedCards(result: InvestigationResult) {
  const { order, pinned } = result.layout;
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...result.cards].sort((a, b) => {
    const pin = Number(pinned.includes(b.id)) - Number(pinned.includes(a.id));
    if (pin) return pin;
    const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return result.cards.indexOf(a) - result.cards.indexOf(b);
  });
}
function EvidenceRefs({
  ids,
  result,
  inspect,
}: {
  ids: string[];
  result: InvestigationResult;
  inspect: Inspect;
}) {
  const unique = [...new Set(ids)];
  if (!unique.length) return null;
  return (
    <div className="axiom-refs">
      <span>Sources</span>
      {unique.slice(0, 8).map((id) => (
        <button
          key={id}
          className="link max-w-full text-left"
          onClick={() => inspect(id)}
          title={refLabel(id, result)}
        >
          <span className="truncate">{refLabel(id, result)}</span>
          <ArrowUpRight size={11} />
        </button>
      ))}
      {unique.length > 8 && <span>+{unique.length - 8} more</span>}
    </div>
  );
}
function TrendChart({ card }: { card: Extract<InvestigationCard, { kind: "trend" }> }) {
  const colors = ["#129569", "#5b7cfa", "#d97706", "#8b5cf6", "#db2777", "#64748b"];
  const brands = card.brands.slice(0, 5);
  const n = card.points.length;
  const x = (i: number) => (n <= 1 ? 160 : (i / (n - 1)) * 310 + 5);
  const y = (v: number | null) => 82 - Math.max(0, Math.min(1, v ?? 0)) * 74;
  return (
    <div className="axiom-trend">
      <svg
        viewBox="0 0 320 90"
        role="img"
        aria-label={`Visibility trend for ${brands.map((b) => b.name).join(", ")}`}
        preserveAspectRatio="none"
      >
        <line x1="5" y1="82" x2="315" y2="82" stroke="#e7eaee" strokeWidth="1" />
        <line x1="5" y1="8" x2="315" y2="8" stroke="#f0f2f4" strokeWidth="1" />
        {brands.map((brand, bi) => {
          const points = card.points.map((p, i) => ({
            x: x(i),
            y: y(p.values[brand.id] ?? null),
            present: p.values[brand.id] !== undefined && p.values[brand.id] !== null,
          }));
          const line = points
            .filter((p) => p.present)
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(" ");
          return (
            <g key={brand.id}>
              {line && (
                <polyline
                  points={line}
                  fill="none"
                  stroke={colors[bi]}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {points.filter((p) => p.present).length === 1 &&
                points
                  .filter((p) => p.present)
                  .map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r="2.5" fill={colors[bi]} />
                  ))}
            </g>
          );
        })}
      </svg>
      <div className="axiom-legend">
        {brands.map((b, i) => (
          <span key={b.id}>
            <i style={{ background: colors[i] }} />
            {b.name}
          </span>
        ))}
      </div>
      <p className={small}>
        {card.note}
        {card.points.length > 0 &&
          ` Latest ${dateLabel(card.points[card.points.length - 1].at)}.`}
      </p>
    </div>
  );
}
function CardBody({
  card,
  result,
  inspect,
  selectedId,
  act,
  preview,
}: {
  card: InvestigationCard;
  result: InvestigationResult;
  inspect: Inspect;
  selectedId: string;
  act: Act;
  preview: boolean;
}) {
  switch (card.kind) {
    case "summary":
      return (
        <div className="space-y-3">
          <p className="text-[14px] leading-relaxed">{card.text}</p>
          {card.highlights.length > 0 && (
            <ul className="axiom-highlights">
              {card.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </div>
      );
    case "metrics":
      return (
        <div className="axiom-metrics">
          {card.items.map((item) => (
            <div key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.note}</small>
            </div>
          ))}
        </div>
      );
    case "trend":
      return <TrendChart card={card} />;
    case "breakdown": {
      const max = Math.max(...card.rows.map((r) => r.value), 1);
      return (
        <div className="space-y-3">
          <div className="axiom-bars">
            {card.rows.map((row) => (
              <div key={row.label + row.value}>
                <div className="axiom-bar-head">
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
                <div className="axiom-bar">
                  <i style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }} />
                </div>
                <p className={small}>{row.detail}</p>
              </div>
            ))}
          </div>
          <p className={small}>{card.note}</p>
        </div>
      );
    }
    case "comparison":
      return (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="axiom-table">
              <thead>
                <tr>
                  <th>Brand</th>
                  <th>Visibility</th>
                  <th>Change</th>
                  <th>Mentions</th>
                  <th>Avg position</th>
                </tr>
              </thead>
              <tbody>
                {card.rows.map((row) => (
                  <tr key={row.domain}>
                    <td>
                      <strong>{row.name}</strong>
                      <span className={small}>{row.domain}</span>
                    </td>
                    <td>{pct(row.visibility)}</td>
                    <td>{pts(row.delta)}</td>
                    <td>{row.mentions}</td>
                    <td>{row.position === null ? "—" : row.position.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={small}>{card.note}</p>
        </div>
      );
    case "findings":
      return (
        <div className="space-y-3">
          {card.items.map((f, i) => (
            <div key={f.title + i} className="axiom-finding">
              <div className="flex items-start gap-2">
                <span className={`axiom-severity ${f.severity}`}>
                  {f.severity}
                </span>
                <div>
                  <strong>{f.title}</strong>
                  <p>{f.detail}</p>
                  <EvidenceRefs ids={f.evidenceIds} result={result} inspect={inspect} />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    case "actions":
      return (
        <ol className="axiom-actions">
          {card.items.map((a, i) => (
            <li key={a.id}>
              <span className="axiom-step">{i + 1}</span>
              <div>
                <strong>{a.title}</strong>
                <p>{a.rationale}</p>
                <p className={small}>
                  Effort: {a.effort} · Confidence: {a.confidence}
                </p>
                <EvidenceRefs ids={a.evidenceIds} result={result} inspect={inspect} />
              </div>
            </li>
          ))}
        </ol>
      );
    case "brief":
      return (
        <div className="space-y-3">
          <dl className="axiom-brief">
            <div>
              <dt>Target page</dt>
              <dd>{card.targetPage}</dd>
            </div>
            <div>
              <dt>Angle</dt>
              <dd>{card.angle}</dd>
            </div>
          </dl>
          {card.outline.length > 0 && (
            <div>
              <p className="mb-1 font-medium">Outline</p>
              <ol className="list-decimal space-y-1 pl-5">
                {card.outline.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ol>
            </div>
          )}
          {card.notes && <p className={small}>{card.notes}</p>}
        </div>
      );
    case "experiment":
      return (
        <div className="space-y-3">
          <p>{card.body.hypothesis}</p>
          <dl className="axiom-brief">
            <div>
              <dt>Change</dt>
              <dd>{card.body.change}</dd>
            </div>
            <div>
              <dt>Target page</dt>
              <dd>{card.body.targetPage}</dd>
            </div>
            <div>
              <dt>Baseline</dt>
              <dd>{card.body.baseline}</dd>
            </div>
            <div>
              <dt>Success criteria</dt>
              <dd>{card.body.criteria}</dd>
            </div>
            <div>
              <dt>Measurement window</dt>
              <dd>{card.body.days} days</dd>
            </div>
          </dl>
          <p className={small}>
            {card.status} · {card.note}
          </p>
        </div>
      );
    case "approval":
      return (
        <div className="axiom-approval">
          <p>{card.description}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`axiom-status ${card.status}`}>{card.status}</span>
            {card.status === "pending" && !preview && (
              <>
                <Button
                  size="sm"
                  onClick={() =>
                    act(
                      `/investigations/${selectedId}/approvals/${card.approvalId}`,
                      { decision: "approved" },
                    )
                  }
                >
                  <Check size={14} /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    act(
                      `/investigations/${selectedId}/approvals/${card.approvalId}`,
                      {
                        decision: "rejected",
                        reason: "Declined in Axiom",
                      },
                    )
                  }
                >
                  <X size={14} /> Reject
                </Button>
              </>
            )}
            {card.status === "pending" && preview && (
              <span className={small}>Approval requires your workspace.</span>
            )}
          </div>
        </div>
      );
  }
}
function InvestigationView({
  selected,
  result,
  act,
  inspect,
  preview,
  followUp,
}: {
  selected: Entry<InvestigationResult>;
  result: InvestigationResult;
  act: Act;
  inspect: Inspect;
  preview: boolean;
  followUp: (q: string) => void;
}) {
  const layout = result.layout ?? { order: [], collapsed: [], pinned: [] };
  const cards = useMemo(
    () => (result.cards ? orderedCards(result) : []),
    [result],
  );
  const saveLayout = (next: Layout) => {
    void act(
      `/investigations/${selected.id}`,
      {
        layout: {
          order: [...new Set(next.order)].slice(0, 40),
          collapsed: [...new Set(next.collapsed)].slice(0, 40),
          pinned: [...new Set(next.pinned)].slice(0, 12),
        },
      },
      "PATCH",
    );
  };
  const move = (id: string, dir: -1 | 1) => {
    const ids = cards.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    saveLayout({ ...layout, order: ids });
  };
  const toggle = (key: "pinned" | "collapsed", id: string) => {
    const list = layout[key];
    saveLayout({
      ...layout,
      [key]: list.includes(id)
        ? list.filter((x) => x !== id)
        : [...list, id],
    });
  };
  return (
      <article className={panel} aria-label="Investigation result">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
          <div className="min-w-0">
            <p className={small}>
              {selected.status === "completed"
                ? `Completed ${dateLabel(selected.observed_at)} · ${(result.latencyMs / 1000).toFixed(1)}s`
                : `Investigation · ${statusLabel(selected.status)}`}
            </p>
            <h2 className="text-[18px] font-semibold tracking-[-.02em]">
              {selected.title}
            </h2>
            <p className={small}>Question: {result.task}</p>
          </div>
          {selected.status === "completed" && !preview && (
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  act(
                    `/investigations/${selected.id}`,
                    { saved: !result.saved },
                    "PATCH",
                  )
                }
              >
                {result.saved ? <Star size={14} /> : <Pin size={14} />}
                {result.saved ? "Saved" : "Save"}
              </Button>
              <details className="axiom-edit">
                <summary className="btn-secondary">Rename</summary>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const ok = await act(
                      `/investigations/${selected.id}`,
                      { title: new FormData(form).get("title") },
                      "PATCH",
                    );
                    if (ok) form.closest("details")?.removeAttribute("open");
                  }}
                >
                  <input
                    className={input}
                    name="title"
                    aria-label="Investigation title"
                    defaultValue={selected.title.slice(0, 160)}
                    maxLength={160}
                    required
                  />
                  <Button size="sm">Save</Button>
                </form>
              </details>
            </div>
          )}
        </div>
        {selected.status !== "completed" ? (
          <JobState row={selected} />
        ) : (
          <div className="axiom-cards">
            {cards.map((card, index) => {
              const collapsed = layout.collapsed.includes(card.id);
              const pinned = layout.pinned.includes(card.id);
              return (
                <section
                  key={card.id}
                  className={
                    "axiom-card" + (collapsed ? " is-collapsed" : "")
                  }
                  aria-label={card.title}
                >
                  <header className="axiom-card-head">
                    <div className="min-w-0">
                      <span className="axiom-kicker">
                        {pinned ? "Pinned · " : ""}
                        {kinds[card.kind]}
                      </span>
                      <h3>{card.title}</h3>
                    </div>
                    <div className="axiom-card-tools">
                      <button
                        aria-label={pinned ? `Unpin ${card.title}` : `Pin ${card.title}`}
                        title={pinned ? "Unpin" : "Pin"}
                        onClick={() => toggle("pinned", card.id)}
                        disabled={preview}
                      >
                        <Pin size={14} />
                      </button>
                      <button
                        aria-label={`Move ${card.title} up`}
                        title="Move up"
                        onClick={() => move(card.id, -1)}
                        disabled={preview || index === 0}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        aria-label={`Move ${card.title} down`}
                        title="Move down"
                        onClick={() => move(card.id, 1)}
                        disabled={preview || index === cards.length - 1}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        aria-label={
                          collapsed
                            ? `Expand ${card.title}`
                            : `Collapse ${card.title}`
                        }
                        title={collapsed ? "Expand" : "Collapse"}
                        onClick={() => toggle("collapsed", card.id)}
                        disabled={preview}
                      >
                        {collapsed ? (
                          <ChevronDown size={15} />
                        ) : (
                          <ChevronUp size={15} />
                        )}
                      </button>
                    </div>
                  </header>
                  {!collapsed && (
                    <div className="axiom-card-body">
                      <CardBody
                        card={card}
                        result={result}
                        inspect={inspect}
                        selectedId={selected.id}
                        act={act}
                        preview={preview}
                      />
                      <EvidenceRefs
                        ids={card.evidenceIds}
                        result={result}
                        inspect={inspect}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {result.followUps?.length > 0 && selected.status === "completed" && (
          <div className="border-t pt-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Follow up
            </p>
            <div className="flex flex-wrap gap-2">
              {result.followUps.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  size="sm"
                  disabled={preview}
                  onClick={() => followUp(q)}
                >
                  {q} <ArrowRight size={13} />
                </Button>
              ))}
            </div>
          </div>
        )}
      </article>
  );
}
export function Axiom({
  investigations,
  suggestions,
  act,
  inspect,
  preview,
  initialTask,
}: {
  investigations: Entry<InvestigationResult>[];
  suggestions: InvestigationSuggestion[];
  act: Act;
  inspect: Inspect;
  preview: boolean;
  initialTask?: string;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [task, setTask] = useState(initialTask ?? "");
  const [detailsOpen, setDetailsOpen] = useState(true);
  const rows = investigations ?? [];
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0];
  const result =
    selected?.status === "completed" ? selected.body : undefined;
  const active = rows.filter((r) => ["queued", "running"].includes(r.status));
  const attention = rows.filter(
    (r) =>
      r.status === "completed" &&
      r.body.approvals.some((a) => a.status === "pending"),
  );
  const saved = rows.filter(
    (r) =>
      r.status === "completed" &&
      r.body.saved &&
      !r.body.approvals.some((a) => a.status === "pending"),
  );
  const recent = rows.filter(
    (r) => !active.includes(r) && !attention.includes(r) && !saved.includes(r),
  );
  const valid = task.trim().length >= 3;
  const run = async () => {
    if (!valid || preview) return;
    const ok = await act("/investigations", { task: task.trim() });
    if (ok) setSelectedId("");
  };
  const launch = async (q: string) => {
    if (!q.trim() || preview) return;
    setSelectedId("");
    await act("/investigations", { task: q.trim() });
  };
  const feedback = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    const ok = await act(`/investigations/${selected.id}/feedback`, f);
    if (ok) form.reset();
  };
  const group = (label: string, list: Entry<InvestigationResult>[]) =>
    list.length > 0 && (
      <div>
        <p className="axiom-section-label">
          {label} <span>{list.length}</span>
        </p>
        <ul className="axiom-runs">
          {list.map((row) => {
            const pendingApprovals =
              row.status === "completed"
                ? row.body.approvals.filter((a) => a.status === "pending").length
                : 0;
            return (
              <li key={row.id}>
                <button
                  aria-pressed={selected?.id === row.id}
                  onClick={() => {
                    setSelectedId(row.id);
                    setDetailsOpen(true);
                  }}
                >
                  <span>{row.title}</span>
                  <span className={small}>
                    {statusLabel(row.status)} · {dateLabel(row.observed_at)}
                    {pendingApprovals
                      ? ` · ${pendingApprovals} approval${pendingApprovals === 1 ? "" : "s"}`
                      : ""}
                    {row.status === "completed" && row.body.saved ? " · saved" : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  return (
    <div
      className={
        "axiom-center" + (detailsOpen ? "" : " axiom-details-closed")
      }
    >
      <aside className={panel} aria-label="Investigations">
        <div className="flex items-center justify-between gap-2">
          <h3>Investigations</h3>
          {!preview && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setTask("");
                setSelectedId("");
                document.getElementById("axiom-task")?.focus();
              }}
            >
              <Plus size={14} /> New
            </Button>
          )}
        </div>
        {active.length > 0 && (
          <p className={small} role="status">
            <LoaderCircle size={12} className="mr-1 inline motion-safe:animate-spin" />
            {active.length} running
          </p>
        )}
        {rows.length === 0 && (
          <p className={small}>
            Ask a question to start your first investigation. Results and
            approvals will appear here.
          </p>
        )}
        {group("Active", active)}
        {group("Needs attention", attention)}
        {group("Saved", saved)}
        {group("Recent", recent)}
        {suggestions.length > 0 && (
          <div>
            <p className="axiom-section-label">Suggested</p>
            <div className="space-y-2">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  className="axiom-suggestion"
                  disabled={preview}
                  onClick={() => {
                    setTask(s.prompt);
                    void launch(s.prompt);
                  }}
                >
                  <strong>{s.title}</strong>
                  <span className={small}>{s.reason}</span>
                  <ArrowRight size={13} />
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
      <section className="min-w-0 space-y-4" aria-label="Command Center">
        {!preview ? (
          <div className={panel}>
            <label className="font-semibold" htmlFor="axiom-task">
              <span className="flex items-center gap-2 text-emerald-800">
                <BrainCircuit size={16} />
                Ask Axiom
              </span>
              <textarea
                id="axiom-task"
                className={input + " mt-3! resize-y"}
                rows={initialTask ? 4 : 2}
                maxLength={1000}
                placeholder="Ask about visibility, competitors, citations, site issues or what to test next…"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void run();
                  }
                }}
              />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button disabled={!valid} onClick={() => void run()}>
                <Layers size={15} /> Investigate
              </Button>
              {selected?.status === "completed" && (
                <button
                  className="link"
                  onClick={() => setDetailsOpen((v) => !v)}
                  aria-pressed={detailsOpen}
                >
                  {detailsOpen ? (
                    <PanelRightClose size={14} />
                  ) : (
                    <PanelRightOpen size={14} />
                  )}
                  {detailsOpen ? "Hide details" : "Show details"}
                </button>
              )}
              <span className={small}>
                Evidence-backed answer with sources and approvals.
              </span>
            </div>
          </div>
        ) : (
          <div className={panel + " agent"}>
            <h3>Command Center preview</h3>
            <p>
              Open your workspace to run investigations against live project
              evidence, review approvals and save results.
            </p>
          </div>
        )}
        {!selected && !preview && (
          <div className={panel}>
            <h3>Start with a real question</h3>
            <p className={small}>
              Try “Why do AI answers recommend competitors instead of us?” or
              “What should we fix from our latest site audit?”
            </p>
          </div>
        )}
        {selected && (
          <InvestigationView
            key={selected.id}
            selected={selected}
            result={result ?? ({} as InvestigationResult)}
            act={act}
            inspect={inspect}
            preview={preview}
            followUp={launch}
          />
        )}
        {selected && !result && selected.status !== "completed" && (
          <p className={small} role="status">
            <Clock size={12} className="mr-1 inline" />
            You can leave this page; the investigation keeps running.
          </p>
        )}
      </section>
      {detailsOpen && selected && (
        <aside className={panel} aria-label="Details">
          <div className="flex items-center justify-between gap-2">
            <h3>Workspace details</h3>
            <button
              className="icon-button"
              aria-label="Hide details"
              onClick={() => setDetailsOpen(false)}
            >
              <PanelRightClose size={15} />
            </button>
          </div>
          {selected.status === "completed" && result ? (
            <>
              <p className={small}>
                Investigated {dateLabel(selected.observed_at)} in{" "}
                {(result.latencyMs / 1000).toFixed(1)}s.
              </p>
              <div>
                <p className="axiom-section-label">
                  Recorded steps ({result.events.length})
                </p>
                <ol className="axiom-timeline">
                  {result.events.map((e, i) => (
                    <li key={e.at + i}>
                      <span>{timeLabel(e.at)}</span>
                      <div>
                        <strong>{e.label}</strong>
                        {e.detail && <p>{e.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                <p className="axiom-section-label">
                  Sources analyzed ({result.evidence.length})
                </p>
                {result.evidence.length ? (
                  <ul className="space-y-2">
                    {result.evidence.map((e) => (
                      <li key={e.id}>
                        <button
                          className="link text-left text-xs"
                          onClick={() => inspect(e.id)}
                        >
                          <span className="truncate">{e.title}</span>
                          <ArrowUpRight size={11} />
                        </button>
                        <p className={small}>
                          {e.origin} · {e.kind.replaceAll("_", " ")}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={small}>No project records were cited.</p>
                )}
              </div>
              <div>
                <p className="axiom-section-label">
                  Past context ({result.memories.length})
                </p>
                {result.memories.length ? (
                  <ul className="space-y-2">
                    {result.memories.map((m) => (
                      <li key={m.id} className="text-xs">
                        <p>{m.text}</p>
                        <p className={small}>
                          {m.category.replaceAll("_", " ")} · {m.origin}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={small}>
                    {result.memoryUsed
                      ? "No matching historical context was retrieved."
                      : "Historical context was not needed for this answer."}
                  </p>
                )}
              </div>
              <div>
                <p className="axiom-section-label">
                  Approvals ({result.approvals.length})
                </p>
                {result.approvals.length ? (
                  <ul className="space-y-2">
                    {result.approvals.map((a) => (
                      <li key={a.id} className="text-xs">
                        <span className={`axiom-status ${a.status}`}>
                          {a.status}
                        </span>{" "}
                        {a.title}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={small}>No approvals requested.</p>
                )}
              </div>
              {!preview && (
                <details>
                  <summary>Give feedback</summary>
                  <form className="mt-2 space-y-2" onSubmit={feedback}>
                    <select
                      name="decision"
                      className={input}
                      aria-label="Feedback decision"
                      defaultValue="approved"
                    >
                      <option value="approved">Useful investigation</option>
                      <option value="rejected">Not useful</option>
                    </select>
                    <input
                      name="reason"
                      className={input}
                      placeholder="What was useful or missing?"
                      aria-label="Feedback reason"
                      required
                      maxLength={600}
                    />
                    <Button size="sm" variant="outline">
                      Save feedback
                    </Button>
                  </form>
                </details>
              )}
            </>
          ) : (
            <p className={small}>
              <LoaderCircle
                size={12}
                className="mr-1 inline motion-safe:animate-spin"
              />
              {selected.status === "failed"
                ? "The investigation failed. Reopen the question to retry."
                : "Waiting for the workspace worker to finish. Recorded steps will appear when ready."}
            </p>
          )}
        </aside>
      )}
    </div>
  );
}
