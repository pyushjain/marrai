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
import type { AxiomArtifact } from "@marrai/contracts";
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
                <span className="ax-memory-label">
                  {memoryEnabled
                    ? "Hindsight Memory ON"
                    : "Memory OFF (Stateless)"}
                </span>
                <span className="ax-memory-label-short" aria-hidden="true">
                  Memory {memoryEnabled ? "ON" : "OFF"}
                </span>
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
                        and optimization outcomes from Hindsight. Axiom queues
                        summaries of new analyses and recommendations for
                        retention.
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

export function Objectives({
  domain,
  choose,
}: {
  domain: string;
  choose: (prompt: string) => void;
}) {
  const defaults = [
    [
      ChartNoAxesCombined,
      "Set priorities",
      "Priorities · Memory",
      "What should we prioritize next within our current team and budget constraints?",
    ],
    [
      Crosshair,
      "Find citation gaps",
      "Competitors",
      domain === "attio.com"
        ? "Compare our AI visibility vs HubSpot and Zoho, and show where we're losing first-party citations"
        : "Compare our AI visibility against tracked competitors and show where we're losing first-party citations",
    ],
    [
      Globe,
      "Review past tactics",
      "Past Lessons",
      "Which past SEO tactics failed or were rejected, and what worked instead?",
    ],
    [
      Link2,
      "Plan the next 30 days",
      "30-Day Plan",
      "Build a 30-day citation action plan that respects our past decisions",
    ],
  ] as const;
  return (
    <section aria-labelledby="ax-objectives" className="ax-starter-section">
      <h3 id="ax-objectives" className="ax-overline mb-2.5">
        Suggested starting points
      </h3>
      <div className="ax-starter-grid">
        {defaults.map(([Icon, title, category, prompt]) => {
          return (
            <button
              type="button"
              key={title}
              onClick={() => choose(prompt)}
              className="ax-starter-card"
            >
              <span className="ax-starter-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="ax-starter-copy">
                <span className="ax-starter-category">{category}</span>
                <strong>{title}</strong>
                <small>{prompt}</small>
              </span>
              <ArrowUpRight size={14} className="ax-muted" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
