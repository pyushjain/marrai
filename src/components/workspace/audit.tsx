"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  AudioLines,
  Check,
  CircleAlert,
  FileCode2,
  FileText,
  GitFork,
  Globe2,
  History,
  Layers3,
  Maximize,
  Minus,
  Network,
  Plus,
  Radar,
  ScanSearch,
  Search,
  ShieldCheck,
} from "lucide-react";
import type {
  AuditCategory,
  AuditFile,
  AuditSnapshot,
  Entry,
  Snapshot,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { JobState, type Act } from "./learning";
import { DashboardSelect } from "./select";
import "./audit.css";

type Page = AuditSnapshot["pages"][number];
const categories: AuditCategory[] = [
  "Crawlability",
  "Indexability",
  "Metadata",
  "Page structure",
  "Structured data",
];
const states = {
  html: "Audited",
  http_error: "HTTP error",
  non_html: "Non-HTML",
  unreachable: "Unreachable",
  blocked: "Robots blocked",
  redirect: "Duplicate destination",
};
const files = [
  { key: "robots", title: "robots.txt", icon: ShieldCheck, tone: "mint" },
  { key: "sitemap", title: "XML sitemap", icon: GitFork, tone: "blue" },
  { key: "llms", title: "llms.txt", icon: FileText, tone: "violet" },
] as const;
const fileStates = {
  available: "Available",
  missing: "Missing",
  invalid: "Review",
  unverified: "Unverified",
};

function observedAt(value: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}
function id(page: Page) {
  return page.discovery?.requestedUrl ?? page.url;
}
function path(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname + parsed.search;
  } catch {
    return url;
  }
}
function nodeLabel(url: string) {
  const pathname = path(url);
  return pathname.split("/").filter(Boolean).at(-1) ?? "Homepage";
}
function state(page: Page) {
  return page.state ?? (page.status >= 400 ? "http_error" : "html");
}
function tone(page: Page) {
  return state(page) === "html"
    ? page.issues.length
      ? "review"
      : "clear"
    : "skipped";
}
function result(page: Page) {
  return state(page) === "html" && page.issues.length
    ? `${page.issues.length} ${page.issues.length === 1 ? "finding" : "findings"}`
    : states[state(page)];
}
function findings(page: Page) {
  return (
    page.findings ??
    page.issues.map((message) => ({
      message,
      category: message.startsWith("HTTP")
        ? "Crawlability"
        : message.includes("JSON-LD")
          ? "Structured data"
          : message.includes("H1")
            ? "Page structure"
            : "Metadata",
    }))
  );
}

function priority(page: Page) {
  if (
    state(page) === "http_error" ||
    (state(page) === "html" &&
      page.sitemapListed &&
      /\bnoindex\b/i.test(page.robots))
  )
    return "Check first";
  if (state(page) === "unreachable" || state(page) === "blocked")
    return "Crawl limitation";
  return page.issues.length ? "Review" : null;
}

