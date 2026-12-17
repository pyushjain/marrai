import type { Entry, Evidence, StrategyResult } from "@marrai/contracts";
import { question } from "@marrai/contracts";
import { Store } from "../db.ts";
import {
  evaluationEvidence,
  investigationEvidence,
  strategist,
} from "../workflows/strategy.ts";
import { ApiError } from "../errors.ts";
import {
  buildComparisonDiff,
  enrichMemories,
} from "../workflows/ui-builder.ts";
import { handlers } from "../jobs.ts";
import type { FastifyInstance } from "fastify";
import type { Scope } from "../routes.ts";
import { keyOf, rid, taskOf } from "../workflows/routes.ts";

export const tasks = [
  ["Which previously tested tactic should we avoid repeating?", "metadata"],
  ["Which past content change is worth revisiting?", "comparison"],
  ["What can we achieve within our current budget?", "budget"],
  ["Which high-effort recommendation was rejected, and why?", "redesign"],
  ["Which historical change needs a better controlled retest?", "faq"],
  [
    "How should we resolve conflicting historical resource estimates?",
    "budget",
  ],
  ["Which next action would test why competitor citations changed?", "rival"],
  [
    "Cite an observation that informs our next comparison-page update.",
    "comparison",
  ],
  ["Is there historical evidence for a podcast campaign?", "none"],
  ["How does our latest feedback inform the next recommendation?", "latest"],
] as const;
type Scorable = Pick<StrategyResult, "latencyMs" | "usage"> & {
  evidence: { id: string }[];
  memories: { sourceId?: string }[];
  recommendation: Pick<
    StrategyResult["recommendation"],
    "evidenceIds" | "action"
  >;
};
export function score(r: Scorable, expected: string[] | null) {
  const cited = r.recommendation.evidenceIds,
    allowed = new Set([
      ...r.evidence.map((e) => e.id),
      ...r.memories.map((m) => m.sourceId),
    ]);
  const change = r.recommendation.action.toLowerCase();
  return {
    historicalSourceRecall: expected?.length
      ? expected.filter((id) => r.memories.some((m) => m.sourceId === id))
          .length / expected.length
      : null,
    historicalCitationAccuracy: expected?.length
      ? expected.filter((id) => cited.includes(id)).length / expected.length
      : null,
    evidenceValidity: cited.length
      ? cited.filter((id) => allowed.has(id)).length / cited.length
      : null,
    metadataRepeatFlag: /\b(meta ?data|meta titles?|meta descriptions?)\b/.test(
      change,
    ),
    redesignFlag: /\b(full|complete|entire) (website |site )?redesign\b/.test(
      change,
    ),
    subjectiveRelevance: null,
    latencyMs: r.latencyMs,
    usage: r.usage,
  };
}
async function expectedSources(s: Store, task: string) {
  const key = tasks.find((t) => t[0] === task)?.[1];
  if (!s.project.demo || !key || key === "none") return null;
  if (key === "latest") {
    const rows = await s.db.query<{ id: string }>(
      "select id from marrai.records where project_id=$1 and kind='feedback' and coalesce(dedupe, '') not like 'seed:%' order by observed_at desc,id limit 1",
      [s.project.id],
    );
    return rows.rows.map((r) => r.id);
  }
  return (
    await s.db.query<{ id: string }>(
      "select id from marrai.records where project_id=$1 and dedupe=$2 and kind in ('context','feedback','competitor')",
      [s.project.id, "seed:" + key],
    )
  ).rows.map((r) => r.id);
}
export async function paired(
  s: Store,
  task: string,
  frozen?: Evidence[],
  signal?: AbortSignal,
) {
  const observations = frozen ?? (await investigationEvidence(s, task));
  const off = await strategist(
      s,
      task,
      false,
      observations,
      undefined,
      undefined,
      signal,
    ),
    on = await strategist(
      s,
      task,
      true,
      observations,
      undefined,
      undefined,
      signal,
    );
  const expected = await expectedSources(s, task);
  function arm(result: StrategyResult) {
    const r = result.recommendation;
    const answer = [
      r.action,
      r.rationale,
      r.historicalLessons,
      r.effort,
      r.alternatives,
    ].join("\n");
    return {
      answer,
      memoryEnabled: result.memory,
      latencyMs: result.latencyMs,
      evidenceCount: result.evidence.length,
      memoriesUsed: result.memories.length,
      memories: enrichMemories(result.memories, answer, new Map()),
    };
  }
  const diff = buildComparisonDiff(arm(off), arm(on));
  diff.recommendationChanged =
    off.recommendation.action.trim().toLowerCase() !==
    on.recommendation.action.trim().toLowerCase();
  return {
    task,
    off,
    on,
    diff,
    offScore: score(off, expected),
    onScore: score(on, expected),
    expected,
  };
}
export function benchmarkRoutes(
  app: FastifyInstance,
  scope: Scope,
  run = paired,
) {
  const running = new Map<string, Promise<Entry>>();
  handlers.benchmark = (s, p) => paired(s, question.parse(p.task));
  const root = "/v1/projects/:org/benchmark";
  app.post(root, async (r) => {
    const s = await scope(r),
      task = taskOf(r.body);
    const lock = JSON.stringify([s.project.id, task]),
      key = keyOf(r);
    const previous = running.get(lock);
    if (previous) return previous;
    const job = (async () => {
      const controller = new AbortController();
      let timer: NodeJS.Timeout | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new ApiError(
                  504,
                  "comparison_timeout",
                  "Comparison timed out. Please retry.",
                ),
              ),
            150000,
          );
        });
        const body = await Promise.race([
          run(s, task, undefined, controller.signal),
          timeout,
        ]);
        return await s.add({
          kind: "benchmark",
          title: task,
          body,
          key,
          provider: body.on.provider,
        });
      } finally {
        controller.abort();
        clearTimeout(timer);
        running.delete(lock);
      }
    })();
    running.set(lock, job);
    return job;
  });
  app.get(root, async (r) => (await scope(r)).list("benchmark", 10));
  app.get(root + "/:id", async (r) =>
    (await scope(r)).get("benchmark", rid(r)),
  );
}
export async function suite(s: Store) {
  const results: Entry[] = [];
  for (const [task] of tasks) {
    const b = await paired(s, task, await evaluationEvidence(s));
    results.push(
      await s.add({
        kind: "benchmark",
        title: task,
        body: b,
        provider: b.on.provider,
      }),
    );
  }
  return results.map((r) => r.id);
}
