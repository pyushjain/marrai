import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Crosshair,
  FlaskConical,
  Globe,
  Link2,
  LoaderCircle,
} from "lucide-react";
import type { InvestigationSuggestion } from "@marrai/contracts";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";

export function CommandComposer({
  task,
  setTask,
  inputRef,
  run,
  preparing,
  active,
  compact,
  followUp,
}: {
  task: string;
  setTask: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  run: () => void;
  preparing: boolean;
  active: boolean;
  compact?: boolean;
  followUp?: boolean;
}) {
  const valid = task.trim().length >= 3 && task.trim().length <= 1000;
  return (
    <form
      className={`ax-composer${compact ? " ax-composer-compact" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <label htmlFor="axiom-task">
        {followUp ? "Follow-up question" : "Investigation question"}
      </label>
      <textarea
        id="axiom-task"
        ref={inputRef}
        rows={compact ? 1 : 3}
        maxLength={1000}
        value={task}
        onChange={(e) => setTask(e.target.value)}
        placeholder={
          followUp
            ? "What would you like to look into next?"
            : "How visible are we in AI search, and what should we improve?"
        }
        onKeyDown={(e) => {
          if (
            !e.nativeEvent.isComposing &&
            (e.metaKey || e.ctrlKey) &&
            e.key === "Enter"
          ) {
            e.preventDefault();
            run();
          }
        }}
      />
      <div className="ax-composer-footer">
        <small>
          {task.length > 900 ? (
            `${task.length} / 1,000`
          ) : (
            <>
              <kbd>Ctrl / ⌘</kbd> <kbd>↵</kbd>
            </>
          )}
        </small>
        <Button
          size="sm"
          type="submit"
          disabled={!valid || preparing || active}
        >
          {preparing ? (
            <>
              <LoaderCircle className="motion-safe:animate-spin" /> Preparing…
            </>
          ) : (
            <>
              {followUp ? "Run follow-up" : "Investigate"} <ArrowRight />
            </>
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
  "suggestion-experiment": [FlaskConical, "Decide what to test next"],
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
        Investigation objectives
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
