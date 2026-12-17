import { seedExperiences } from "./seed-experiences.ts";
import { crmStats } from "./stats.ts";
import { database, pool } from "../db.ts";
import { loadDataset } from "./dataset.ts";
import { importStudy } from "./import.ts";
import { provisionJudge } from "./provision.ts";
import { seedMonth } from "./seed-month.ts";

try {
  if (process.argv.includes("--experiences")) await seedExperiences();
  else {
    const dataset = await loadDataset();
    const stats = crmStats(
      dataset.rows.map((r) => ({ ...r.fact, id: r.fact.sourceKey })),
      "attio",
    );
    console.log({ attempts: dataset.rows.length, ...stats });
    if (!process.argv.includes("--check")) {
      await database().query("select id from marrai.tracked_brands limit 0");
      const org = await provisionJudge();
      console.log(await importStudy(org, dataset));
      if (process.argv.includes("--month"))
        console.log(await seedMonth(org, dataset));
      console.log(
        `Sign in using apps/api/.env.crm-judge, then open /workspace/${org}`,
      );
    }
  }
} catch (e) {
  // Clerk diagnostics can contain request payloads. Only report provider error codes.
  console.error(
    e && typeof e === "object" && "errors" in e
      ? (e.errors as { code: string }[]).map((v) => v.code)
      : e instanceof Error
        ? e.message
        : "Import failed",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
