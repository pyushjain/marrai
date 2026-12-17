import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Clipboard,
  Download,
  FileBarChart2,
  GitCompareArrows,
  History,
  ListChecks,
  Sparkles,
  X,
} from "lucide-react";
import type { AxiomArtifact } from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { AxiomMarkdown } from "./axiom-markdown";
import { GenerativeUiList, type GenUiContext } from "./generative-ui";
import { dateLabel } from "./model";

const KIND_LABELS: Record<AxiomArtifact["kind"], string> = {
  report: "Marketing Report",
  comparison: "Competitor Comparison",
  strategy: "Content Strategy",
  action_plan: "SEO Action Plan",
  citation_analysis: "Citation Analysis",
  chart_table: "Data & Charts",
  memory_timeline: "Memory Timeline",
};

export function ArtifactKindBadge({ kind }: { kind: AxiomArtifact["kind"] }) {
  return (
    <span className="ax-artifact-badge">
      <ArtifactKindIcon kind={kind} />
      {KIND_LABELS[kind]}
    </span>
  );
}

function ArtifactKindIcon({ kind }: { kind: AxiomArtifact["kind"] }) {
  switch (kind) {
    case "comparison":
      return <GitCompareArrows size={13} />;
    case "action_plan":
      return <ListChecks size={13} />;
    case "memory_timeline":
      return <History size={13} />;
    default:
      return <FileBarChart2 size={13} />;
  }
}

function artifactToMarkdown(artifact: AxiomArtifact): string {
  const lines: string[] = [
    `# ${artifact.title}`,
    artifact.subtitle ? `> ${artifact.subtitle}` : "",
    "",
    artifact.markdown || artifact.summary || "",
    "",
  ];
  for (const block of artifact.blocks) {
    lines.push(`## ${block.title}`);
    if (block.type === "metric_summary") {
      for (const m of block.metrics) {
        lines.push(
          `- **${m.label}:** ${m.value}${m.delta ? ` (${m.delta})` : ""}`,
        );
      }
    } else if (block.type === "action_plan") {
      block.items.forEach((item, idx) => {
        lines.push(
          `${idx + 1}. **[${item.priority}] ${item.title}** — ${item.rationale}`,
        );
      });
    } else if (block.type === "comparison_chart") {
      lines.push("| Brand | Visibility | Mentions |");
      lines.push("| --- | --- | --- |");
      for (const r of block.rows) {
        lines.push(
          `| ${r.name} | ${r.visibility == null ? "—" : `${(r.visibility * 100).toFixed(1)}%`} | ${r.mentions} |`,
        );
      }
    } else if (block.type === "content_brief") {
      lines.push(`- Target page: ${block.targetPage}`);
      lines.push(`- Angle: ${block.angle}`);
      block.outline.forEach((step, idx) => lines.push(`  ${idx + 1}. ${step}`));
    }
    lines.push("");
  }
  return lines.filter((l, i, arr) => l !== "" || arr[i - 1] !== "").join("\n");
}

