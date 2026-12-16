export type Project = {
  domain: string;
  competitors: string[];
};

export const competitorFields = [
  "competitor1",
  "competitor2",
  "competitor3",
] as const;
export type ProjectField = "domain" | (typeof competitorFields)[number];

const domainPattern =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

export function normalizeDomain(value: string) {
  if (!value || value.length > 2048 || /\s/.test(value)) {
    return null;
  }

  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    ) {
      return null;
    }

    const hostname = url.hostname.replace(/\.$/, "").replace(/^www\./, "");
    return hostname.length <= 253 && domainPattern.test(hostname)
      ? hostname
      : null;
  } catch {
    return null;
  }
}

export function parseProjectForm(form: FormData) {
  const errors: Partial<Record<ProjectField, string>> = {};
  const rawDomain = form.get("domain");
  const domain =
    typeof rawDomain === "string" ? normalizeDomain(rawDomain.trim()) : null;

  if (!domain) {
    errors.domain = "Enter a valid domain, such as example.com.";
  }

  const competitors = new Set<string>();
  for (const field of competitorFields) {
    const value = form.get(field);
    if (value === null || (typeof value === "string" && !value.trim())) {
      continue;
    }

    const competitor =
      typeof value === "string" ? normalizeDomain(value.trim()) : null;
    if (!competitor) {
      errors[field] = "Enter a valid competitor domain.";
    } else if (competitor === domain) {
      errors[field] = "Use a different domain from your organization.";
    } else if (competitors.has(competitor)) {
      errors[field] = "You already added this competitor.";
    } else {
      competitors.add(competitor);
    }
  }

  if (!domain || Object.keys(errors).length > 0) {
    return { errors };
  }

  return { project: { domain, competitors: [...competitors] } };
}

export function readProject(value: unknown): Project | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("domain" in value) ||
    !("competitors" in value)
  ) {
    return null;
  }

  if (
    typeof value.domain !== "string" ||
    !Array.isArray(value.competitors) ||
    !value.competitors.every(
      (competitor): competitor is string => typeof competitor === "string",
    )
  ) {
    return null;
  }

  return { domain: value.domain, competitors: value.competitors };
}
