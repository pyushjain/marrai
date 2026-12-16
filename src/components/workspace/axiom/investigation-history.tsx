import type { AxiomThread } from "@marrai/contracts";
import { useState } from "react";
import {
  Bookmark,
  ChevronDown,
  GitBranch,
  GitCompareArrows,
  Globe2,
  ListFilter,
  MessagesSquare,
  Plus,
  Search,
  Telescope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  dateLabel,
  isActive,
  pendingOf,
  resultOf,
  statusOf,
  type Investigation,
} from "./model";

export function InvestigationHistory({
  rows,
  selected,
  select,
  start,
  compare,
  workspace,
  domain,
  preparing,
  conversations,
  thread,
}: {
  rows: Investigation[];
  selected?: string;
  select: (id: string) => void;
  start?: () => void;
  compare: () => void;
  workspace?: string;
  domain: string;
  preparing: boolean;
  conversations?: AxiomThread[];
  thread?: string;
}) {
  const [saved, setSaved] = useState(false);
  const [query, search] = useState("");
  const [status, filter] = useState("All statuses");
  const byId = new Map(rows.map((row) => [row.id, row]));
  const visible = rows.filter(
    (row) =>
      (!saved || resultOf(row)?.saved) &&
      `${row.title} ${row.body.task ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "All statuses" ||
        (status === "Active"
          ? isActive(row)
          : status === "Awaiting approval"
            ? !!pendingOf(resultOf(row)).length
            : row.status === status.toLowerCase())),
  );
  // Follow only recorded parent links. Old standalone runs remain standalone.
  const threads = new Map<string, Investigation[]>();
  for (const row of visible) {
    let root = row;
    const seen = new Set([row.id]);
    while (
      root.body.parentId &&
      byId.has(root.body.parentId) &&
      !seen.has(root.body.parentId)
    ) {
      root = byId.get(root.body.parentId)!;
      seen.add(root.id);
    }
    if (!threads.has(root.id)) threads.set(root.id, []);
    threads.get(root.id)!.push(row);
  }
  const rowButton = (row: Investigation, child = false) => (
    <li key={row.id}>
      <button
        className="ax-library-row"
        type="button"
        aria-current={row.id === selected ? "page" : undefined}
        title={row.title}
        onClick={() => select(row.id)}
      >
        {child ? <GitBranch size={14} /> : <MessagesSquare size={14} />}
        <span>
          <strong>{row.title}</strong>
          <small>
            {statusOf(row)} · {dateLabel(row.observed_at, false)}
          </small>
        </span>
        {resultOf(row)?.saved && (
          <Bookmark className="ax-bookmarked" size={11} />
        )}
      </button>
    </li>
  );
  return (
    <div className="ax-library-inner">
      <div className="ax-library-heading">
        <span className="ax-agent-mark">
          <Telescope size={18} />
        </span>
        <strong>Investigations</strong>
      </div>
      {start && (
        <Button
          size="sm"
          className="ax-new"
          disabled={preparing}
          onClick={start}
        >
          <Plus /> New conversation
        </Button>
      )}
      {conversations && conversations.length > 0 && (
        <ul className="ax-conversations" aria-label="Conversations">
          {conversations.map((chat) => (
            <li key={chat.id}>
              <button
                className="ax-library-row"
                type="button"
                aria-current={chat.id === thread ? "page" : undefined}
                onClick={() => select(`chat:${chat.id}`)}
              >
                <MessagesSquare size={14} />
                <span><strong>{chat.title}</strong></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="ax-search">
        <Search size={14} />
        <input
          aria-label="Search investigations"
          placeholder="Search investigations"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="ax-library-switch">
        <button aria-pressed={!saved} onClick={() => setSaved(false)}>
          Recent
        </button>
        <button aria-pressed={saved} onClick={() => setSaved(true)}>
          <Bookmark size={12} /> Saved
        </button>
      </div>
      <label className="ax-filter">
        <ListFilter size={13} />
        <select
          aria-label="Filter investigations"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          {[
            "All statuses",
            "Active",
            "Completed",
            "Failed",
            "Awaiting approval",
          ].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <ChevronDown size={12} />
      </label>
      <nav className="ax-thread-list" aria-label="Conversations">
        <ul>
          {[...threads].map(([root, turns]) =>
            turns.length === 1 ? (
              rowButton(turns[0], !!turns[0].body.parentId)
            ) : (
              <li key={root}>
                <details
                  open={turns.some((r) => r.id === selected) || undefined}
                >
                  <summary>
                    {byId.get(root)?.title} <small>{turns.length} turns</small>
                  </summary>
                  <ul>
                    {[...turns]
                      .sort((a, b) =>
                        a.observed_at.localeCompare(b.observed_at),
                      )
                      .map((row) => rowButton(row, row.id !== root))}
                  </ul>
                </details>
              </li>
            ),
          )}
        </ul>
        {!visible.length && (
          <p className="ax-library-empty">
            {query || status !== "All statuses"
              ? "No investigations match these filters."
              : saved
                ? "Saved investigations appear here."
                : "Your investigations will appear here."}
          </p>
        )}
      </nav>
      <div className="ax-library-footer">
        <button
          type="button"
          onClick={compare}
          aria-label="Compare memory off / on"
        >
          <GitCompareArrows size={15} /> Compare memory off / on
        </button>
        <div>
          <Globe2 size={15} />
          <span>
            <strong>{workspace || domain}</strong>
            <small>{domain}</small>
          </span>
        </div>
      </div>
    </div>
  );
}
