import type { Entry, Project } from "@marrai/contracts";
import { Button } from "@/components/ui/button";

export type Act = (
  path: string,
  payload: unknown,
  method?: string,
) => Promise<boolean | undefined>;
export const panel = "panel space-y-4";
export const input =
  "block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-[13px] shadow-xs";
export const small = "text-xs leading-relaxed text-muted-foreground";

export function ProfileForm({ p, act }: { p: Project; act: Act }) {
  return (
    <section className={panel}>
      <h3>Confirm business context</h3>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          act(
            "",
            {
              ...f,
              keywords: String(f.keywords)
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            },
            "PATCH",
          );
        }}
      >
        {(
          [
            "brand",
            "industry",
            "audience",
            "goals",
            "constraints",
            "keywords",
          ] as const
        ).map((k) => (
          <label key={k} className="text-sm capitalize">
            {k === "constraints"
              ? "Constraints and budget"
              : k === "keywords"
                ? "Target keywords (comma separated)"
                : k}
            <input
              className={input}
              required={k === "brand"}
              name={k}
              defaultValue={
                k === "keywords"
                  ? p.profile.keywords?.join(", ")
                  : (p.profile[k] ?? (k === "brand" ? p.domain : ""))
              }
            />
          </label>
        ))}
        <Button>Confirm and retain</Button>
      </form>
    </section>
  );
}

export function JobState({ row }: { row: Entry<unknown> }) {
  return (
    <p role="status" className={small}>
      {row.status === "failed"
        ? String((row.body as { error?: string }).error ?? "Run failed")
        : row.status === "running"
          ? "Processing project evidence…"
          : "Queued for the workspace worker…"}
    </p>
  );
}
