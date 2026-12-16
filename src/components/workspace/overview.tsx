import {
  Activity,
  ChartSpline,
  ChevronRight,
  Eye,
  MessageSquareText,
  ScanSearch,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import type { Snapshot } from "@marrai/contracts";
import { AnalyticsDashboard, type LoadAnalytics } from "./analytics";
import type { Navigate } from "./navigation";

export function Overview({
  s,
  go,
  inspect,
  load,
  investigate,
}: {
  s: Snapshot;
  go: Navigate;
  inspect: (id: string) => void;
  load?: LoadAnalytics;
  investigate: (task: string) => void;
}) {
  return (
    <AnalyticsDashboard
      s={s}
      inspect={inspect}
      load={load}
      onTrack={() => go("AI Visibility")}
      investigate={investigate}
    />
  );
}

const icons: Record<string, LucideIcon> = {
  visibility: Eye,
  keywords: ChartSpline,
  prompt: MessageSquareText,
  scan: ScanSearch,
  context: Settings2,
};
export function ActivityList({
  rows,
  inspect,
}: {
  rows: Snapshot["timeline"];
  inspect: (id: string) => void;
}) {
  return (
    <div className="divide-y">
      {!rows.length && (
        <p className="py-3 text-muted-foreground">
          Your first audit, prompt or decision will appear here.
        </p>
      )}
      {rows.map((r) => {
        const Icon = icons[r.kind] ?? Activity;
        return (
          <button
            className="group flex w-full items-center gap-3 py-3 text-left"
            key={r.id}
            onClick={() => inspect(r.id)}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-[#5c6a75]">
              <Icon size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium group-hover:text-emerald-700">
                {r.title}
              </p>
              <p className="truncate text-[11px] capitalize text-muted-foreground">
                {r.kind.replaceAll("_", " ")} · {r.status} · {r.origin}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {new Date(r.observed_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
            </span>
            <ChevronRight size={14} className="text-zinc-400" />
          </button>
        );
      })}
    </div>
  );
}
