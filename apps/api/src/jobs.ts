import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { conversationMessage } from "./providers/reasoning.ts";
import { question, type Project, type Entry } from "@marrai/contracts";
import { persistFacts } from "./visibility/repository.ts";
import { database, Store, transaction } from "./db.ts";
import { ApiError } from "./errors.ts";
import { experience, memory } from "./providers/memory.ts";
import { investigate } from "./workflows/strategy.ts";
import { investigateTask } from "./workflows/investigation.ts";
import { config } from "./config.ts";
import { logger, logContext } from "./logger.ts";
export type Handler = (
  s: Store,
  payload: Record<string, unknown>,
  context: {
    checkpoint: (patch: Record<string, unknown>) => Promise<void>;
    reserveCapture: () => Promise<void>;
  },
) => Promise<object>;
export const handlers: Record<string, Handler> = {
  retain: async (s, p) => {
    await memory.provision(s.project);
    return memory.retain(s.project, experience.parse(p));
  },
  strategy: async (s, p) => investigate(s, question.parse(p.task)),
  investigation: async (s, p) =>
    investigateTask(
      s,
      question.parse(p.task),
      undefined,
      undefined,
      typeof p.parentId === "string" ? p.parentId : undefined,
      z.array(conversationMessage).optional().parse(p.transcript),
      p.memoryEnabled !== false,
    ),
};
type Job = {
  id: string;
  source_id: string;
  project_id: string;
  kind: string;
  lease: string;
  attempts: number;
  created_at: string | Date;
  payload: Record<string, unknown>;
};
export async function submit(
  s: Store,
  kind: string,
  title: string,
  payload: object,
  key?: string,
) {
  return s.atomic((tx) => submitInTransaction(tx, kind, title, payload, key));
}
export async function submitInTransaction(
  tx: Store,
  kind: string,
  title: string,
  payload: object,
  key?: string,
) {
  // Serialize submissions per tenant so concurrent requests cannot exceed the queue budget.
  await tx.db.query("select id from marrai.projects where id=$1 for update", [
    tx.project.id,
  ]);
  const count = await tx.db.query(
    "select count(*)::int as n from marrai.jobs where project_id=$1 and kind!='retain' and created_at>now()-interval '1 hour'",
    [tx.project.id],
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
      kind === "strategy" || kind === "benchmark" || kind === "investigation"
        ? "groq"
        : "workflow",
  });
  await tx.enqueue(r.id, kind, payload);
  return r;
}
// Lease fencing prevents a recovered worker from publishing an obsolete result.
export async function workOne(table = handlers, jobId: string | null = null) {
  const job = await transaction(async (c) => {
    const j = (
      await c.query<Job>(
        `with claim as (select id from marrai.jobs where status in ('queued','running') and available_at<=now() and ($1::uuid is null or id=$1) order by available_at,created_at for update skip locked limit 1) update marrai.jobs j set status='running',lease=gen_random_uuid(),available_at=now()+interval '6 minutes',updated_at=now(),attempts=attempts+1 from claim where j.id=claim.id returning j.*`,
        [jobId],
      )
    ).rows[0];
    if (j && j.kind !== "retain")
      await c.query(
        "update marrai.records set status='running' where project_id=$1 and id=$2",
        [j.project_id, j.source_id],
      );
    if (j?.kind === "visibility")
      await c.query(
        "update marrai.visibility_responses set status='running' where project_id=$1 and id=$2",
        [j.project_id, j.source_id],
      );
    return j;
  });
  if (!job) return false;
  const started = performance.now();
  const log = logger.child({
    jobId: job.id,
    jobKind: job.kind,
    projectId: job.project_id,
    sourceId: job.source_id,
    attempt: job.attempts,
  });
  log.debug({ event: "job.started" }, "Job started");
  let result: object = {},
    error: string | null = null,
    retry = false,
    pending = false;
  let failure: unknown;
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
    const checkpoint = async (patch: Record<string, unknown>) => {
      const update = await database().query(
        "update marrai.jobs set payload=payload || $4::jsonb where project_id=$1 and id=$2 and lease=$3",
        [job.project_id, job.id, job.lease, patch],
      );
      if (!update.rowCount)
        throw new ApiError(409, "interrupted", "The worker lost its lease.");
      Object.assign(job.payload, patch);
    };
    const reserveCapture = async () => {
      const reservedAt = await transaction(async (c) => {
        await c.query("select pg_advisory_xact_lock($1)", [610482965]);
        const now = new Date();
        const monthStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
        ).toISOString();
        const usage = await c.query<{ n: number }>(
          "select count(*)::int as n from marrai.jobs where kind='visibility' and payload->>'brightDataReservedAt'>=$1",
          [monthStart],
        );
        if (usage.rows[0].n >= config.BRIGHTDATA_MONTHLY_CAPTURE_LIMIT)
          throw new ApiError(
            429,
            "capture_budget",
            "The shared Bright Data capture budget has been reached for this month.",
          );
        const reserved = await c.query(
          "update marrai.jobs set payload=payload || $4::jsonb where project_id=$1 and id=$2 and lease=$3 and not (payload ? 'brightDataReservedAt')",
          [
            job.project_id,
            job.id,
            job.lease,
            { brightDataReservedAt: now.toISOString() },
          ],
        );
        if (!reserved.rowCount)
          throw new ApiError(
            409,
            "interrupted",
            "The capture reservation is no longer available.",
          );
        return now.toISOString();
      });
      job.payload.brightDataReservedAt = reservedAt;
    };
    result = await logContext.run(log, () =>
      table[job.kind](new Store(p), job.payload, {
        checkpoint,
        reserveCapture,
      }),
    );
  } catch (e) {
    if (
      e instanceof ApiError &&
      e.code === "capture_pending" &&
      job.kind === "visibility" &&
      typeof job.payload.snapshotId === "string"
    ) {
      const reservedAt =
        typeof job.payload.brightDataReservedAt === "string"
          ? Date.parse(job.payload.brightDataReservedAt)
          : new Date(job.created_at).getTime();
      pending =
        Number.isFinite(reservedAt) && Date.now() < reservedAt + 30 * 60_000;
      if (!pending)
        e = new ApiError(
          504,
          "capture_timeout",
          "Bright Data did not finish this capture within 30 minutes.",
        );
    }
    failure = e;
    error = pending
      ? null
      : e instanceof ApiError
        ? e.message
        : "Workflow failed. Check configuration and retry.";
    retry =
      job.attempts < 3 &&
      e instanceof ApiError &&
      ["temporarily_unavailable", "quota_or_rate_limited"].includes(e.code);
  }
  const status =
    pending || retry ? "queued" : error === null ? "completed" : "failed";
  const retrySeconds = pending ? 30 : job.attempts * 15;
  const durationMs = () => Math.round(performance.now() - started);
  const saved = await transaction(async (c) => {
    const updated = await c.query(
      `update marrai.jobs set status=$4,result=$5,error=$6,updated_at=now(),available_at=now()+($7 * interval '1 second'),attempts=attempts-$8 where project_id=$1 and id=$2 and lease=$3`,
      [
        job.project_id,
        job.id,
        job.lease,
        status,
        status === "completed" ? result : null,
        error,
        retrySeconds,
        pending ? 1 : 0,
      ],
    );
    if (updated.rowCount && job.kind !== "retain") {
      const source = await c.query<Entry>(
        "update marrai.records set status=$3,body=$4,provider=coalesce($5,provider),observed_at=now() where project_id=$1 and id=$2 returning *",
        [
          job.project_id,
          job.source_id,
          status,
          status === "completed"
            ? result
            : { ...job.payload, ...(error ? { error } : {}) },
          status === "completed" && "provider" in result
            ? result.provider
            : null,
        ],
      );
      if (job.kind === "visibility" && source.rows[0]) {
        const project = (
          await c.query<Project>("select * from marrai.projects where id=$1", [
            job.project_id,
          ])
        ).rows[0];
        await persistFacts(c, project, source.rows[0]);
        // Answer evidence lives in visibility_responses, not a second jobs.result blob.
        await c.query(
          "update marrai.jobs set result=$3 where project_id=$1 and id=$2",
          [
            job.project_id,
            job.id,
            status === "completed" ? { responseId: job.source_id } : null,
          ],
        );
      }
      if (
        status === "completed" &&
        job.kind === "visibility" &&
        source.rows[0]?.origin === "live" &&
        "capture" in result &&
        "summary" in result &&
        typeof result.summary === "string"
      ) {
        await c.query(
          "insert into marrai.jobs(project_id,source_id,kind,payload) values($1,$2,'retain',$3) on conflict(project_id,source_id,kind) do nothing",
          [
            job.project_id,
            job.source_id,
            {
              sourceId: job.source_id,
              category: "visibility_observation",
              text: `Observed AI answer. ${result.summary}`.slice(0, 5900),
              at: new Date(source.rows[0].observed_at).toISOString(),
              origin: "live",
            },
          ],
        );
      }
    }
    return Boolean(updated.rowCount);
  }).catch((err) => {
    log.error(
      { event: "job.persist_failed", durationMs: durationMs(), err },
      "Could not save job outcome",
    );
    throw err;
  });
  const fields = { event: "job.finished", status, durationMs: durationMs() };
  if (!saved)
    log.warn(
      { event: "job.lease_lost", durationMs: fields.durationMs },
      "Job lease expired before outcome was saved",
    );
  else if (pending)
    log.debug(
      { ...fields, event: "job.waiting", retryInMs: retrySeconds * 1000 },
      "Capture will be polled again",
    );
  else if (retry)
    log.warn(
      { ...fields, retryInMs: retrySeconds * 1000, err: failure },
      "Job will retry",
    );
  else if (status === "failed")
    log.error({ ...fields, err: failure }, "Job failed");
  else log.info(fields, "Job completed");
  return true;
}
export async function worker(signal: AbortSignal) {
  let nextFailureLog = 0;
  while (!signal.aborted) {
    try {
      const worked = config.DATABASE_URL && (await workOne());
      if (nextFailureLog) {
        logger.info(
          { event: "worker.recovered" },
          "Job queue is reachable again",
        );
        nextFailureLog = 0;
      }
      if (worked) continue;
    } catch (err) {
      const now = Date.now();
      if (now >= nextFailureLog) {
        logger.error(
          { event: "worker.queue_failed", component: "postgres", err },
          "Could not process job queue",
        );
        nextFailureLog = now + 30_000;
      }
    }
    await sleep(1500, undefined, { signal }).catch(() => {});
  }
}
