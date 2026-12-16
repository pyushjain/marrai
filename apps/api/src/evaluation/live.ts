import { demoStore } from "./demo.ts";
import type { Project } from "@marrai/contracts";
import { experience, memory, bank, probeMemory } from "../providers/memory.ts";
import { pool } from "../db.ts";
import { groundedRecall } from "../workflows/strategy.ts";

// A fixed synthetic bank lets access be verified even before the demo is seeded.
async function verifyStandalone() {
  await probeMemory();
  const project: Project = {
    id: "981f4626-30b4-432e-8fff-20a115c47f33",
    org_id: "org_hindsightverification",
    domain: "memory-verify.example",
    competitors: [],
    profile: {},
    demo: true,
  };
  const sourceId = "f77b9a97-8284-47ae-9c48-32c1dbb32630";
  const task =
    "How did the Cedar Kite trial compare metadata and comparison content?";
  await memory.provision(project);
  const receipt = await memory.retain(project, {
    sourceId,
    text: "Synthetic Cedar Kite trial: a metadata-only rewrite produced no measurable citation change. A comparison guide was the next proposed test, and its outcome is still unknown.",
    origin: "synthetic",
    category: "learned_insight",
    at: "2026-01-01T00:00:00Z",
  });
  const units = (await memory.recall(project, task)).filter(
    (unit) => unit.sourceId === sourceId,
  );
  if (!units.length)
    throw Error(
      "Retain succeeded, but Hindsight did not recall the test document.",
    );
  await memory.reflect(project, task);
  console.log({
    ...receipt,
    recalledUnitIds: units.map((unit) => unit.id),
    reflected: true,
  });
}

// Explicit operator command, never run by CI. Re-deliver one stable synthetic source.
async function verifyDemo() {
  const s = await demoStore();
  const row = (
    await s.db.query(
       `select j.payload from marrai.jobs j join marrai.records r on (r.project_id,r.id)=(j.project_id,j.source_id) where j.project_id=$1 and j.kind='retain' and r.kind='context' and r.dedupe='seed:metadata'`,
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
}

try {
  await (process.argv.includes("--standalone")
    ? verifyStandalone()
    : verifyDemo());
} catch (e) {
  console.error(e instanceof Error ? e.message : "Live verification failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
