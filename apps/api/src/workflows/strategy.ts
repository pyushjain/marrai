import {
  question,
  recommendation,
  platformLabel,
  type Entry,
  type Evidence,
  type StrategyResult,
  type MemoryUnit,
} from "@marrai/contracts";
import { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { memory, type MemoryProvider } from "../providers/memory.ts";
import { reasoning, type ReasoningProvider } from "../providers/reasoning.ts";
import { investigationVisibility } from "../visibility/repository.ts";
import { hash } from "./learning.ts";

// This allowlist deliberately excludes all historical experiences, even profile constraints.
export async function evaluationEvidence(s: Store): Promise<Evidence[]> {
  // The imported study's time boundary is fixed. Never pass the all-days
  // dashboard manifest, historical panels, or a mixed sample from other days.
  const current = await s.list("crm_current", 1);
  const groups = current.length
    ? [current]
    : await Promise.all(
        ["scan", "rival_scan", "keywords", "visibility"].map((k) =>
          s.list(k, 12),
        ),
      );
  return groups
    .flat()
    .filter((r) => r.status === "completed")
    .map((r) => evidenceOf(r));
}

function evidenceOf(
  r: Entry,
  summary = String(r.body.summary ?? "").slice(0, 900),
): Evidence {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    summary,
    at: new Date(r.observed_at).toISOString(),
    origin: r.origin,
  };
}

export async function investigationEvidence(
  s: Store,
  task: string,
): Promise<Evidence[]> {
  const [visibility, records] = await Promise.all([
    investigationVisibility(s.db, s.project),
    s.db.query<Entry>(
      `select r.* from unnest($2::text[]) as k(kind) cross join lateral (
        select * from marrai.records where project_id=$1 and kind=k.kind and status='completed'
        order by observed_at desc,id limit 6
      ) r`,
      [s.project.id, ["scan", "rival_scan", "keywords"]],
    ),
  ]);
  const words = new Set(task.toLowerCase().match(/[a-z0-9]{3,}/g));
  const candidates = records.rows.map((r) => {
    const pages = Array.isArray(r.body.pages) ? r.body.pages : [];
    const detail = pages
      .slice(0, 3)
      .map(
        (p) =>
          `${String(p.url ?? "")} (HTTP ${p.status}; ${Array.isArray(p.issues) ? p.issues.slice(0, 3).join(", ") : ""})`,
      );
    const summary = [r.body.summary, ...detail]
      .filter(Boolean)
      .join(" ")
      .slice(0, 900);
    const tokens = new Set(
      `${r.title} ${summary}`.toLowerCase().match(/[a-z0-9]{3,}/g),
    );
    const focused =
      r.kind === "keywords"
        ? /keyword|ranking|search console/i.test(task)
        : r.kind === "rival_scan"
          ? /competitor|outrank|rival/i.test(task)
          : /audit|website|index|technical|pages?/i.test(task);
    const score =
      [...words].filter((word) => tokens.has(word)).length + (focused ? 3 : 0);
    return { evidence: evidenceOf(r, summary), score };
  });
  const evidence = candidates
    .sort(
      (a, b) => b.score - a.score || b.evidence.at.localeCompare(a.evidence.at),
    )
    .slice(0, 5)
    .map((candidate) => candidate.evidence);
  if (!visibility) return evidence;

  const summary = [
    `Workspace answers, ${visibility.from} through ${visibility.to} (UTC).`,
    ...visibility.platforms.map(
      (p) =>
        `${platformLabel(p.platform)}: ${p.answers} complete; first-party cited ${p.firstPartyCited}/${p.citationCoverage} with citation coverage. ` +
        (p.recommendationCoverage
          ? `Recommended ${p.recommended}/${p.recommendationCoverage} labeled; ${p.recommendedWithoutFirstPartyCitation}/${p.recommendedWithCitationCoverage} recommended answers with citation coverage had no first-party citation.`
          : "Recommendation labels unavailable."),
    ),
    ...visibility.brands.map(
      (b) =>
        `${b.name} (${b.domain}): mentioned in ${b.mentioned}, ${b.ranked} explicit ranks${b.position === null ? "" : ` averaging ${b.position}`}.`,
    ),
  ].join(" ");
  const snapshot = { ...visibility, summary };
  const source = await s.add({
    kind: "visibility_summary",
    title: "AI visibility and first-party citations",
    at: `${visibility.to}T00:00:00Z`,
    key: hash(snapshot),
    provider: "Marrai analytics",
    body: snapshot,
  });
  const examples: Evidence[] = /\b(cit\w+|source\w+|recommend\w+)\b/i.test(task)
    ? visibility.examples.map((example) => ({
        id: example.id,
        kind: "visibility",
        title: example.title,
        summary: `${platformLabel(example.platform)} recommended ${s.project.domain} without a first-party citation. ${example.citationDomains.length ? `Cited domains include ${example.citationDomains.join(", ")}.` : "No cited domains were recorded."}`,
        at: example.at,
        origin: example.origin,
      }))
    : [];
  return [evidenceOf(source, summary), ...examples, ...evidence];
}
export async function groundedRecall(
  s: Store,
  task: string,
  mem: MemoryProvider = memory,
) {
  await mem.provision(s.project);
  const units = await mem.recall(s.project, task);
  const ids = units.flatMap((m) => (m.sourceId ? [m.sourceId] : []));
  if (!ids.length) return units;
  const verified = await s.db.query<{ id: string }>(
    "select id from marrai.records where project_id=$1 and id=any($2::uuid[])",
    [s.project.id, ids],
  );
  const allowed = new Set(verified.rows.map((r) => r.id));
  return units.filter((m) => !m.sourceId || allowed.has(m.sourceId));
}
export function validateRefs(
  ids: string[],
  evidence: Evidence[],
  units: MemoryUnit[],
) {
  const allowed = new Set([
    ...evidence.map((e) => e.id),
    ...units.flatMap((m) => (m.sourceId ? [m.sourceId] : [])),
  ]);
  if (ids.some((id) => !allowed.has(id)) || (allowed.size && !ids.length))
    throw new ApiError(
      502,
      "invalid_evidence",
      "Recommendation did not cite available project evidence. Start a new run.",
    );
}
export async function strategist(
  s: Store,
  input: string,
  enabled: boolean,
  evidence: Evidence[],
  mem: MemoryProvider = memory,
  ai: ReasoningProvider = reasoning,
  signal?: AbortSignal,
): Promise<StrategyResult> {
  signal?.throwIfAborted();
  const start = Date.now();
  const task = question.parse(input);
  const memories = enabled ? await groundedRecall(s, task, mem) : [];
  return plan(
    s,
    task,
    evidence,
    memories,
    ai,
    start,
    enabled ? "Recalled and verified historical sources" : undefined,
    enabled,
    signal,
  );
}

