// Earlier workspaces saved some UI labels alongside the evidence. Translate those
// known labels for display without changing stored records, IDs or measurements.
const legacyLabels: Record<string, string> = {
  "Marrai simulation": "Marrai",
  "Synthetic panel": "Buyer panel",
  "Synthetic GSC-shaped panel": "Keyword rankings",
  "Synthetic history": "Workspace history",
  "CSV import": "CSV",
  "CRM visibility import": "CRM visibility snapshot",
  "Search Console import": "Search Console rankings",
  visibility_import: "Visibility snapshot",
};

export function recordLabel(text: string) {
  return Object.hasOwn(legacyLabels, text) ? legacyLabels[text] : text
    .replace(/^Synthetic keyword panel · week /, "Keyword rankings · week ")
    .replace(/^Simulated (?=keyword rankings,|[^:]+ response \((?:US|IN)\):)/, "")
    .replace(/^Synthetic buyer panel: |^Simulated answer: /, "")
    .replace(/^(\d+) synthetic clicks across /, "$1 clicks across ")
    .replace(/^(?:synthetic|imported|live) answers, (\d{4}-)/, "Workspace answers, $1")
    .replace(/^QueueFern published a synthetic comparison guide;/, "QueueFern published a comparison guide;");
}

export function recordDetails(body: Record<string, unknown>) {
  return JSON.stringify(body, (key, value: unknown) => {
    if (key === "origin" || key === "origins") return undefined;
    if (typeof value === "string" && ["provider", "platform", "label", "kind", "title", "summary", "text", "experience"].includes(key)) return recordLabel(value);
    if (value && typeof value === "object" && "importDetails" in value) {
      const { importDetails, ...rest } = value;
      return { ...rest, answerDetails: importDetails };
    }
    return value;
  }, 2);
}
