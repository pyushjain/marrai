import { demoStore } from "./demo.ts";
import { experience, memory, bank } from "../providers/memory.ts";
import { pool } from "../db.ts";
import { groundedRecall } from "../workflows/strategy.ts";

// Explicit operator command, never run by CI. Re-deliver one stable synthetic source.
try {
  const s = await demoStore();
  const row = (
    await s.db.query(
      `select j.payload from marrai.jobs j join marrai.records r on (r.project_id,r.id)=(j.project_id,j.source_id) where j.project_id=$1 and j.kind='retain' and r.dedupe='seed:metadata'`,
      [s.project.id],
    )
  ).rows[0];
  if (!row)
    throw Error("Seed the structured demo and its memory events first.");
  const e = experience.parse(row.payload);
  await memory.provision(s.project);
  const receipt = await memory.retain(s.project, e);
  const task =
    "What happened when this business tested metadata-only title rewrites?";
  const units = await groundedRecall(s, task);
  if (!units.some((u) => u.sourceId === e.sourceId))
    throw Error(
      "Ingestion confirmed but expected source not retrieved. Inspect the Memory screen and retry after indexing.",
    );
  const reflection = await memory.reflect(s.project, task);
  const r = await s.add({
    kind: "memory_activity",
    title: "Live Hindsight round trip",
    provider: "hindsight",
    body: { receipt, units, hypothesis: reflection.text },
  });
  console.log({
    bank: bank(s.project),
    source: e.sourceId,
    record: r.id,
    confirmedAt: receipt.confirmedAt,
    recalledUnitIds: units.map((u) => u.id),
  });
} catch (e) {
  console.error(e instanceof Error ? e.message : "Live verification failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
