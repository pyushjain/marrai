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
