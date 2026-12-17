import type { FastifyInstance, FastifyRequest } from "fastify";
import { question, type AuditSnapshot } from "@marrai/contracts";
import { suggestProfile } from "../providers/reasoning.ts";
import { z } from "zod";
import { assertPublicWriteAllowed, type Scope } from "../routes.ts";
import {
  bank,
  bankLive,
  memory,
  experienceConfirmed,
} from "../providers/memory.ts";
import { submit } from "../jobs.ts";
import { confirmProfile, remember, saveExperience } from "./learning.ts";
import { groundedRecall } from "./strategy.ts";
import { ApiError } from "../errors.ts";
const root = "/v1/projects/:org";
export const rid = (r: FastifyRequest) =>
  z.object({ id: z.uuid() }).parse(r.params).id;
export const taskOf = (v: unknown) =>
  z.strictObject({ task: question }).parse(v).task;
export const keyOf = (r: FastifyRequest) =>
  z.uuid().optional().parse(r.headers["idempotency-key"]);
export function learningRoutes(app: FastifyInstance, scope: Scope) {
  app.patch(root, async (r) => {
    const s = await scope(r);
    assertPublicWriteAllowed(s.project.org_id);
    return confirmProfile(s, r.body);
  });
  app.post(root + "/profile/suggest", async (r) => {
    const usable = (page: AuditSnapshot["pages"][number]) =>
      (page.state === undefined || page.state === "html") &&
      Boolean(page.title || page.description);
    const s = await scope(r),
      scan = (await s.list<AuditSnapshot>("scan", 10)).find(
        (r) => r.status === "completed" && r.body.pages.some(usable),
      );
    if (!scan)
      throw new ApiError(
        409,
        "audit_needed",
        "Run an audit that can read page titles or descriptions.",
      );
    return {
      ...(await suggestProfile(
        s.project.domain,
        scan.body.pages.filter(usable),
      )),
      sourceId: scan.id,
    };
  });
  app.post(root + "/strategist/runs", async (r) => {
    const s = await scope(r),
      task = taskOf(r.body);
    return submit(s, "strategy", task, { task }, keyOf(r));
  });
  app.get(root + "/strategist/runs", async (r) =>
    (await scope(r)).list("strategy", 10),
  );
  app.get(root + "/strategist/runs/:id", async (r) =>
    (await scope(r)).get("strategy", rid(r)),
  );
  app.patch(root + "/strategist/runs/:id", async (r) => {
    const s = await scope(r);
    const { title } = z
      .strictObject({ title: z.string().trim().min(1).max(180) })
      .parse(r.body);
    const {
      rows: [run],
    } = await s.db.query(
      "update marrai.records set title=$3 where project_id=$1 and id=$2 and kind='strategy' returning *",
      [s.project.id, rid(r), title],
    );
    if (!run)
      throw new ApiError(
        404,
        "not_found",
        "Investigation not found in this workspace.",
      );
    return run;
  });
  app.post(root + "/strategist/runs/:id/feedback", async (r) => {
    const s = await scope(r),
      run = await s.get("strategy", rid(r));
    if (run.status !== "completed")
      throw new ApiError(
        409,
        "not_ready",
        "Complete the strategy run before giving feedback.",
      );
    const f = z
      .strictObject({
        decision: z.enum(["approved", "rejected"]),
        reason: z.string().trim().min(1).max(600),
      })
      .parse(r.body);
    return s.atomic(async (tx) => {
      const e = await tx.add({
        kind: "feedback",
        title: `Recommendation ${f.decision}`,
        body: { ...f, runId: run.id },
        key: keyOf(r),
      });
      await remember(
        tx,
        e,
        "user_feedback",
        `Recommendation ${JSON.stringify(run.body.recommendation).slice(0, 1200)} ${f.decision}: ${f.reason}. Run ${run.id}.`,
      );
      return e;
    });
  });
  app.get(root + "/memory/bank-live", async (r) =>
    bankLive((await scope(r)).project),
  );
  app.post(root + "/memory/experiences", async (r, reply) => {
    const s = await scope(r);
    const input = z
      .strictObject({
        category: z.enum([
          "decision",
          "constraint",
          "learned_insight",
          "user_feedback",
        ]),
        title: z.string().trim().min(1).max(180),
        text: z.string().trim().min(1).max(5000),
        outcome: z
          .enum(["worked", "failed", "constraint", "decision"])
          .optional(),
      })
      .parse(r.body);
    const saved = await saveExperience(s, input, keyOf(r));
    const classified =
      saved.receipt && (await experienceConfirmed(s.project, saved.sourceId));
    return reply
      .code(saved.receipt ? 200 : 202)
      .send({ ...saved, ...(classified ? { factType: "experience" } : {}) });
  });
  app.get(root + "/memory", async (r) => {
    const s = await scope(r);
    return {
      bank: bank(s.project),
      live: await bankLive(s.project),
      events: (
        await s.db.query(
          "select id,source_id,status,payload,error,result from marrai.jobs where project_id=$1 and kind='retain' order by created_at desc limit 60",
          [s.project.id],
        )
      ).rows,
      activity: await s.list("memory_activity", 10),
    };
  });
  app.post(root + "/memory/recall", async (r) => {
    const start = Date.now();
    const s = await scope(r),
      task = taskOf(r.body);
    return s.add({
      kind: "memory_activity",
      title: task,
      provider: "hindsight",
      body: {
        units: await groundedRecall(s, task),
        durationMs: Date.now() - start,
      },
    });
  });
  app.post(root + "/memory/reflect", async (r) => {
    const start = Date.now();
    const s = await scope(r),
      task = taskOf(r.body);
    await memory.provision(s.project);
    return s.add({
      kind: "memory_activity",
      title: task,
      provider: "hindsight",
      body: {
        hypothesis: (await memory.reflect(s.project, task)).text,
        durationMs: Date.now() - start,
      },
    });
  });
  app.post(root + "/memory/:id/retry", async (r) => {
    const s = await scope(r);
    return {
      updated: (
        await s.db.query(
          "update marrai.jobs set status='queued',attempts=0,available_at=now(),error=null where project_id=$1 and id=$2 and kind='retain' and status='failed'",
          [s.project.id, rid(r)],
        )
      ).rowCount,
    };
  });
}
