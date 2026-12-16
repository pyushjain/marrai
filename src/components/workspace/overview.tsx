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
import { recordLabel } from "./record-details";
import { AnalyticsDashboard, type LoadAnalytics } from "./analytics";
import type { Navigate } from "./navigation";
import { EmptyState } from "./cards";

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
  if (!rows.length)
    return (
      <EmptyState icon={<Activity size={20} />} title="No activity yet">
        Your first audit, prompt or decision will appear here.
      </EmptyState>
    );
  return (
    <ul className="workspace-list">
      {rows.map((r) => {
        const Icon = icons[r.kind] ?? Activity;
        return (
          <li key={r.id}>
            <button
              className="workspace-row"
              onClick={() => inspect(r.id)}
            >
              <span className="workspace-icon">
                <Icon size={14} />
              </span>
              <span className="workspace-row-body">
                <span className="workspace-row-title group-hover:text-emerald-700">
                  {recordLabel(r.title)}
                </span>
                <span className="workspace-row-meta capitalize">
                  {recordLabel(r.kind).replaceAll("_", " ")} · {r.status}
                </span>
              </span>
              <span className="workspace-row-aside">
                {new Date(r.observed_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                })}
                <ChevronRight size={14} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
