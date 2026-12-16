import type { AxiomThread } from "@marrai/contracts";
import { useEffect, useState } from "react";
import {
  Bookmark,
  BrainCircuit,
  Check,
  FileSearch,
  GitCompareArrows,
  MessagesSquare,
  Pencil,
  Plus,
  Search,
  Telescope,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { dateLabel, resultOf, type Investigation } from "./model";

export function InvestigationHistory({
  rows,
  selected,
  select,
  start,
  compare,
  openBank,
  memoryCount = 0,
  workspace,
  domain,
  preparing,
  conversations,
  thread,
  rename,
  save,
  remove,
  refresh,
}: {
  rows: Investigation[];
  selected?: string;
  select: (id: string) => void;
  start?: () => void;
  compare: () => void;
  openBank?: () => void;
  memoryCount?: number;
  workspace?: string;
  domain: string;
  preparing: boolean;
  conversations?: AxiomThread[];
  thread?: string;
  rename?: (id: string, title: string) => Promise<void>;
  save?: (id: string, saved: boolean) => Promise<void>;
  remove?: (id: string) => Promise<void>;
  refresh?: (query?: string) => Promise<void>;
}) {
  const [query, search] = useState("");
  const [scope, setScope] = useState<"all" | "saved">("all");
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState("");
  const chatMode = conversations !== undefined;

  useEffect(() => {
    if (!chatMode || !refresh) return;
    const timer = setTimeout(() => {
      void refresh(query.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [chatMode, query, refresh]);

  const term = query.trim().toLowerCase();
  const visibleChats =
    term && !refresh
      ? (conversations ?? []).filter((chat) =>
          `${chat.title} ${chat.id}`.toLowerCase().includes(term),
        )
      : (conversations ?? []);

  const visibleInvestigations = rows.filter((row) => {
    const saved = Boolean(resultOf(row)?.saved);
    if (scope === "saved" && !saved) return false;
    if (!term) return true;
    return `${row.title} ${row.body.task ?? ""} ${resultOf(row)?.summary ?? ""}`
      .toLowerCase()
      .includes(term);
  });

  const recentInvestigations = rows
    .filter((r) => r.status === "completed")
    .slice(0, 6);

  return (
    <div className="ax-library-inner">
      <div className="ax-library-heading">
        <span className="ax-agent-mark">
          <Telescope size={18} />
        </span>
        <strong>{chatMode ? "Axiom" : "Investigations"}</strong>
      </div>
      {start && (
        <Button
          size="sm"
          className="ax-new"
          disabled={preparing}
          onClick={start}
        >
          <Plus /> New chat
        </Button>
      )}
      <div className="ax-sidebar-tools">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full justify-start"
          onClick={compare}
        >
          <GitCompareArrows size={14} /> Compare memory off / on
        </Button>
        {openBank && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full justify-start"
            onClick={openBank}
          >
            <BrainCircuit size={14} /> Memory bank ({memoryCount})
          </Button>
        )}
      </div>
      {!chatMode && (
        <div className="ax-library-switch" role="group" aria-label="Filter investigations">
          <button
            type="button"
            aria-pressed={scope === "all"}
            onClick={() => setScope("all")}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={scope === "saved"}
            onClick={() => setScope("saved")}
          >
            Saved
          </button>
        </div>
      )}
      <label className="ax-search">
        <Search size={14} />
        <input
          aria-label={chatMode ? "Search chats" : "Search investigations"}
          placeholder={chatMode ? "Search chats" : "Search investigations"}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <nav
        aria-label={chatMode ? "Chats" : "Investigations"}
        className="ax-thread-list"
      >
        {chatMode ? (
          <>
            <ul className="ax-conversations">
              {visibleChats.map((chat) => (
                <li key={chat.id}>
                  {editing === chat.id ? (
                    <form
                      className="ax-conversation-edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const title = draft.trim();
                        if (!title || !rename) return;
                        void rename(chat.id, title).then(() => setEditing(""));
                      }}
                    >
                      <input
                        className="ax-input"
                        aria-label="Chat title"
                        value={draft}
                        maxLength={160}
                        autoFocus
                        onChange={(e) => setDraft(e.target.value)}
                      />
                      <button
                        type="submit"
                        aria-label="Save chat title"
                        title="Save title"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel rename"
                        title="Cancel"
                        onClick={() => setEditing("")}
                      >
                        <X size={14} />
                      </button>
                    </form>
                  ) : (
                    <div className="ax-conversation-row">
                      <button
                        className="ax-library-row"
                        type="button"
                        aria-current={chat.id === thread ? "page" : undefined}
                        title={chat.title}
                        onClick={() => select(`chat:${chat.id}`)}
                      >
                        <MessagesSquare size={14} />
                        <span>
                          <strong>{chat.title}</strong>
                          <small>
                            {chat.updatedAt
                              ? dateLabel(chat.updatedAt, false)
                              : ""}
                            {chat.turnCount != null
                              ? ` · ${chat.turnCount} message${chat.turnCount === 1 ? "" : "s"}`
                              : ""}
                          </small>
                        </span>
                        {chat.saved && (
                          <Bookmark className="ax-bookmarked" size={11} />
                        )}
                      </button>
                      {rename && (
                        <button
                          type="button"
                          className="ax-conversation-action"
                          aria-label={`Rename ${chat.title}`}
                          title="Rename chat"
                          onClick={() => {
                            setDraft(chat.title);
                            setEditing(chat.id);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      {save && (
                        <button
                          type="button"
                          className="ax-conversation-action"
                          aria-label={
                            chat.saved
                              ? `Unsave ${chat.title}`
                              : `Save ${chat.title}`
                          }
                          aria-pressed={Boolean(chat.saved)}
                          title={chat.saved ? "Unsave chat" : "Save chat"}
                          onClick={() => void save(chat.id, !chat.saved)}
                        >
                          <Bookmark
                            className={chat.saved ? "fill-current" : ""}
                            size={12}
                          />
                        </button>
                      )}
                      {remove && (
                        <button
                          type="button"
                          className="ax-conversation-action"
                          aria-label={`Delete ${chat.title}`}
                          title="Delete chat"
                          onClick={() => void remove(chat.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!visibleChats.length && (
              <p className="ax-library-empty">
                {query
                  ? "No chats match this search."
                  : "Start a conversation to see it here."}
              </p>
            )}
            {recentInvestigations.length > 0 && (
              <details className="ax-saved-investigations">
                <summary>
                  Saved investigations ({recentInvestigations.length})
                </summary>
                <ul>
                  {recentInvestigations.map((inv) => (
                    <li key={inv.id}>
                      <button
                        type="button"
                        className="ax-library-row"
                        aria-current={inv.id === selected ? "page" : undefined}
                        title={inv.title}
                        onClick={() => select(inv.id)}
                      >
                        <FileSearch size={14} />
                        <span>
                          <strong>{inv.title}</strong>
                          <small>{dateLabel(inv.observed_at, false)}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        ) : (
          <>
            <ul>
              {visibleInvestigations.map((inv) => (
                <li key={inv.id}>
                  <button
                    type="button"
                    className="ax-library-row"
                    aria-current={inv.id === selected ? "page" : undefined}
                    title={inv.title}
                    onClick={() => select(inv.id)}
                  >
                    <FileSearch size={14} />
                    <span>
                      <strong>{inv.title}</strong>
                      <small>{dateLabel(inv.observed_at, false)}</small>
                    </span>
                    {resultOf(inv)?.saved && (
                      <Bookmark className="ax-bookmarked" size={11} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {!visibleInvestigations.length && (
              <p className="ax-library-empty">
                No investigations match these filters.
              </p>
            )}
          </>
        )}
      </nav>
      <div className="ax-library-footer">
        <div>
          <span>
            <strong>{workspace || domain}</strong>
            <small>{domain}</small>
          </span>
        </div>
      </div>
    </div>
  );
}
