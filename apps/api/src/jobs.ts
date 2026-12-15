import { setTimeout as sleep } from "node:timers/promises";
import { question, type Project } from "@marrai/contracts";
import { database, Store, transaction } from "./db.ts";
import { ApiError } from "./errors.ts";
import { experience, memory } from "./providers/memory.ts";
import { observations, strategist } from "./workflows/strategy.ts";
import { config } from "./config.ts";
export type Handler = (
  s: Store,
  payload: Record<string, unknown>,
) => Promise<object>;
export const handlers: Record<string, Handler> = {
  retain: async (s, p) => {
    await memory.provision(s.project);
    return memory.retain(s.project, experience.parse(p));
  },
  strategy: async (s, p) =>
    strategist(s, question.parse(p.task), true, await observations(s)),
};
type Job = {
  id: string;
  source_id: string;
  project_id: string;
  kind: string;
  lease: string;
  attempts: number;
  payload: Record<string, unknown>;
};
export async function submit(
  s: Store,
  kind: string,
  title: string,
  payload: object,
  key?: string,
) {
  return s.atomic(async (tx) => {
    // Serialize submissions per tenant so concurrent requests cannot exceed the queue budget.
    await tx.db.query("select id from marrai.projects where id=$1 for update", [
      s.project.id,
    ]);
    const count = await tx.db.query(
      "select count(*)::int as n from marrai.jobs where project_id=$1 and kind!='retain' and created_at>now()-interval '1 hour'",
      [s.project.id],
    );
    if (count.rows[0].n >= 30)
      throw new ApiError(
        429,
        "workspace_budget",
        "Workspace budget reached (30 submitted workflows per hour).",
      );
    const r = await tx.add({
      kind,
      title,
      status: "queued",
      body: payload,
      key,
      provider:
        kind === "strategy" || kind === "benchmark"
          ? config.AI_PROVIDER
          : "workflow",
    });
    await tx.enqueue(r.id, kind, payload);
    return r;
  });
}
// Lease fencing prevents a recovered worker from publishing an obsolete result.
export async function workOne(table = handlers) {
  const job = await transaction(async (c) => {
    const j = (
      await c.query<Job>(
        `with claim as (select id from marrai.jobs where status in ('queued','running') and available_at<=now() order by available_at,created_at for update skip locked limit 1) update marrai.jobs j set status='running',lease=gen_random_uuid(),available_at=now()+interval '6 minutes',updated_at=now(),attempts=attempts+1 from claim where j.id=claim.id returning j.*`,
      )
    ).rows[0];
    if (j && j.kind !== "retain")
      await c.query(
        "update marrai.records set status='running' where project_id=$1 and id=$2",
        [j.project_id, j.source_id],
      );
    return j;
  });
  if (!job) return false;
  let result: object = {},
    error: string | null = null,
    retry = false;
  try {
    if (job.attempts > 3)
      throw new ApiError(
        503,
        "interrupted",
        "Job exceeded its recovery budget.",
      );
    const p = (
      await database().query<Project>(
        "select * from marrai.projects where id=$1",
        [job.project_id],
      )
    ).rows[0];
    result = await table[job.kind](new Store(p), job.payload);
  } catch (e) {
    error =
      e instanceof ApiError
        ? e.message
        : "Workflow failed. Check configuration and retry.";
    retry =
      job.attempts < 3 &&
      e instanceof ApiError &&
      ["temporarily_unavailable", "quota_or_rate_limited"].includes(e.code);
  }
  await transaction(async (c) => {
    const status = error ? (retry ? "queued" : "failed") : "completed";
    const updated = await c.query(
      `update marrai.jobs set status=$4,result=$5,error=$6,updated_at=now(),available_at=now()+($7 * interval '15 seconds') where project_id=$1 and id=$2 and lease=$3`,
      [
        job.project_id,
        job.id,
        job.lease,
        status,
        error ? null : result,
        error,
        job.attempts,
      ],
    );
    if (updated.rowCount && job.kind !== "retain")
      await c.query(
        "update marrai.records set status=$3,body=$4,provider=coalesce($5,provider),observed_at=now() where project_id=$1 and id=$2",
        [
          job.project_id,
          job.source_id,
          status,
          error ? { ...job.payload, error } : result,
          !error && "provider" in result ? result.provider : null,
        ],
      );
  });
  return true;
}
export async function worker(signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      if (config.DATABASE_URL && (await workOne())) continue;
    } catch {
      console.error(
        "Worker unavailable; check database connectivity and migration.",
      );
    }
    await sleep(1500, undefined, { signal }).catch(() => {});
  }
}
