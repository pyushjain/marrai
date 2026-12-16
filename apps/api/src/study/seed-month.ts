import { randomUUID } from "node:crypto";
import { Store, transaction } from "../db.ts";
import { seedSearchRankings } from './rankings.ts';
import { extractRankings, sourceType } from "../visibility/normalize.ts";
import { syncBrands } from "../visibility/repository.ts";
import { loadDataset, projectSetup, studyKey } from "./dataset.ts";
import { generateMonth, monthKey } from "./month.ts";
import { writeFacts } from "./import.ts";
import type { Project } from "@marrai/contracts";

export async function seedMonth(
  org: string,
  dataset: Awaited<ReturnType<typeof loadDataset>>,
) {
  return transaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      monthKey + org,
    ]);
    const project = (
      await db.query<Project>(
        `select p.* from marrai.projects p join marrai.records r on r.project_id=p.id where p.org_id=$1 and p.domain=$2 and not p.demo and r.kind='visibility_import' and r.dedupe=$3`,
        [org, projectSetup.domain, studyKey],
      )
    ).rows[0];
    if (!project)
      throw Error("The Attio CRM import must exist before seeding the month.");
    const pid = project.id;
    const searchRankings=await seedSearchRankings(new Store(project,db));
    const brands = await syncBrands(db, project);
    const prompts = new Map(
      (
        await db.query<{ id: string; dedupe: string }>(
          `select id,dedupe from marrai.records where project_id=$1 and kind='prompt' and origin='imported'`,
          [pid],
        )
      ).rows.map((r) => [r.dedupe, r.id]),
    );
    const samples = generateMonth(dataset, brands);
    const keys = samples.map((r) => r.key);
    const stored = (
      await db.query(
        `select r.id from marrai.records r join marrai.visibility_responses v on v.project_id=r.project_id and v.id=r.id where r.project_id=$1 and r.kind='visibility' and r.origin='synthetic' and r.dedupe=any($2)`,
        [pid, keys],
      )
    ).rowCount;
    if (stored === keys.length) return { added: 0, existing: stored, searchRankings };
    if (stored)
      throw Error(
        "Partial simulation exists; expected one complete monthly panel.",
      );
    const entries = samples.map(({ key, promptKey, body }) => {
      const promptId = prompts.get(`${studyKey}:${promptKey}`);
      if (!promptId) throw Error(`Missing tracked prompt ${promptKey}`);
      return { id: randomUUID(), key, body: { ...body, promptId } };
    });
    for (let i = 0; i < entries.length; i += 100) {
      await db.query(
        `insert into marrai.records(id,project_id,kind,title,provider,origin,status,dedupe,observed_at,body)
        select x.id,$1,'visibility',body->>'prompt',body->>'provider','synthetic','completed',x.key,(body->>'at')::timestamptz,body from jsonb_to_recordset($2) x(id uuid,key text,body jsonb)`,
        [pid, JSON.stringify(entries.slice(i, i + 100))],
      );
    }
    const sources = new Map(
      entries.flatMap((r) =>
        r.body.citations.map(
          (c) =>
            [
              c.url,
              {
                url: c.url,
                domain: c.domain,
                type: sourceType(c.domain, brands),
              },
            ] as const,
        ),
      ),
    );
    const ranks = entries.flatMap((r) =>
      extractRankings(r.body.text, brands).map((b) => ({
        response: r.id,
        brand: b.brandId,
        position: b.position,
        evidence: b.evidence,
      })),
    );
    await writeFacts(
      db,
      pid,
      entries.map((r) => r.id),
      ranks,
      [...sources.values()],
    );
    return {
      added: entries.length,
      searchRankings,
      days: new Set(entries.map((r) => r.body.at.slice(0, 10))).size,
    };
  });
}
