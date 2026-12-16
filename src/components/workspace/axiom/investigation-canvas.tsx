import { useRef, useState } from "react";
import type {
  InvestigationLayout,
  InvestigationResult,
} from "@marrai/contracts";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Maximize2,
  Pencil,
  Pin,
  RotateCcw,
  SlidersHorizontal,
  ChartNoAxesCombined,
  ListChecks,
  ScanSearch,
  ArrowRight,
  Check,
  Clipboard,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardRenderer, type CardContext } from "./card-renderer";
import { defaultLayout, type Investigation } from "./model";
import { useInvestigationLayout } from "./hooks/use-investigation-layout";
import { ranked } from "./cards/decisions";
import { EvidenceRefs } from "./evidence-refs";

const views = [
  ["Analysis", ChartNoAxesCombined],
  ["Findings", ScanSearch],
  ["Actions", ListChecks],
] as const;
type Lane = (typeof views)[number][0];
const laneOf = (kind: InvestigationResult["cards"][number]["kind"]): Lane =>
  kind === "summary" || kind === "findings"
    ? "Findings"
    : ["actions", "approval", "brief"].includes(kind)
      ? "Actions"
      : "Analysis";

export function InvestigationCanvas({
  row,
  result,
  context,
  patch,
}: {
  row: Investigation;
  result: InvestigationResult;
  context: CardContext;
  patch?: (payload: {
    layout?: InvestigationLayout;
    title?: string;
    saved?: boolean;
  }) => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [dropTarget, setDropTarget] = useState("");
  const dragging = useRef("");
  const busy = useRef(false);
  const layout = useInvestigationLayout(
    result.cards,
    result.layout ?? defaultLayout(),
    patch && ((next) => patch({ layout: next })),
  );
  const lanes = views.filter(([lane]) =>
    result.cards.some((card) => laneOf(card.kind) === lane),
  );
  const [lane, setLane] = useState<Lane>(lanes[0]?.[0] ?? "Analysis");
  const visible = layout.ordered.filter((card) => laneOf(card.kind) === lane);
  const scroller = useRef<HTMLDivElement>(null);
  function switchLane(next: Lane) {
    setLane(next);
    scroller.current?.scrollTo({ top: 0 });
  }
  const findings = result.cards.find(
    (c) => c.kind === "findings" && c.id === "card-findings",
  );
  const finding =
    findings?.kind === "findings" ? ranked(findings.items)[0] : undefined;
  const actions = result.cards.find((c) => c.kind === "actions");
  const nextAction = actions?.items[0];
  async function update(change: { title?: string; saved?: boolean }) {
    if (!patch || busy.current) return;
    busy.current = true;
    setWorking(true);
    setError("");
    try {
      await patch(change);
      setRenaming(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update this investigation.",
      );
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  function exportPayload() {
    return JSON.stringify(
      { ...result, title: row.title },
      null,
      2,
    );
  }
  async function copyResult() {
    try {
      await navigator.clipboard.writeText(exportPayload());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy this result to the clipboard.");
    }
  }
  function downloadResult() {
    const url = URL.createObjectURL(
      new Blob([exportPayload()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${row.title.replace(/[^0-9A-Za-z_-]+/g, "-").replace(/^-|-$/g, "") || "axiom-result"}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section className="ax-result" aria-label="Investigation result">
      <div className="ax-workbench">
        <div className="ax-canvas-controls">
          <nav className="ax-lanes" aria-label="Result views">
            {lanes.map(([name, Icon]) => (
              <button
                type="button"
                key={name}
                aria-pressed={name === lane}
                onClick={() => switchLane(name)}
              >
                <Icon size={14} />
                {name}
              </button>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              title={copied ? "Copied result" : "Copy result as JSON"}
              aria-label={copied ? "Copied result" : "Copy result as JSON"}
              onClick={() => void copyResult()}
            >
              {copied ? <Check /> : <Clipboard />}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title="Export result as JSON"
              aria-label="Export result as JSON"
              onClick={downloadResult}
            >
              <Download />
            </Button>
          </div>
          {patch && (
            <div className="flex flex-wrap items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                aria-pressed={Boolean(result.saved)}
                title={
                  result.saved ? "Unsave investigation" : "Save investigation"
                }
                disabled={working}
                onClick={() => void update({ saved: !result.saved })}
              >
                <Bookmark className={result.saved ? "fill-current" : ""} />
                <span className="sr-only">
                  {result.saved ? "Unsave investigation" : "Save investigation"}
                </span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={renaming}
                title="Rename investigation"
                onClick={() => setRenaming(!renaming)}
              >
                <Pencil />
                <span className="sr-only">Rename</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-pressed={editing}
                title={editing ? "Done arranging" : "Arrange layout"}
                onClick={() => setEditing(!editing)}
              >
                <SlidersHorizontal />
                <span className="sr-only">
                  {editing ? "Done arranging" : "Layout"}
                </span>
              </Button>
            </div>
          )}
        </div>
        {renaming && (
          <form
            className="ax-inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(
                new FormData(e.currentTarget).get("title") ?? "",
              ).trim();
              if (title) void update({ title });
            }}
          >
            <input
              className="ax-input"
              aria-label="Investigation title"
              name="title"
              autoFocus
              maxLength={160}
              defaultValue={row.title.slice(0, 160)}
              required
            />
            <Button type="submit" size="sm" disabled={working}>
              Save title
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="ax-error">
            {error}
          </p>
        )}
        {editing && (
          <div className="ax-layout-guide">
            <p id="ax-move-help">
              Drag modules within their pin group, or use the Move up and Move
              down buttons.
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={layout.saving}
              onClick={layout.reset}
            >
              <RotateCcw /> Reset layout
            </Button>
          </div>
        )}
        <p
          className={
            layout.message.startsWith("Layout could") ? "ax-error" : "sr-only"
          }
          role="status"
        >
          {layout.saving ? "Saving layout…" : layout.message}
        </p>
      </div>
      <div className="ax-desk-scroll" ref={scroller}>
        {lane === "Analysis" && (nextAction || finding) && (
          <button
            className="ax-takeaway"
            onClick={() => switchLane(nextAction ? "Actions" : "Findings")}
          >
            <ScanSearch size={16} />
            <span>
              <small>{nextAction ? "Next action" : "Key finding"}</small>
              <strong>{(nextAction ?? finding)?.title}</strong>
            </span>
            <ArrowRight size={14} />
          </button>
        )}
        <div className="ax-grid">
          {visible.map((card, index) => {
            const collapsed = layout.layout.collapsed.includes(card.id);
            const pinned = layout.pinned(card.id);
            const above = visible[index - 1]?.id,
              below = visible[index + 1]?.id;
            const canMove = (target?: string) =>
              Boolean(target && layout.pinned(target) === pinned);
            const title =
              card.kind === "summary" ? "Analyst summary" : card.title;
            return (
              <section
                className="ax-module"
                key={card.id}
                data-kind={card.kind}
                data-collapsed={collapsed}
                data-drop={dropTarget === card.id}
                aria-label={title}
                onDragOver={(e) => {
                  if (
                    editing &&
                    dragging.current &&
                    dragging.current !== card.id &&
                    layout.pinned(dragging.current) === pinned
                  ) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDropTarget(card.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                    setDropTarget((v) => (v === card.id ? "" : v));
                }}
                onDrop={(e) => {
                  if (!dragging.current) return;
                  e.preventDefault();
                  layout.move(dragging.current, card.id);
                  dragging.current = "";
                  setDropTarget("");
                }}
              >
                <header className="ax-module-header">
                  <div>
                    <h3>{title}</h3>
                  </div>
                  <div className="ax-module-tools">
                    {!editing &&
                      card.kind !== "actions" &&
                      card.kind !== "findings" && (
                        <EvidenceRefs
                          compact
                          ids={card.evidenceIds}
                          result={result}
                          inspect={context.inspect}
                        />
                      )}
                    {editing && patch && (
                      <>
                        <span
                          className="ax-grip"
                          draggable={!layout.saving}
                          aria-hidden="true"
                          title="Drag module"
                          onDragStart={(e) => {
                            dragging.current = card.id;
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", card.id);
                          }}
                          onDragEnd={() => {
                            dragging.current = "";
                            setDropTarget("");
                          }}
                        >
                          <GripVertical size={16} />
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title={pinned ? "Unpin" : "Pin"}
                          aria-label={`${pinned ? "Unpin" : "Pin"} ${title}`}
                          aria-pressed={pinned}
                          aria-disabled={layout.saving}
                          onClick={() => layout.toggle("pinned", card.id)}
                        >
                          <Pin className={pinned ? "fill-current" : ""} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title="Move up"
                          aria-label={`Move ${title} up`}
                          aria-describedby="ax-move-help"
                          aria-disabled={!canMove(above) || layout.saving}
                          onClick={() => layout.move(card.id, above)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          title="Move down"
                          aria-label={`Move ${title} down`}
                          aria-describedby="ax-move-help"
                          aria-disabled={!canMove(below) || layout.saving}
                          onClick={() => layout.move(card.id, below)}
                        >
                          <ArrowDown />
                        </Button>
                      </>
                    )}
                    {patch && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        title={collapsed ? "Expand" : "Collapse"}
                        aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
                        aria-expanded={!collapsed}
                        aria-disabled={layout.saving}
                        onClick={() => layout.toggle("collapsed", card.id)}
                      >
                        {collapsed ? <ChevronDown /> : <ChevronUp />}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-haspopup="dialog"
                      title="Focus module"
                      aria-label={`Focus ${title}`}
                      onClick={() => context.focus(card.id)}
                    >
                      <Maximize2 />
                    </Button>
                  </div>
                </header>
                {!collapsed && <CardRenderer card={card} context={context} />}
              </section>
            );
          })}
        </div>
        {!layout.ordered.length && (
          <p className="ax-empty-inline">
            No analytical modules were returned for this investigation.
          </p>
        )}
      </div>
    </section>
  );
}