export function ArtifactWorkspace({
  artifacts,
  activeId,
  onSelect,
  onClose,
  onAskAboutArtifact,
  context,
}: {
  artifacts: AxiomArtifact[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  onAskAboutArtifact?: (artifact: AxiomArtifact, question: string) => void;
  context: GenUiContext;
}) {
  const active =
    artifacts.find((a) => a.id === activeId) ?? artifacts[artifacts.length - 1];
  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = Number(
        window.localStorage.getItem("marrai:artifact-width"),
      );
      if (Number.isFinite(saved) && saved >= 360 && saved <= 900) return saved;
    } catch {
      // Ignore storage failures.
    }
    return 490;
  });
  const [copied, setCopied] = useState(false);
  const [followUp, setFollowUp] = useState("");
  const [tab, setTab] = useState<"visuals" | "brief">("visuals");
  const dragging = useRef(false);

  const onPointerMove = useCallback((event: PointerEvent) => {
    if (!dragging.current) return;
    const next = Math.max(
      360,
      Math.min(
        Math.round(window.innerWidth * 0.6),
        window.innerWidth - event.clientX,
      ),
    );
    setWidth(next);
  }, []);

  const onPointerUp = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    document.body.style.userSelect = "";
    try {
      window.localStorage.setItem("marrai:artifact-width", String(width));
    } catch {
      // Ignore.
    }
  }, [width]);

  useEffect(() => {
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  if (!active) return null;

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(artifactToMarkdown(active));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  function exportMarkdown() {
    const md = artifactToMarkdown(active);
    const url = URL.createObjectURL(
      new Blob([md], { type: "text/markdown;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${
      active.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "axiom-artifact"
    }.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <aside
      className="ax-artifact-pane"
      style={{ width }}
      aria-label="Interactive artifact workspace"
    >
      <div
        className="ax-artifact-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize artifact panel"
        onPointerDown={() => {
          dragging.current = true;
          document.body.style.userSelect = "none";
        }}
      />
      <div className="ax-artifact-inner">
        <header className="ax-artifact-header">
          <div className="ax-artifact-title-row">
            <ArtifactKindBadge kind={active.kind} />
            <div className="ax-artifact-actions">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title={copied ? "Copied markdown" : "Copy Markdown"}
                aria-label="Copy artifact as Markdown"
                onClick={() => void copyMarkdown()}
              >
                {copied ? <Check size={14} /> : <Clipboard size={14} />}
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title="Export .md"
                aria-label="Export artifact as Markdown"
                onClick={exportMarkdown}
              >
                <Download size={14} />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                title="Close workspace"
                aria-label="Close artifact workspace"
                onClick={onClose}
              >
                <X size={14} />
              </Button>
            </div>
          </div>
          <h3>{active.title}</h3>
          <p className="ax-artifact-sub">
            {active.subtitle ? `${active.subtitle} · ` : ""}
            Generated {dateLabel(active.createdAt)}
          </p>

          {artifacts.length > 1 && (
            <div
              className="ax-artifact-switcher"
              role="tablist"
              aria-label="Chat artifacts"
            >
              {artifacts.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  role="tab"
                  aria-selected={art.id === active.id}
                  onClick={() => onSelect(art.id)}
                >
                  {KIND_LABELS[art.kind]}
                </button>
              ))}
            </div>
          )}

          {active.markdown && (
            <div className="ax-segment ax-artifact-mode">
              <button
                type="button"
                aria-pressed={tab === "visuals"}
                onClick={() => setTab("visuals")}
              >
                Visual workspace ({active.blocks.length})
              </button>
              <button
                type="button"
                aria-pressed={tab === "brief"}
                onClick={() => setTab("brief")}
              >
                Full write-up
              </button>
            </div>
          )}
        </header>

        <div className="ax-artifact-scroll">
          {tab === "visuals" ? (
            <>
              {active.summary && !active.summary.includes("|") && (
                <div className="ax-artifact-summary">
                  <Sparkles size={13} />
                  <p>{active.summary}</p>
                </div>
              )}
              <GenerativeUiList
                blocks={active.blocks}
                context={{ ...context, compact: true }}
              />
            </>
          ) : (
            <div className="ax-artifact-doc">
              <AxiomMarkdown text={active.markdown ?? active.summary ?? ""} />
            </div>
          )}
        </div>

        {onAskAboutArtifact && (
          <form
            className="ax-artifact-ask"
            onSubmit={(e) => {
              e.preventDefault();
              const q = followUp.trim();
              if (!q) return;
              onAskAboutArtifact(active, q);
              setFollowUp("");
            }}
          >
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              placeholder={`Ask Axiom about this ${KIND_LABELS[active.kind].toLowerCase()}…`}
              aria-label="Ask Axiom a follow-up about this artifact"
              maxLength={500}
            />
            <Button
              type="submit"
              size="icon-xs"
              disabled={!followUp.trim()}
              aria-label="Send artifact follow-up"
            >
              <ArrowUp size={13} />
            </Button>
          </form>
        )}
      </div>
    </aside>
  );
}
