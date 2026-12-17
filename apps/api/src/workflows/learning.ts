import { memory, type Experience } from "../providers/memory.ts";
import { ApiError } from "../errors.ts";
import { logger } from "../logger.ts";

import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { profile, type Category, type Entry } from "@marrai/contracts";
import { Store } from "../db.ts";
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

// Commit a recoverable lease before making a remote call. A worker can reclaim
// interrupted writes using the same Hindsight document ID.
export async function saveExperience(
  s: Store,
  input: {
    category: Category;
    title: string;
    text: string;
    outcome?: string;
    turnId?: string;
  },
  key?: string,
  study = false,
) {
  const { row, lease, payload } = await s.atomic(async (tx) => {
    const row = await tx.add({
      kind:
        input.category === "user_feedback"
          ? "feedback"
          : input.category === "competitor_event"
            ? "competitor"
            : "decision",
      title: input.title,
      body: input,
      key,
      origin: study ? "synthetic" : "live",
    });
    if (!isDeepStrictEqual(row.body, input))
      throw new ApiError(
        409,
        "key_conflict",
        "This key already identifies another experience.",
      );
    const payload: Experience = {
      category: input.category,
      text:
        input.text + (input.outcome ? " Outcome: " + input.outcome + "." : ""),
      origin: row.origin,
      sourceId: row.id,
      at: new Date(row.observed_at).toISOString(),
    };
    const { rows } = await tx.db.query(
      `insert into marrai.jobs as j(project_id,source_id,kind,payload,status,lease,available_at,attempts)
 values($1,$2,'retain',$3,'running',gen_random_uuid(),now()+interval '4 minutes',1)
 on conflict(project_id,source_id,kind) do update set status='running',lease=excluded.lease,available_at=excluded.available_at,error=null,attempts=1
 where j.status in ('queued','failed') or (j.status='running' and j.available_at<=now()) returning lease`,
      [s.project.id, row.id, payload],
    );
    return { row, payload, lease: rows[0]?.lease };
  });
  if (!lease) {
    const prior = (
      await s.db.query(
        "select result from marrai.jobs where project_id=$1 and source_id=$2 and kind='retain' and status='completed'",
        [s.project.id, row.id],
      )
    ).rows[0];
    return { sourceId: row.id, receipt: prior?.result ?? null };
  }
  let receipt = null;
  try {
    await memory.provision(s.project);
    receipt = await memory.retain(s.project, payload);
  } catch (err) {
    logger.warn(
      { err, projectId: s.project.id },
      "Immediate retain failed, scheduling retry",
    );
  }
  const saved = await s.db.query(
    "update marrai.jobs set result=$4,status=$5,available_at=now(),updated_at=now() where project_id=$1 and source_id=$2 and lease=$3 and kind='retain'",
    [s.project.id, row.id, lease, receipt, receipt ? "completed" : "queued"],
  );
  if (!saved.rowCount)
    throw new ApiError(
      409,
      "lease_lost",
      "Retention ownership changed. Check the ledger.",
    );
  return { sourceId: row.id, receipt };
}
