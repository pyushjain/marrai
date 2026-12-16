import { createHash } from "node:crypto";
import { z } from "zod";
import {
  outcome,
  profile,
  proposal,
  type Category,
  type Entry,
  type Experiment,
  type StrategyResult,
} from "@marrai/contracts";
import { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { syncBrands } from "../visibility/repository.ts";
export const hash = (v: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(v) ?? "undefined")
    .digest("hex");
export async function remember(
  s: Store,
  r: Entry,
  category: Category,
  text: string,
) {
  await s.enqueue(r.id, "retain", {
    sourceId: r.id,
    category,
    text: text.slice(0, 5900),
    at: new Date(r.observed_at).toISOString(),
    origin: r.origin,
  });
}
export async function confirmProfile(s: Store, input: unknown) {
  const p = profile.parse(input);
  return s.atomic(async (tx) => {
    const old = (
      await tx.db.query(
        "select profile from marrai.projects where id=$1 for update",
        [s.project.id],
      )
    ).rows[0].profile;
    if (hash(profile.safeParse(old).data) === hash(p)) return p;
    await tx.db.query("update marrai.projects set profile=$2 where id=$1", [
      s.project.id,
      p,
    ]);
    await syncBrands(tx.db, { ...s.project, profile: p });
    const r = await tx.add({
      kind: "context",
      title: "Business profile confirmed",
      body: p,
    });
    await remember(
      tx,
      r,
      p.constraints ? "constraint" : "business_context",
      `Confirmed profile, replacing earlier context: ${JSON.stringify(p)}`,
    );
    return p;
  });
}
export async function propose(s: Store, input: unknown) {
  const { runId } = z.strictObject({ runId: z.uuid() }).parse(input);
  return s.atomic(async (tx) => {
    const run = await tx.get<StrategyResult>("strategy", runId);
    if (run.status !== "completed")
      throw new ApiError(409, "not_ready", "Finish the strategist run first.");
    const p = proposal.parse(run.body.recommendation.experiment);
    return tx.add({
      kind: "experiment",
      title: p.title,
      status: "proposed",
      key: runId,
      body: { ...p, runId, evidenceIds: run.body.recommendation.evidenceIds },
    });
  });
}
const next: Record<string, string> = {
  proposed: "approved",
  approved: "running",
  running: "evaluating",
};
export async function advance(s: Store, id: string, status: string) {
  return s.atomic(async (tx) => {
    const r = await tx.get<Experiment>("experiment", id, true);
    if (r.status === status) return r;
    if (
      ["completed", "cancelled"].includes(r.status) ||
      (next[r.status] !== status && status !== "cancelled")
    )
      throw new ApiError(
        409,
        "invalid_transition",
        "Experiment cannot move to that state.",
      );
    const result = await tx.update(id, status, {
      ...r.body,
      ...(status === "running" ? { startedAt: new Date().toISOString() } : {}),
    });
    const event = await tx.add({
      kind: "decision",
      title: `${status}: ${r.title}`,
      body: { experimentId: id, status },
      origin: r.origin,
      key: `${id}:${status}`,
    });
    if (status === "approved" || status === "cancelled")
      await remember(
        tx,
        event,
        "decision",
        `Experiment ${id} ${status}: ${r.title}. Hypothesis: ${r.body.hypothesis}. Criteria: ${r.body.criteria}.`,
      );
    return result;
  });
}
export async function complete(s: Store, id: string, input: unknown) {
  const o = outcome.parse(input);
  return s.atomic(async (tx) => {
    const r = await tx.get<Experiment>("experiment", id, true);
    if (
      r.status === "completed" &&
      hash(outcome.parse(r.body.outcome)) === hash(o)
    )
      return r;
    if (r.status !== "evaluating")
      throw new ApiError(
        409,
        "invalid_transition",
        "Move this experiment to evaluating before recording an outcome.",
      );
    if (o.simulated && !s.project.demo)
      throw new ApiError(
        400,
        "demo_only",
        "Use a dedicated demonstration project for simulated outcomes.",
      );
    const result = await tx.update(id, "completed", {
      ...r.body,
      outcome: o,
      completedAt: new Date().toISOString(),
    });
    await tx.add({
      kind: "evaluation",
      title: `${o.classification}: ${r.title}`,
      body: { experimentId: id, ...o },
      origin: r.origin,
      key: id,
    });
    await remember(
      tx,
      { ...result, observed_at: new Date().toISOString() },
      "experiment_outcome",
      `Experiment ${id}: ${r.title}. Change: ${r.body.change}. Baseline: ${r.body.baseline}. Criteria: ${r.body.criteria}. Evaluation window: ${r.body.days} days. Outcome: ${o.classification}. Results: ${o.observed}. Confounders: ${o.confounders}. ${o.simulated ? "Simulated demonstration." : "Human-reported observations."} Before/after results do not establish causality.`,
    );
    return result;
  });
}
