import { database, pool, transaction } from "../db.ts";
import type { Entry, Project } from "@marrai/contracts";
import { persistFacts, syncBrands } from "./repository.ts";

// Rerunnable, keyset-paginated migration of existing evidence. Never invokes a provider.
try {
  const projects = (
    await database().query<Project>("select * from marrai.projects order by id")
  ).rows;
  let migrated = 0;
  for (const project of projects) {
    await transaction((db) => syncBrands(db, project));
    for (const kind of ["prompt", "visibility", "keywords"]) {
      let after = "00000000-0000-0000-0000-000000000000";
      while (true) {
        const batch = (
          await database().query<{ id: string }>(
            "select id from marrai.records where project_id=$1 and kind=$2 and id>$3 order by id limit 100",
            [project.id, kind, after],
          )
        ).rows;
        if (!batch.length) break;
        for (const { id } of batch) {
          await transaction(async (db) => {
            // Use the latest row under lock so a concurrent worker cannot be overwritten.
            const row = (
              await db.query<Entry>(
                "select * from marrai.records where project_id=$1 and id=$2 for update",
                [project.id, id],
              )
            ).rows[0];
            if (row) await persistFacts(db, project, row);
          });
          migrated++;
        }
        after = batch.at(-1)!.id;
      }
    }
  }
  console.info(
    `Visibility backfill complete: ${migrated} records across ${projects.length} workspaces.`,
  );
} finally {
  await pool.end();
}