export function Audit({
  s,
  act,
  preview,
  investigate,
}: {
  s: Snapshot;
  act: Act;
  preview?: boolean;
  investigate: (task: string) => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  const scans = s.scans.filter((row) => row.status === "completed");
  const index = scans.findIndex((row) => row.id === selectedId);
  const selected = scans[Math.max(0, index)];
  const currentJob =
    s.scans[0]?.status !== "completed" ? s.scans[0] : undefined;
  const scanning =
    currentJob?.status === "queued" || currentJob?.status === "running";
  return (
    <div className="audit space-y-5">
      <header className="analytics-card">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="audit-hero-icon">
              <Network size={20} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight">
                Technical audit
              </h2>
              <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                {s.project.domain}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Inspect crawl coverage, indexability, and site discovery files.
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {scans.length > 0 && (
              <DashboardSelect
                label="Audit snapshot"
                icon={<History />}
                value={index <= 0 ? "" : selectedId}
                onValueChange={setSelectedId}
                options={[
                  {
                    value: "",
                    label: `Latest · ${observedAt(scans[0].observed_at)}`,
                  },
                  ...scans.slice(1).map((row) => ({
                    value: row.id,
                    label: observedAt(row.observed_at),
                  })),
                ]}
              />
            )}
            {!preview && (
              <Button
                disabled={scanning}
                onClick={() => void act("/scans", {})}
              >
                <ScanSearch /> {scanning ? "Audit in progress" : "Run audit"}
              </Button>
            )}
          </div>
        </div>
      </header>

      {currentJob && (
        <div className="audit-card p-4">
          <JobState row={currentJob} />
        </div>
      )}

      {selected ? (
        <AuditResults
          key={selected.id}
          row={selected}
          previous={scans[Math.max(0, index) + 1]}
          investigate={investigate}
        />
      ) : (
        <section className="audit-card audit-empty">
          <span className="audit-icon mint">
            <Network size={22} />
          </span>
          <h3 className="mt-4 text-lg font-semibold">
            {scanning
              ? "Waiting for the first crawl"
              : "Run your first site audit"}
          </h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            A scan aims to audit 10–20 reachable HTML pages using internal links
            and XML sitemaps. Results include robots.txt, llms.txt, and a map of
            how pages were discovered.
          </p>
        </section>
      )}
    </div>
  );
}

function AuditResults({
  row,
  previous,
  investigate,
}: {
  row: Entry<AuditSnapshot>;
  previous?: Entry<AuditSnapshot>;
  investigate: (task: string) => void;
}) {
  const { pages, crawl } = row.body;
  const [selected, setSelected] = useState(pages[0] && id(pages[0]));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState<"map" | "table">("map");
  const inspector = useRef<HTMLElement>(null);
  const active = pages.find((page) => id(page) === selected) ?? pages[0];
  const audited =
    crawl?.audited ?? pages.filter((page) => state(page) === "html").length;
  const count = pages.reduce((sum, page) => sum + page.issues.length, 0);
  const first = pages.filter((page) => priority(page) === "Check first");
  const limited = pages.filter((page) => priority(page) === "Crawl limitation");
  const resolved = row.body.files;
  const filesRead = resolved
    ? Object.values(resolved).filter((file) => file.state === "available")
        .length
    : null;
  const shortfall = crawl && audited < crawl.minimum;
  const matching = pages.filter((page) => {
    const matchesQuery = `${id(page)} ${page.url} ${page.title}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    if (filter === "findings") return matchesQuery && page.issues.length > 0;
    if (filter === "priority")
      return matchesQuery && priority(page) === "Check first";
    if (filter === "skipped") return matchesQuery && tone(page) === "skipped";
    return matchesQuery;
  });
  return (
    <>
      <section
        className="analytics-summary audit-summary"
        aria-label="Audit metrics"
      >
        <Stat
          icon={Layers3}
          label="HTML pages audited"
          value={audited}
          detail={
            crawl
              ? `${crawl.discovered} URLs discovered · target ${crawl.target}`
              : `${pages.length} saved crawl nodes`
          }
        />
        <Stat
          icon={CircleAlert}
          label="Page findings"
          value={count}
          detail={`Across ${pages.filter((page) => page.issues.length).length} crawl nodes`}
        />
        <Stat
          icon={FileCode2}
          label="Discovery files available"
          value={filesRead === null ? "—" : `${filesRead} / 3`}
          detail="robots.txt, XML sitemap, llms.txt"
        />
      </section>

      {(first.length > 0 || limited.length > 0) && (
        <section
          className="analytics-card analytics-brief"
          aria-label="Audit priorities"
        >
          <div>
            <h3>Audit priorities</h3>
            {first.length > 0 && (
              <p>
                {first.length} sampled URLs returned an HTTP error or were
                listed in a sitemap while declaring noindex.
              </p>
            )}
            {limited.length > 0 && (
              <p>
                The crawler could not verify {limited.length} URLs because
                access was blocked or the request failed.
              </p>
            )}
          </div>
          {first.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setQuery("");
                setFilter("priority");
                setSelected(id(first[0]));
                setView("table");
              }}
            >
              Review priority URLs
            </Button>
          )}
        </section>
      )}

      {(!crawl || shortfall || crawl.stopped === "limit") && (
        <div className="audit-notice">
          <CircleAlert size={17} />
          <p>
            {!crawl
              ? "This snapshot predates crawl mapping and discovery-file checks. Run a new audit to capture them."
              : crawl.stopped === "limit"
                ? `The crawl reached its sampling limit. ${audited} HTML pages were audited out of a target of ${crawl.target}.`
                : `The crawler ran out of eligible URLs after auditing ${audited} HTML pages. It aims to reach at least ${crawl.minimum} where possible.`}
          </p>
        </div>
      )}

      <section
        aria-label="Discovery files"
        className="grid gap-3 lg:grid-cols-3"
      >
        {files.map(({ key, title, icon: Icon, tone }) => {
          const file = resolved?.[key];
          const status =
            file?.state ??
            (key === "sitemap" && row.body.sitemap !== null
              ? row.body.sitemap
                ? "available"
                : "missing"
              : "unverified");
          return (
            <article key={key} className="audit-card audit-file">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`audit-icon ${tone}`}>
                  <Icon size={17} />
                </span>
                <h3 className="min-w-0 flex-1 text-sm font-semibold">
                  {title}
                </h3>
                <span className={`audit-file-state ${status}`}>
                  {fileStates[status]}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {file?.detail ??
                  (key === "sitemap" && status !== "unverified"
                    ? "Checked /sitemap.xml in the original scan."
                    : "No file check in this snapshot.")}
              </p>
              {file && (
                <FileDetails
                  file={file}
                  synthetic={row.origin === "synthetic"}
                />
              )}
            </article>
          );
        })}
      </section>

      <section className="audit-card overflow-hidden">
        <div className="audit-section-heading">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <Network size={18} /> Crawl explorer
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Follow page discovery and inspect individual URLs.
            </p>
          </div>
          <div className="audit-toggle" aria-label="Crawl explorer view">
            <button
              type="button"
              aria-pressed={view === "map"}
              onClick={() => setView("map")}
            >
              Crawl map
            </button>
            <button
              type="button"
              aria-pressed={view === "table"}
              onClick={() => setView("table")}
            >
              Page list
            </button>
          </div>
        </div>
        <div className="audit-explorer">
          <div className="min-w-0">
            {view === "map" ? (
              <CrawlCanvas
                pages={pages}
                selected={active && id(active)}
                onSelect={setSelected}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
                  <label className="audit-search">
                    <Search size={16} />
                    <input
                      aria-label="Search crawled pages"
                      placeholder="Search pages"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <DashboardSelect
                    label="Filter crawl pages"
                    value={filter}
                    onValueChange={setFilter}
                    options={[
                      { value: "all", label: "All results" },
                      { value: "findings", label: "Pages with findings" },
                      { value: "priority", label: "Priority URLs" },
                      { value: "skipped", label: "Other crawl outcomes" },
                    ]}
                  />
                </div>
                <div className="audit-page-list">
                  {matching.length ? (
                    matching.map((page) => (
                      <button
                        key={id(page)}
                        type="button"
                        className="audit-page-row"
                        aria-pressed={active && id(active) === id(page)}
                        onClick={() => {
                          setSelected(id(page));
                          if (window.matchMedia("(max-width: 1023px)").matches)
                            inspector.current?.scrollIntoView({
                              block: "nearest",
                            });
                        }}
                      >
                        <span className={`audit-dot ${tone(page)}`} />
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-sm">
                            {page.title || path(id(page))}
                          </strong>
                          <span className="block truncate font-mono text-xs text-muted-foreground">
                            {path(id(page))}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {result(page)}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="p-4 text-sm text-muted-foreground">
                      No matching pages.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
          <aside
            ref={inspector}
            className="audit-inspector"
            aria-label="Page details"
          >
            {active ? (
              <PageDetails
                page={active}
                previous={previous?.body.pages.find(
                  (page) => id(page) === id(active),
                )}
                investigate={() =>
                  investigate(
                    `Investigate ${id(active).slice(0, 550)} using the site audit from ${observedAt(row.observed_at)}. Explain which findings are observed, which need verification, and what change is worth testing.`,
                  )
                }
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                No pages were recorded.
              </p>
            )}
          </aside>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <FindingChart pages={pages} />
        <DepthChart pages={pages} />
      </div>
      <p className="audit-footer">
        Observed {observedAt(row.observed_at)} UTC ·{" "}
        {row.body.provider || row.provider} · {row.origin}
      </p>
    </>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: typeof Layers3;
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="analytics-stat">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon size={14} />
        {label}
      </span>
      <div className="my-3">
        <strong>{value}</strong>
      </div>
      <p className="text-[11px] text-muted-foreground">{detail}</p>
    </div>
  );
}

function FileDetails({
  file,
  synthetic,
}: {
  file: AuditFile;
  synthetic: boolean;
}) {
  return (
    <details className="audit-file-details">
      <summary>File details</summary>
      <p className="mt-2 break-all font-mono text-xs">{file.url}</p>
      {file.status !== undefined && <p className="mt-1">HTTP {file.status}</p>}
      {file.notes.map((note) => (
        <p key={note} className="mt-1">
          {note}
        </p>
      ))}
      {!synthetic && (
        <a
          className="mt-2 inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
          href={file.url}
          target="_blank"
          rel="noreferrer"
        >
          Open file <ArrowUpRight size={13} />
        </a>
      )}
    </details>
  );
}

function PageDetails({
  page,
  previous,
  investigate,
}: {
  page: Page;
  previous?: Page;
  investigate: () => void;
}) {
  const discovery = page.discovery;
  const metadata = [
    ["Meta description", page.description || "Missing"],
    ["Canonical URL", page.canonical || "None declared"],
    ["Robots directives", page.robots || "None recorded"],
    [
      "Sitemap",
      page.sitemapListed === undefined
        ? "Unverified"
        : page.sitemapListed
          ? "Listed in sampled sitemaps"
          : "Absent from sampled sitemaps",
    ],
  ];
  const added = previous
    ? page.issues.filter((issue) => !previous.issues.includes(issue))
    : [];
  const cleared = previous
    ? previous.issues.filter((issue) => !page.issues.includes(issue))
    : [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className={`audit-dot ${tone(page)}`} />
        {result(page)}
        {page.status > 0 && (
          <span className="audit-http">HTTP {page.status}</span>
        )}
        {priority(page) && <span className="audit-http">{priority(page)}</span>}
      </div>
      <h4 className="mt-3 break-words text-base font-semibold leading-tight">
        {page.title || path(id(page))}
      </h4>
      <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
        {page.url}
      </p>
      {discovery && (
        <div className="audit-discovery">
          <ArrowDownRight size={15} />
          <p className="min-w-0">
            {discovery.source === "home"
              ? "Crawl entry point"
              : discovery.source === "sitemap"
                ? "Discovered in an XML sitemap"
                : "Linked from " + path(discovery.parentUrl ?? "/")}
            {page.redirectCount
              ? ` · ${page.redirectCount} ${page.redirectCount === 1 ? "redirect" : "redirects"}`
              : ""}
          </p>
        </div>
      )}
      {state(page) === "html" && (
        <div className="audit-page-stats">
          <div>
            <strong>{page.words}</strong>
            <span>Words</span>
          </div>
          <div>
            <strong>{page.internalLinks}</strong>
            <span>Internal links</span>
          </div>
          <div>
            <strong>{page.jsonLd}</strong>
            <span>JSON-LD blocks</span>
          </div>
        </div>
      )}
      <h5 className="mt-4 text-sm font-semibold">Findings</h5>
      {page.issues.length ? (
        <ul className="mt-2 space-y-2">
          {findings(page).map(({ category, message }) => (
            <li key={`${category}:${message}`} className="audit-finding">
              <CircleAlert size={15} />
              <span>
                <strong className="block text-[11px]">{category}</strong>
                {message}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Check size={15} /> No findings recorded
        </p>
      )}
      {state(page) === "html" && page.internalLinks === 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          No outgoing internal links were found in the sampled HTML. Review
          whether this page should link to a relevant next step.
        </p>
      )}
      {state(page) === "html" && (
        <details className="audit-file-details">
          <summary>Page signals</summary>
          <dl className="mt-2 space-y-2">
            {metadata.map(([label, value]) => (
              <div key={label}>
                <dt className="font-medium text-foreground">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {previous && (
        <details className="audit-file-details">
          <summary>Changes since previous audit</summary>
          <p className="mt-2">
            {result(previous)} → {result(page)}
            {previous.status !== page.status
              ? ` · HTTP ${previous.status || "unknown"} → ${page.status || "unknown"}`
              : ""}
          </p>
          {added.length > 0 && <p>New findings · {added.join(" · ")}</p>}
          {cleared.length > 0 && (
            <p>No longer observed · {cleared.join(" · ")}</p>
          )}
        </details>
      )}
      <Button
        className="mt-4"
        variant="outline"
        size="sm"
        onClick={investigate}
      >
        <Radar size={14} /> Investigate with Axiom
      </Button>
    </>
  );
}

const nodeWidth = 172;
const nodeHeight = 57;
const columnWidth = 225;
const rowHeight = 73;
function layoutMap(pages: Page[]) {
  const rows = new Map<number, number>();
  const nodes = pages.map((page, index) => {
    const depth = page.discovery?.depth ?? (index ? 1 : 0);
    const row = rows.get(depth) ?? 0;
    rows.set(depth, row + 1);
    return {
      page,
      depth,
      x: 24 + depth * columnWidth,
      y: 49 + row * rowHeight,
    };
  });
  const width = Math.max(440, ...nodes.map((node) => node.x + nodeWidth + 28));
  const height = Math.max(
    360,
    ...nodes.map((node) => node.y + nodeHeight + 24),
  );
  return { nodes, width, height };
}

function CrawlCanvas({
  pages,
  selected,
  onSelect,
}: {
  pages: Page[];
  selected?: string;
  onSelect: (page: string) => void;
}) {
  const { nodes, width, height } = useMemo(() => layoutMap(pages), [pages]);
  const [zoom, setZoom] = useState(0.88);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const mapped = pages.some((page) => page.discovery);

  useEffect(() => {
    const layer = canvas.current;
    const context = layer?.getContext("2d");
    if (!layer || !context) return;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      2,
      4096 / Math.max(width, height),
    );
    layer.width = Math.ceil(width * ratio);
    layer.height = Math.ceil(height * ratio);
    context.scale(ratio, ratio);
    const byId = new Map(nodes.map((node) => [id(node.page), node]));
    const activeBranch = new Set<string>();
    let active = selected ? byId.get(selected) : undefined;
    while (active && !activeBranch.has(id(active.page))) {
      activeBranch.add(id(active.page));
      active = byId.get(active.page.discovery?.parentUrl ?? "");
    }
    for (const node of nodes) {
      const parent = byId.get(node.page.discovery?.parentUrl ?? "");
      if (!parent) continue;
      const highlighted = activeBranch.has(id(node.page));
      const sitemap = node.page.discovery?.source === "sitemap";
      const fromX = parent.x + nodeWidth;
      const fromY = parent.y + nodeHeight / 2;
      const toY = node.y + nodeHeight / 2;
      const middle = fromX + (node.x - fromX) * 0.55;
      context.beginPath();
      context.lineWidth = highlighted ? 2 : 1.25;
      context.strokeStyle = highlighted
        ? "#0f9f6e"
        : sitemap
          ? "#94a9c4"
          : "#cfd6de";
      context.setLineDash(sitemap ? [4, 4] : []);
      context.moveTo(fromX, fromY);
      context.bezierCurveTo(middle, fromY, middle, toY, node.x, toY);
      context.stroke();
    }
  }, [nodes, height, width, selected]);

  const fit = () => {
    const element = viewport.current;
    if (!element) return;
    setZoom(
      Math.max(
        0.45,
        Math.min(1, element.clientWidth / width, element.clientHeight / height),
      ),
    );
    element.scrollTo({ top: 0, left: 0 });
  };

  return (
    <div className="audit-map">
      <div
        ref={viewport}
        className="audit-viewport"
        tabIndex={0}
        aria-label="Crawl tree viewport. Scroll or drag the background to pan."
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            event.pointerType === "touch" ||
            (event.target as HTMLElement).closest("button")
          )
            return;
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            left: event.currentTarget.scrollLeft,
            top: event.currentTarget.scrollTop,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          event.currentTarget.scrollLeft =
            drag.current.left + drag.current.x - event.clientX;
          event.currentTarget.scrollTop =
            drag.current.top + drag.current.y - event.clientY;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div
          className="relative overflow-hidden"
          style={{ width: width * zoom, height: height * zoom }}
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ width, height, transform: `scale(${zoom})` }}
          >
            <canvas
              ref={canvas}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ width, height }}
            />
            {[...new Set(nodes.map((node) => node.depth))].map((depth) => (
              <span
                key={depth}
                className="audit-depth-label"
                style={{ left: 24 + depth * columnWidth }}
              >
                {mapped
                  ? depth
                    ? `Depth ${depth}`
                    : "Entry point"
                  : depth
                    ? "Other pages"
                    : "First page"}
              </span>
            ))}
            {nodes.map(({ page, x, y }) => (
              <button
                key={id(page)}
                type="button"
                title={id(page)}
                className="audit-node"
                style={{
                  left: x,
                  top: y,
                  width: nodeWidth,
                  height: nodeHeight,
                }}
                aria-label={`Inspect ${path(id(page))} · ${result(page)}`}
                aria-pressed={selected === id(page)}
                onClick={() => onSelect(id(page))}
              >
                <span className={`audit-dot ${tone(page)}`} />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate font-mono text-[13px]">
                    {nodeLabel(id(page))}
                  </strong>
                  <span className="block truncate text-[11px] text-slate-500">
                    {result(page)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="audit-map-footer">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          <span>
            <i className="audit-dot clear" /> Clear
          </span>
          <span>
            <i className="audit-dot review" /> Findings
          </span>
          <span>
            <i className="audit-dot skipped" /> Other outcome
          </span>
          {mapped && (
            <span>
              <i className="audit-dash" /> Sitemap discovery
            </span>
          )}
        </div>
        <div className="audit-zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= 0.45}
            onClick={() => setZoom(Math.max(0.45, zoom - 0.15))}
          >
            <Minus size={15} />
          </button>
          <span aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= 1.5}
            onClick={() => setZoom(Math.min(1.5, zoom + 0.15))}
          >
            <Plus size={15} />
          </button>
          <button type="button" aria-label="Fit crawl map" onClick={fit}>
            <Maximize size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function FindingChart({ pages }: { pages: Page[] }) {
  const allFindings = pages.flatMap(findings);
  const counts = categories.map(
    (category) =>
      allFindings.filter((finding) => finding.category === category).length,
  );
  const max = Math.max(...counts, 1);
  return (
    <section className="audit-card audit-chart">
      <h3 className="flex items-center gap-2 font-semibold">
        <AudioLines size={17} /> Findings by category
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Page-level observations across the crawl.
      </p>
      <ul className="mt-5 space-y-3">
        {categories.map((category, index) => (
          <li className="audit-bar-row" key={category}>
            <span>{category}</span>
            <span className="audit-track" aria-hidden="true">
              <i style={{ width: `${(counts[index] / max) * 100}%` }} />
            </span>
            <strong>{counts[index]}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DepthChart({ pages }: { pages: Page[] }) {
  const counts = new Map<number, number>();
  for (const page of pages) {
    if (!page.discovery) continue;
    const depth = page.discovery.depth;
    counts.set(depth, (counts.get(depth) ?? 0) + 1);
  }
  const ordered = [...counts].sort((a, b) => a[0] - b[0]);
  const max = Math.max(...counts.values(), 1);
  return (
    <section className="audit-card audit-chart">
      <h3 className="flex items-center gap-2 font-semibold">
        <Globe2 size={17} /> URLs by crawl depth
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Sitemap-only entries start at depth 1.
      </p>
      {ordered.length ? (
        <ul className="audit-depth-chart" aria-label="Crawl depth distribution">
          {ordered.map(([depth, count]) => (
            <li key={depth} aria-label={`Depth ${depth}, ${count} URLs`}>
              <strong>{count}</strong>
              <span
                aria-hidden="true"
                style={{ height: `${(count / max) * 88}px` }}
              />
              <small>{depth}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-sm text-muted-foreground">
          Crawl depth is unavailable for this snapshot.
        </p>
      )}
    </section>
  );
}
