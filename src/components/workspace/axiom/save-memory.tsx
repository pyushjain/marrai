import { useState } from "react";
import { BookmarkPlus, ThumbsUp, ThumbsDown } from "lucide-react";
import type { AxiomTurn } from "@marrai/contracts";
import type { RequestApi } from "../client";
export function SaveMemory({
  turn,
  request,
  path,
  update,
}: {
  turn: AxiomTurn;
  request: RequestApi;
  path: string;
  update: (t: AxiomTurn) => void;
}) {
  const [mode, setMode] = useState<"up" | "down" | "save">(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [category, setCategory] = useState("decision");
  return (
    <>
      {(["up", "down", "save"] as const).map((v) => (
        <button
          type="button"
          className="ax-turn-action"
          key={v}
          aria-label={
            v === "up"
              ? "Helpful response"
              : v === "down"
                ? "Unhelpful response"
                : "Save to Memory"
          }
          aria-pressed={mode === v || turn.feedback === v}
          disabled={busy}
          onClick={() => {
            setMode(mode === v ? undefined : v);
            setError("");
          }}
        >
          {v === "up" ? (
            <ThumbsUp size={14} />
          ) : v === "down" ? (
            <ThumbsDown size={14} />
          ) : (
            <>
              <BookmarkPlus size={14} /> Save to Memory
            </>
          )}
        </button>
      ))}
      {mode && (
        <form
          className="hs-save"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const note = String(
              new FormData(e.currentTarget).get("note"),
            ).trim();
            const save = mode === "save",
              failed = save && category === "failed";
            setBusy(true);
            setError("");
            try {
              update(
                await request<AxiomTurn>(
                  path + "/turns/" + turn.id + "/feedback",
                  "PATCH",
                  {
                    feedback: failed
                      ? "down"
                      : save
                        ? undefined
                        : turn.feedback === mode && !note
                          ? null
                          : mode,
                    category: save
                      ? failed
                        ? "learned_insight"
                        : category
                      : "user_feedback",
                    note: failed
                      ? "Failed tactic. Avoid repeating. " + note
                      : note || undefined,
                    retainToMemory: save || !!note,
                  },
                ),
              );
              setMode(undefined);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Unable to save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode === "save" && (
            <select
              aria-label="Save as"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="decision">Confirmed decision</option>
              <option value="constraint">Constraint</option>
              <option value="failed">Failed tactic · Avoid</option>
              <option value="learned_insight">Lesson</option>
            </select>
          )}
          <textarea
            name="note"
            aria-label="Memory note"
            maxLength={900}
            required={mode === "save" && category !== "decision"}
            placeholder={
              mode === "save"
                ? "What should Axiom remember?"
                : "Optional reason · Adding a reason saves this feedback to Hindsight"
            }
          />
          <button className="hs-primary" disabled={busy}>
            {busy
              ? "Saving…"
              : mode === "save"
                ? "Save experience"
                : "Submit feedback"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setMode(undefined)}
          >
            Cancel
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}
