import {
  ArrowUp,
  ArrowUpRight,
  BrainCircuit,
  ChartNoAxesCombined,
  CircleOff,
  CornerDownLeft,
  Crosshair,
  Globe,
  Info,
  Link2,
  LoaderCircle,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AxiomArtifact,
  InvestigationSuggestion,
} from "@marrai/contracts";
import type { RefObject } from "react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";

export function CommandComposer({
  task,
  setTask,
  inputRef,
  run,
  preparing,
  active,
  followUp,
  suggestions,
  choose,
  memoryEnabled,
  setMemoryEnabled,
  activeArtifact,
  onClearArtifactContext,
}: {
  task: string;
  setTask: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  run: () => void;
  preparing: boolean;
  active: boolean;
  followUp?: boolean;
  suggestions: string[];
  choose: (q: string) => void;
  memoryEnabled: boolean;
  setMemoryEnabled: (enabled: boolean) => void;
  activeArtifact?: AxiomArtifact;
  onClearArtifactContext?: () => void;
}) {
  const valid = task.trim().length >= 1 && task.trim().length <= 1000;
  const canSend = valid && !preparing && !active;

  return (
    <div className="ax-composer-stack">
      {followUp && suggestions.length > 0 && !preparing && !active && (
        <div
          className="ax-followup-chips"
          aria-label="Contextual follow-up suggestions"
        >
          {suggestions.slice(0, 3).map((q, i) => (
            <button
              key={i}
              type="button"
              className="ax-followup-chip"
              onClick={() => choose(q)}
            >
              <Sparkles size={11} />
              <span>{q}</span>
              <CornerDownLeft size={11} className="ax-muted" />
            </button>
          ))}
        </div>
      )}

      <form
        className="ax-composer-shell"
        data-memory={memoryEnabled ? "on" : "off"}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) run();
        }}
      >
        {activeArtifact && (
          <div className="ax-composer-artifact-pill">
            <span>Context: {activeArtifact.title}</span>
            {onClearArtifactContext && (
              <button
                type="button"
                aria-label="Clear artifact context"
                onClick={onClearArtifactContext}
              >
                <X size={11} />
              </button>
            )}
          </div>
        )}

        <label className="sr-only" htmlFor="axiom-task">
          {followUp ? "Follow-up question" : "Message Axiom"}
        </label>
        <textarea
          id="axiom-task"
          ref={inputRef}
          rows={1}
          maxLength={1000}
          value={task}
          onChange={(e) => setTask(e.target.value)}
          placeholder={
            activeArtifact
              ? `Ask Axiom a follow-up about "${activeArtifact.title}"…`
              : followUp
                ? "Ask a follow-up, share business feedback, or drill into evidence…"
                : "Ask Axiom about AI search visibility, competitors, citations, or priorities…"
          }
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (!e.repeat) e.currentTarget.form?.requestSubmit();
            }
          }}
        />

        <div className="ax-composer-bar">
          <div className="ax-composer-left">
            <div className="ax-memory-switch-wrap">
              <button
                type="button"
                role="switch"
                aria-checked={memoryEnabled}
                aria-label="Toggle Hindsight persistent memory"
                className="ax-memory-toggle"
                data-enabled={memoryEnabled}
                onClick={() => setMemoryEnabled(!memoryEnabled)}
              >
                {memoryEnabled ? (
                  <BrainCircuit size={13} />
                ) : (
                  <CircleOff size={13} />
                )}
                <span>Memory {memoryEnabled ? "ON" : "OFF"}</span>
                <span className="ax-toggle-track" aria-hidden="true">
                  <span className="ax-toggle-thumb" />
                </span>
              </button>

              <Popover.Root>
                <Popover.Trigger asChild>
                  <button
                    type="button"
                    className="ax-memory-info-btn"
                    aria-label="About Memory ON vs OFF"
                    title="Memory ON vs OFF"
                  >
                    <Info size={13} />
                  </button>
                </Popover.Trigger>
                <Popover.Content
                  side="top"
                  align="start"
                  sideOffset={10}
                  className="ax-memory-tooltip"
                >
                  <strong>Hindsight Persistent Memory</strong>
                  <dl>
                    <div>
                      <dt>Memory ON (default)</dt>
                      <dd>
                        Recalls confirmed business constraints, past decisions,
                        and optimization outcomes from Hindsight — and lets you
                        retain new confirmed learnings.
                      </dd>
                    </div>
                    <div>
                      <dt>Memory OFF (stateless)</dt>
                      <dd>
                        Uses only this conversation and live workspace data.
                        Skips Hindsight recall, reflection, and retention for
                        this turn.
                      </dd>
                    </div>
                  </dl>
                </Popover.Content>
              </Popover.Root>
            </div>

            {task.length > 800 && (
              <small className="ax-char-count">{task.length}/1000</small>
            )}
          </div>

          <div className="ax-composer-right">
            <span className="ax-composer-hint">Enter to send</span>
            <Button
              size="icon-sm"
              type="submit"
              className="ax-send-btn"
              aria-label="Send message"
              title="Enter to send · Shift+Enter for a new line"
              disabled={!canSend}
            >
              {preparing ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <ArrowUp />
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

const objectives = {
  "suggestion-visibility": [
    ChartNoAxesCombined,
    "Prioritize AI search visibility improvements",
  ],
  "suggestion-competitors": [
    Crosshair,
    "Compare our visibility against tracked competitors",
  ],
  "suggestion-audit": [Globe, "Turn the latest site audit into an action plan"],
  "suggestion-citations": [Link2, "Find missed first-party citation gaps"],
} as const;

export function Objectives({
  suggestions,
  choose,
}: {
  suggestions: InvestigationSuggestion[];
  choose: (prompt: string) => void;
}) {
  const defaults: InvestigationSuggestion[] = suggestions.length
    ? suggestions
    : [
        {
          id: "suggestion-visibility",
          title: "Prioritize AI search visibility improvements",
          prompt:
            "Which AI search visibility improvements should we prioritize next?",
          reason: "Grounded in workspace visibility, audit data, and Hindsight memory",
        },
        {
          id: "suggestion-competitors",
          title: "Compare competitor performance",
          prompt:
            "How do we compare against tracked competitors, and where are we losing citations?",
          reason: "Side-by-side brand visibility and prompt gap breakdown",
        },
        {
          id: "suggestion-citations",
          title: "Uncover citation opportunities",
          prompt:
            "Which sources do AI answers cite most, and where are our first-party citation gaps?",
          reason: "Third-party vs first-party citation source analysis",
        },
        {
          id: "suggestion-audit",
          title: "Review past decisions & constraints",
          prompt:
            "What past marketing decisions, constraints, and outcomes should guide our next quarter?",
          reason: "Chronological Hindsight business memory timeline",
        },
      ];

  return (
    <section aria-labelledby="ax-objectives" className="ax-starter-section">
      <h3 id="ax-objectives" className="ax-overline mb-2.5">
        Suggested starting points
      </h3>
      <div className="ax-starter-grid">
        {defaults.map((s) => {
          const [Icon, title] = objectives[s.id as keyof typeof objectives] ?? [
            Crosshair,
            s.title,
          ];
          return (
            <button
              type="button"
              key={s.id}
              onClick={() => choose(s.prompt)}
              className="ax-starter-card"
            >
              <span className="ax-starter-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="ax-starter-copy">
                <strong>{title}</strong>
                <small>{s.reason}</small>
              </span>
              <ArrowUpRight size={14} className="ax-muted" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
