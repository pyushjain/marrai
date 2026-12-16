import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  investigationLayout,
  proposal,
  question,
  type Entry,
  type InvestigationApproval,
  type InvestigationResult,
} from "@marrai/contracts";
import { ApiError } from "../errors.ts";
import { submit } from "../jobs.ts";
import type { Scope } from "../routes.ts";
import type { Store } from "../db.ts";
import { keyOf, rid } from "./routes.ts";
import { hash, remember } from "./learning.ts";
import { updateApprovalCard } from "./investigation.ts";

const root = "/v1/projects/:org";
const approvalIdOf = (r: { params: unknown }) =>
  z.object({ approvalId: z.uuid() }).parse(r.params).approvalId;
const decision = z.strictObject({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(600).optional(),
});
async function queueCompetitorAudit(
  tx: Store,
  inv: Entry<InvestigationResult>,
  approval: InvestigationApproval,
  domain: string,
  project: { competitors: string[] },
) {
  if (!project.competitors.includes(domain))
    throw new ApiError(400, "untracked_domain", "Select a tracked competitor.");
  await tx.db.query("select id from marrai.projects where id=$1 for update", [
    inv.project_id,
  ]);
  const count = await tx.db.query(
    "select count(*)::int as n from marrai.jobs where project_id=$1 and kind!='retain' and created_at>now()-interval '1 hour'",
    [inv.project_id],
  );
  if (count.rows[0].n >= 30)
    throw new ApiError(
      429,
      "workspace_budget",
      "Workspace budget reached (30 submitted workflows per hour).",
    );
  const record = await tx.db.query<Entry>(
    `insert into marrai.records(project_id,kind,title,body,status,origin,provider,dedupe)
     values($1,'rival_scan',$2,$3,'queued',$4,'workflow',$5)
     on conflict(project_id,kind,dedupe) do update set dedupe=excluded.dedupe returning *`,
    [
      inv.project_id,
      `Competitor audit: ${domain}`,
      { domain },
      inv.origin,
      `approval:${approval.id}`,
    ],
  );
  const row = record.rows[0];
  await tx.db.query(
    "insert into marrai.jobs(project_id,source_id,kind,payload) values($1,$2,'rival_scan',$3) on conflict(project_id,source_id,kind) do nothing",
    [inv.project_id, row.id, { domain }],
  );
  return row.id;
}
export function investigationRoutes(app: FastifyInstance, scope: Scope) {
  app.post(root + "/investigations", async (r) => {
    const s = await scope(r);
    const body = z
      .strictObject({
        task: question,
        parentId: z.uuid().optional(),
      })
      .parse(r.body);
    const payload = body.parentId
      ? { task: body.task, parentId: body.parentId }
      : { task: body.task };
    return submit(s, "investigation", body.task, payload, keyOf(r));
  });
  app.get(root + "/investigations", async (r) =>
    (await scope(r)).list("investigation", 50),
  );
  app.get(root + "/investigations/:id", async (r) =>
    (await scope(r)).get("investigation", rid(r)),
  );
  app.patch(root + "/investigations/:id", async (r) => {
    const s = await scope(r);
    const id = rid(r);
    const patch = z
      .strictObject({
        title: z.string().trim().min(1).max(160).optional(),
        saved: z.boolean().optional(),
        layout: investigationLayout.optional(),
      })
      .parse(r.body);
    if (Object.keys(patch).length === 0)
      throw new ApiError(400, "invalid_input", "Nothing to update.");
    return s.atomic(async (tx) => {
      const row = await tx.get<InvestigationResult>("investigation", id, true);
      const next = {
        ...row.body,
        ...(patch.title ? { title: patch.title } : {}),
        ...(patch.saved !== undefined ? { saved: patch.saved } : {}),
        ...(patch.layout ? { layout: patch.layout } : {}),
      };
      const updated = await tx.db.query<Entry>(
        "update marrai.records set title=$3,body=$4 where project_id=$1 and id=$2 returning *",
        [row.project_id, id, patch.title ?? row.title, next],
      );
      return updated.rows[0];
    });
  });
  app.post(root + "/investigations/:id/approvals/:approvalId", async (r) => {
    const s = await scope(r);
    const id = rid(r);
    const approvalId = approvalIdOf(r);
    const input = decision.parse(r.body ?? {});
    return s.atomic(async (tx) => {
      const row = await tx.get<InvestigationResult>("investigation", id, true);
      if (row.status !== "completed")
        throw new ApiError(
          409,
          "not_ready",
          "Finish the investigation before reviewing approvals.",
        );
      const approval = row.body.approvals.find((a) => a.id === approvalId);
      if (!approval)
        throw new ApiError(404, "not_found", "Approval request not found.");
      if (approval.status !== "pending") {
        if (approval.status === input.decision) return row;
        throw new ApiError(
          409,
          "already_decided",
          "This approval request has already been decided.",
        );
      }
      let resultId: string | undefined;
      let memory = "";
      if (input.decision === "approved") {
        if (approval.action === "propose_experiment") {
          const p = proposal.parse(
            (approval.payload as { experiment?: unknown }).experiment,
          );
          const experiment = await tx.add({
            kind: "experiment",
            title: p.title,
            status: "approved",
            origin: row.origin,
            key: `${row.id}:${approval.id}`,
            body: {
              ...p,
              evidenceIds: row.body.evidence.map((e) => e.id).slice(0, 24),
            },
          });
          resultId = experiment.id;
          memory = `Approved experiment from investigation: ${p.title}. Hypothesis: ${p.hypothesis}. Change: ${p.change}. Criteria: ${p.criteria}. Window: ${p.days} days.`;
        } else if (approval.action === "audit_competitor") {
          const domain = z.string().parse(
            (approval.payload as { domain?: unknown }).domain,
          );
          const project = (
            await tx.db.query<{ competitors: string[] }>(
              "select competitors from marrai.projects where id=$1",
              [row.project_id],
            )
          ).rows[0];
          resultId = await queueCompetitorAudit(
            tx,
            row,
            approval,
            domain,
            project,
          );
          memory = `Approved competitor site audit for ${domain} from investigation "${row.title}".`;
        } else if (approval.action === "record_user_feedback") {
          const payload = approval.payload as {
            feedback?: unknown;
            decision?: unknown;
          };
          const feedback = z.string().parse(payload.feedback);
          const fb = await tx.add({
            kind: "feedback",
            title: payload.decision
              ? `Investigation feedback ${String(payload.decision)}`
              : "Investigation feedback",
            origin: row.origin,
            key: `${row.id}:${approval.id}`,
            body: {
              investigationId: row.id,
              feedback,
              decision: payload.decision,
            },
          });
          resultId = fb.id;
          await remember(
            tx,
            fb,
            "user_feedback",
            `Investigation ${row.id} (${row.title}): ${feedback}${payload.decision ? ` Decision: ${String(payload.decision)}.` : ""}`,
          );
          memory = "";
        } else {
          throw new ApiError(400, "unsupported_action", "Unsupported approval action.");
        }
      } else {
        memory = `Rejected from investigation "${row.title}": ${approval.title}.`;
      }
      const nextBody = await updateApprovalCard(
        row.body,
        approvalId,
        input.decision,
        resultId,
      );
      const updated = await tx.update(
        row.id,
        row.status,
        nextBody as unknown as object,
      );
      const decisionRecord = await tx.add({
        kind: "decision",
        title: `${input.decision}: ${approval.title}`,
        origin: row.origin,
        key: `${row.id}:${approval.id}:${input.decision}`,
        body: {
          investigationId: row.id,
          approvalId: approval.id,
          action: approval.action,
          decision: input.decision,
          resultId,
          reason: input.reason,
        },
      });
      if (memory)
        await remember(tx, decisionRecord, "decision", `${memory}${input.reason ? ` Reason: ${input.reason}.` : ""}`);
      return updated;
    });
  });
  app.post(root + "/investigations/:id/feedback", async (r) => {
    const s = await scope(r);
    const row = await s.get<InvestigationResult>("investigation", rid(r));
    if (row.status !== "completed")
      throw new ApiError(
        409,
        "not_ready",
        "Finish the investigation before giving feedback.",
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
        title: `Investigation feedback ${f.decision}`,
        origin: row.origin,
        key: keyOf(r) ?? hash({ id: row.id, ...f }),
        body: { investigationId: row.id, ...f },
      });
      await remember(
        tx,
        e,
        "user_feedback",
        `Investigation ${row.id} (${row.title}): ${f.decision}. ${f.reason}`.slice(0, 1500),
      );
      return e;
    });
  });
}
