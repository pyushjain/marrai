import {
  question,
  recommendation,
  type Evidence,
  type StrategyResult,
  type MemoryUnit,
} from "@marrai/contracts";
import { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { memory, type MemoryProvider } from "../providers/memory.ts";
import { reasoning, type ReasoningProvider } from "../providers/reasoning.ts";

// This allowlist deliberately excludes all historical experiences, even profile constraints.
export async function observations(s: Store): Promise<Evidence[]> {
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
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      summary: String(r.body.summary ?? "").slice(0, 900),
      at: new Date(r.observed_at).toISOString(),
      origin: r.origin,
    }));
}
export async function groundedRecall(
  s: Store,
  task: string,
  mem: MemoryProvider = memory,
) {
  await mem.provision(s.project);
  const units = await mem.recall(s.project, task);
  const ids = units.map((m) => m.sourceId);
  const verified = await s.db.query<{ id: string }>(
    "select id from marrai.records where project_id=$1 and id=any($2::uuid[])",
    [s.project.id, ids],
  );
  const allowed = new Set(verified.rows.map((r) => r.id));
  return units.filter((m) => allowed.has(m.sourceId));
}
export function validateRefs(
  ids: string[],
  evidence: Evidence[],
  units: MemoryUnit[],
) {
  const allowed = new Set([
    ...evidence.map((e) => e.id),
    ...units.map((m) => m.sourceId),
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
  task: string,
  enabled: boolean,
  evidence: Evidence[],
  mem: MemoryProvider = memory,
  ai: ReasoningProvider = reasoning,
): Promise<StrategyResult> {
  const start = Date.now();
  question.parse(task);
  const memories = enabled ? await groundedRecall(s, task, mem) : [];
  const answer = await ai.generate({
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
    memory: enabled,
    memories,
    evidence,
    latencyMs: Date.now() - start,
    steps: [
      "Loaded current observations",
      ...(enabled ? ["Recalled and verified historical sources"] : []),
      "Generated and validated action plan",
    ],
  };
}
