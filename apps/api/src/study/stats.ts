// Import-time labels are binary judgments, not keyword counts or SERP positions.
export interface CrmAnswer {
  id: string;
  sourceKey: string;
  date: string;
  engine: string;
  promptId: string;
  judged: boolean;
  named: string[];
  linked: string[];
  recommended: string[];
}

export interface CrmStudy {
  brands: Record<string, string>;
  prompts: Record<string, string>;
  engines: Record<string, string>;
  answers: CrmAnswer[];
}

export const crmFocus = ["attio", "hubspot", "zoho-crm", "freshsales"] as const;
export function crmStats(answers: CrmAnswer[], brand: string) {
  const scored = answers.filter((a) => a.judged);
  const recommended = scored.filter((a) => a.recommended.includes(brand));
  return {
    scored: scored.length,
    named: scored.filter((a) => a.named.includes(brand)).length,
    linked: scored.filter((a) => a.linked.includes(brand)).length,
    recommended: recommended.length,
    unlinked: recommended.filter((a) => !a.linked.includes(brand)).length,
  };
}