export async function investigate(
  s: Store,
  input: string,
  mem: MemoryProvider = memory,
  ai: ReasoningProvider = reasoning,
): Promise<StrategyResult> {
  const start = Date.now();
  const task = question.parse(input);
  const evidence = await investigationEvidence(s, task);
  let memories: MemoryUnit[];
  try {
    memories = await groundedRecall(s, task, mem);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      ![
        "not_configured",
        "authentication_failed",
        "quota_or_rate_limited",
        "temporarily_unavailable",
        "unsupported_capability",
      ].includes(error.code)
    )
      throw error;
    return plan(
      s,
      task,
      evidence,
      [],
      ai,
      start,
      "Historical knowledge was unavailable",
      false,
    );
  }
  return plan(
    s,
    task,
    evidence,
    memories.slice(0, 10),
    ai,
    start,
    memories.length
      ? "Recalled and verified historical sources"
      : "No relevant historical sources found",
    true,
  );
}

async function plan(
  s: Store,
  task: string,
  evidence: Evidence[],
  memories: MemoryUnit[],
  ai: ReasoningProvider,
  start: number,
  memoryStep: string | undefined,
  memoryUsed: boolean,
  signal?: AbortSignal,
): Promise<StrategyResult> {
  signal?.throwIfAborted();
  const answer = await ai.generate({
    signal,
    domain: s.project.domain,
    task,
    evidence,
    memories,
  });
  recommendation.parse(answer.recommendation);
  validateRefs(answer.recommendation.evidenceIds, evidence, memories);
  return {
    ...answer,
    task,
    memory: memoryUsed,
    memories,
    evidence,
    latencyMs: Date.now() - start,
    steps: [
      "Loaded current observations",
      ...(memoryStep ? [memoryStep] : []),
      "Generated and validated action plan",
    ],
  };
}
