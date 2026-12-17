import type { AxiomThread } from "@marrai/contracts";
import { useEffect, useState } from "react";
import { Plus, Search, Telescope } from "lucide-react";
import { Button } from "@/components/ui/button";

export function InvestigationHistory({
  select,
  start,
  workspace,
  domain,
  preparing,
  conversations,
  thread,
  refresh,
}: {
  select: (id: string) => void;
  start?: () => void;
  workspace?: string;
  domain: string;
  preparing: boolean;
  conversations?: AxiomThread[];
  thread?: string;
  refresh?: (query?: string) => Promise<void>;
}) {
  const [query, search] = useState("");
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
          `${chat.title}`.toLowerCase().includes(term),
        )
      : (conversations ?? []);

  const today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const group = (chat: AxiomThread) => {
    const date = chat.updatedAt ? new Date(chat.updatedAt).toDateString() : "";
    return date === today.toDateString()
      ? "Today"
      : date === yesterday.toDateString()
        ? "Yesterday"
        : "Earlier";
  };
  return (
    <div className="ax-library-inner">
      <div className="ax-library-heading">
        <span className="ax-agent-mark">
          <Telescope size={18} />
        </span>
        <strong>Axiom</strong>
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
      <label className="ax-search">
        <Search size={14} />
        <input
          aria-label="Search chats"
          placeholder="Search chats"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <nav aria-label="Chats" className="ax-thread-list">
        {["Today", "Yesterday", "Earlier"].map((label) => {
          const chats = visibleChats.filter((chat) => group(chat) === label);
          return chats.length ? (
            <section key={label}>
              <h3 className="ax-overline">{label}</h3>
              <ul>
                {chats.map((chat) => (
                  <li key={chat.id}>
                    <button
                      className="ax-library-row"
                      type="button"
                      aria-current={chat.id === thread ? "page" : undefined}
                      title={chat.title}
                      onClick={() => select(`chat:${chat.id}`)}
                    >
                      <span>
                        <strong>{chat.title}</strong>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null;
        })}
        {!visibleChats.length && (
          <p className="ax-library-empty">
            {query
              ? "No chats match this search."
              : "Start a conversation to see it here."}
          </p>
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
