import { useState, type RefObject } from "react";
import { ArrowUpRight, Search, Star } from "lucide-react";
import { Drawer } from "./drawer";
import {
  dateLabel,
  isActive,
  pendingOf,
  resultOf,
  statusOf,
  type Investigation,
} from "./model";

const filters = [
  "All",
  "Active",
  "Completed",
  "Failed",
  "Saved",
  "Awaiting approval",
] as const;
export type HistoryFilter = (typeof filters)[number];

export function InvestigationHistory({
  rows,
  selected,
  restore,
  initialFilter,
  close,
  select,
}: {
  rows: Investigation[];
  selected?: string;
  restore: RefObject<HTMLElement | null>;
  initialFilter: HistoryFilter;
  close: () => void;
  select: (id: string) => void;
}) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState("");
  const visible = rows.filter((row) => {
    const result = resultOf(row);
    if (
      !`${row.title} ${row.body.task ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false;
    switch (filter) {
      case "Active":
        return isActive(row);
      case "Completed":
        return row.status === "completed";
      case "Failed":
        return row.status === "failed";
      case "Saved":
        return result?.saved;
      case "Awaiting approval":
        return pendingOf(result).length > 0;
      default:
        return true;
    }
  });
  return (
    <Drawer
      open
      close={close}
      title="Investigation history"
      description="Find and reopen work in this workspace."
      side="left"
      restore={restore}
    >
      <label className="ax-search">
        <Search size={16} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search investigations"
          placeholder="Search title or question…"
        />
      </label>
      <div className="ax-filters" aria-label="Filter investigations">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === filter}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      <p className="ax-overline ax-muted" role="status">
        {visible.length}{" "}
        {visible.length === 1 ? "investigation" : "investigations"}
      </p>
      <ul className="ax-history-list">
        {visible.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              aria-current={row.id === selected ? "true" : undefined}
              onClick={() => select(row.id)}
            >
              <span>
                <strong>{row.title}</strong>
                <small>
                  {statusOf(row)} · {dateLabel(row.observed_at)}
                </small>
              </span>
              {resultOf(row)?.saved ? (
                <Star size={15} />
              ) : (
                <ArrowUpRight size={15} />
              )}
            </button>
          </li>
        ))}
      </ul>
      {!visible.length && (
        <p className="ax-muted">
          {rows.length
            ? "No investigations match these filters."
            : "Investigations will appear here once you start one."}
        </p>
      )}
    </Drawer>
  );
}
