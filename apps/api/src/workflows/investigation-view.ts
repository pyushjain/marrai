import { approvalAction, type Entry } from "@marrai/contracts";

// Saved investigations are historical evidence. Omit retired controls on read,
// so reopening a run doesn't offer an action the workspace can no longer take.
export function investigationView(row: Entry): Entry {
  const { cards, approvals } = row.body;
  if (!Array.isArray(cards) || !Array.isArray(approvals)) {
    if (!("transcript" in row.body)) return row;
    const body = { ...row.body };
    delete body.transcript;
    return { ...row, body };
  }
  return {
    ...row,
    body: {
      ...row.body,
      approvals: approvals.filter((a) => approvalAction.options.includes(a.action)),
      cards: cards.flatMap((card) => {
        if (card.kind === "experiment" || card.id.startsWith("card-experiment")) return [];
        if (card.kind === "approval" && !approvalAction.options.includes(card.action)) return [];
        if (card.kind !== "actions" || !Array.isArray(card.items)) return [card];
        const items = card.items.flatMap((item: Record<string, unknown>) => {
          if (item.id === "act-experiment") return [];
          const current = { ...item };
          delete current.experiment;
          return [current];
        });
        return items.length ? [{ ...card, items }] : [];
      }),
    },
  };
}
