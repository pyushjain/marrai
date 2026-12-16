import { useRef, useState } from "react";
import type { InvestigationCard, InvestigationLayout } from "@marrai/contracts";
import { defaultLayout, orderedCards } from "../model";

export function useInvestigationLayout(
  cards: InvestigationCard[],
  stored: InvestigationLayout,
  persist?: (next: InvestigationLayout) => Promise<unknown>,
) {
  const [optimistic, setOptimistic] = useState<InvestigationLayout>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const layout = optimistic ?? stored;
  const ordered = orderedCards(cards, layout);
  const pinned = (id: string) => layout.pinned.includes(id);

  async function update(next: InvestigationLayout, label: string) {
    if (!persist || lock.current) return;
    lock.current = true;
    setMessage("");
    setOptimistic(next);
    setSaving(true);
    try {
      await persist(next);
      setMessage(label);
    } catch {
      setMessage(
        "Layout could not be saved. The previous layout was restored.",
      );
    } finally {
      setOptimistic(undefined);
      setSaving(false);
      lock.current = false;
    }
  }
  function move(id: string, targetId?: string) {
    if (!targetId || id === targetId || pinned(id) !== pinned(targetId)) return;
    const order = ordered.map((c) => c.id);
    const from = order.indexOf(id),
      to = order.indexOf(targetId);
    if (from < 0 || to < 0) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    void update({ ...layout, order }, `Module moved to position ${to + 1}.`);
  }
  function toggle(key: "pinned" | "collapsed", id: string) {
    const had = layout[key].includes(id);
    if (!had && key === "pinned" && layout.pinned.length >= 12) {
      setMessage("You can pin up to 12 modules.");
      return;
    }
    void update(
      {
        ...layout,
        [key]: had ? layout[key].filter((v) => v !== id) : [...layout[key], id],
      },
      "Layout saved.",
    );
  }
  return {
    layout,
    ordered,
    saving,
    message,
    move,
    toggle,
    pinned,
    reset: () => void update(defaultLayout(), "Default layout restored."),
  };
}
