import {
  ArrowUp,
  CornerDownLeft,
  ListPlus,
  Orbit,
  ArrowUpRight,
  ChartNoAxesCombined,
  Crosshair,
  Globe,
  Link2,
  LoaderCircle,
} from "lucide-react";
import type { InvestigationSuggestion } from "@marrai/contracts";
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
}) {
  const valid = task.trim().length >= 3 && task.trim().length <= 1000;
  const canSend = valid && !preparing && !active;
  return (
    <form
      className="ax-composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) run();
      }}
    >
      <Orbit className="ax-composer-mark" size={18} />
      <label className="sr-only" htmlFor="axiom-task">
        {followUp ? "Follow-up question" : "Investigation question"}
      </label>
      <textarea
        id="axiom-task"
        ref={inputRef}
        rows={1}
        maxLength={1000}
        value={task}
        onChange={(e) => setTask(e.target.value)}
        placeholder={
          followUp
            ? "Ask a follow-up about this investigation…"
            : "Ask Axiom a marketing question…"
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!e.repeat) e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="ax-composer-footer">
        {task.length > 900 && <small>{task.length}/1000</small>}
        {suggestions.length > 0 && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <Button
                size="icon-xs"
                variant="ghost"
                type="button"
                title="Suggested follow-ups"
                aria-label="Suggested follow-ups"
              >
                <ListPlus />
              </Button>
            </Popover.Trigger>
            <Popover.Content
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                inputRef.current?.focus();
              }}
              side="top"
              align="end"
              sideOffset={12}
              className="ax-prompts"
            >
              <strong>Suggested follow-ups</strong>
              {suggestions.map((q, i) => (
                <Popover.Close asChild key={i}>
                  <button type="button" onClick={() => choose(q)}>
                    {q}
                    <CornerDownLeft size={12} />
                  </button>
                </Popover.Close>
              ))}
            </Popover.Content>
          </Popover.Root>
        )}
        <Button
          size="icon-sm"
          type="submit"
          aria-label={followUp ? "Run follow-up" : "Investigate"}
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
    </form>
  );
}

const objectives = {
  "suggestion-visibility": [
    ChartNoAxesCombined,
    "Understand our AI visibility",
  ],
  "suggestion-competitors": [Crosshair, "See where competitors outperform us"],
  "suggestion-audit": [Globe, "Prioritize website improvements"],
  "suggestion-citations": [Link2, "Find missed citation opportunities"],
} as const;

export function Objectives({
  suggestions,
  choose,
}: {
  suggestions: InvestigationSuggestion[];
  choose: (prompt: string) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <section aria-labelledby="ax-objectives">
      <h3 id="ax-objectives" className="ax-overline mb-3">
        Suggested investigations
      </h3>
      <div className="ax-objectives">
        {suggestions.map((s) => {
          const [Icon, title] = objectives[s.id as keyof typeof objectives] ?? [
            Crosshair,
            s.title,
          ];
          return (
            <button
              type="button"
              key={s.id}
              onClick={() => choose(s.prompt)}
              className="ax-objective"
            >
              <Icon size={16} />
              <span>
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
