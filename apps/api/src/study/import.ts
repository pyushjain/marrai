import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { CrmStudy } from "./stats.ts";
import { crmFocus } from "./stats.ts";
import { Store, syncProject, transaction } from "../db.ts";
import { hash, remember } from "../workflows/learning.ts";
import {
  normalizeCitation,
  occurrences,
  extractRankings,
  sourceType,
} from "../visibility/normalize.ts";
import { syncBrands } from "../visibility/repository.ts";
import {
  loadDataset,
  panel,
  platformForEngine,
  projectSetup,
  publisher,
  studyKey,
} from "./dataset.ts";

type Dataset = Awaited<ReturnType<typeof loadDataset>>;
const shown = new Set(["crm-BP1", "crm-BP3", "crm-BU1", "crm-BU4", "crm-BU8"]);

// Bulk equivalent of the native visibility writer. The import is write-once,
// and every fact is derived from the same evidence stored by the record drawer.
export async function writeFacts(
  db: PoolClient,
  pid: string,
  ids: string[],
  ranks: object[],
  sourceTypes: object[],
) {
  await db.query(
    `insert into marrai.visibility_responses
    (id,project_id,prompt_id,prompt_text,provider,platform,model,country,origin,status,answer_text,citations_observed,recommended,error,observed_at,created_at)
    select id,project_id,(body->>'promptId')::uuid,title,provider,body#>>'{capture,platform}',body->>'model',body#>>'{capture,country}',origin,status,
      body->>'text',status='completed',(body->>'recommended')::boolean,body->>'error',observed_at,created_at
    from marrai.records where project_id=$1 and id=any($2) and kind='visibility'`,
    [pid, ids],
  );
  await db.query(
    `insert into marrai.brand_mentions(project_id,response_id,brand_id,occurrences,method)
    select r.project_id,r.id,b.id,c.value::int,'legacy_count' from marrai.records r cross join lateral jsonb_each_text(r.body->'counts') c
    join marrai.tracked_brands b on b.domain=c.key and b.project_id=$1 where r.project_id=$1 and r.id=any($2) and r.status='completed' and c.value::int>0`,
    [pid, ids],
  );
  await db.query(
    `insert into marrai.brand_rankings(project_id,response_id,brand_id,position,evidence)
    select $1,x.response,x.brand,x.position,x.evidence from jsonb_to_recordset($2) x(response uuid,brand uuid,position int,evidence text)`,
    [pid, JSON.stringify(ranks)],
  );
  await db.query(
    `insert into marrai.citation_sources(project_id,url,domain,source_type)
    select $1,x.url,x.domain,x.type from jsonb_to_recordset($2) x(url text,domain text,type text)
    on conflict(project_id,url) do nothing`,
    [pid, JSON.stringify(sourceTypes)],
  );
  await db.query(
    `insert into marrai.response_citations(project_id,response_id,source_id,original_url,position,kind)
    select $1,r.id,s.id,c.v->>'original',c.n,'citation' from marrai.records r cross join lateral jsonb_array_elements(r.body->'citations') with ordinality c(v,n)
    join marrai.citation_sources s on s.project_id=$1 and s.url=c.v->>'url' where r.project_id=$1 and r.id=any($2)`,
    [pid, ids],
  );
}

export async function importStudy(orgId: string, dataset: Dataset) {
  const digest = hash(dataset);
  return transaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      studyKey + orgId,
    ]);
    const p = await syncProject(orgId, projectSetup, db);
    if (
      p.demo ||
      p.domain !== projectSetup.domain ||
      JSON.stringify(p.competitors) !== JSON.stringify(projectSetup.competitors)
    )
      throw Error("Not the dedicated Attio project.");
    const s = new Store(p, db);
    const receipt = (
      await db.query<{ id: string; kind: string; digest: string }>(
        `select id,kind,body->>'digest' as digest from marrai.records where project_id=$1 and kind in ('crm_study','visibility_import') and dedupe=$2`,
        [p.id, studyKey],
      )
    ).rows[0];
    if (receipt && receipt.digest !== digest)
      throw Error("Different source release already exists.");
    if (receipt?.kind === "visibility_import")
      return { project: p.id, imported: false };
    if (
      !receipt &&
      (
        await db.query(
          "select 1 from marrai.records where project_id=$1 limit 1",
          [p.id],
        )
      ).rowCount
    )
      throw Error("First import requires an empty, dedicated project.");

    // Preserve source IDs from the previous format (including IDs cited by memories).
    const old = new Map(
      (
        await db.query<{ dedupe: string; id: string }>(
          `select id,dedupe from marrai.records where project_id=$1 and origin='imported' and kind='crm_answer'`,
          [p.id],
        )
      ).rows.map((r) => [r.dedupe, r.id]),
    );
    if (
      receipt &&
      (old.size !== dataset.rows.length ||
        dataset.rows.some((r) => !old.has(r.fact.sourceKey)))
    )
      throw Error("Incomplete original import.");
    if (
      !p.profile.brand ||
      p.profile.goals === "Study CRM visibility and citation gaps"
    ) {
      p.profile = {
        ...p.profile,
        brand: "Attio",
        industry: "CRM",
        goals: "Increase first-party citations in CRM answers",
        audience: p.profile.audience ?? "",
        constraints: p.profile.constraints ?? "",
        keywords: p.profile.keywords ?? [],
      };
      await db.query("update marrai.projects set profile=$2 where id=$1", [
        p.id,
        p.profile,
      ]);
    }
    const brands = await syncBrands(db, p);
    const roster = crmFocus.map((k) =>
      dataset.brands.find((b) => b.brand_key === k)!,
    );
    for (const r of roster) {
      const b = brands.find((b) => b.domain === r.domains)!;
      b.name = r.brand;
      await db.query(
        "update marrai.tracked_brands set name=$3 where project_id=$1 and id=$2",
        [p.id, b.id, b.name],
      );
    }
    const activeSlots = Math.max(
      0,
      5 -
        Number(
          (
            await db.query(
              "select count(*) from marrai.tracked_prompts where project_id=$1 and status='active'",
              [p.id],
            )
          ).rows[0].count,
        ),
    );
    const active = new Set([...shown].slice(0, activeSlots));
    const prompts = new Map<string, string>();
    for (const r of dataset.prompts) {
      const en = await s.add({
        kind: "prompt",
        key: `${studyKey}:${r.prompt_id}`,
        title: r.prompt,
        body: { prompt: r.prompt },
        status: active.has(r.prompt_id) ? "active" : "archived",
        provider: "CRM visibility",
        origin: "imported",
        at: "2026-12-04T00:00:00Z",
      });
      prompts.set(r.prompt_id, en.id);
    }
    const study: CrmStudy = {
      brands: dataset.byBrand,
      prompts: dataset.byPrompt,
      engines: dataset.engines,
      answers: [],
    };
    const ranks: {
      response: string;
      brand: string;
      position: number;
      evidence: string;
    }[] = [];
    const sources = new Map<
      string,
      { url: string; domain: string; type: string }
    >();
    const entries = dataset.rows.map(({ fact, body }) => {
      const id = old.get(fact.sourceKey) ?? randomUUID();
      study.answers.push({ ...fact, id });
      const counts: Record<string, number> = {};
      const prose = body.text.replace(/https?:\/\/[^\s)]+/g, "");
      for (const r of roster) {
        const cell = body.judgments.find((c) => c.brand_key === r.brand_key);
        counts[r.domains] =
          cell?.named === "1"
            ? Math.max(1, occurrences(prose, [cell.matched_phrase, r.brand]))
            : 0;
      }
      for (const r of extractRankings(body.text, brands))
        if (counts[brands.find((b) => b.id === r.brandId)!.domain] > 0)
          ranks.push({
            response: id,
            brand: r.brandId,
            position: r.position,
            evidence: r.evidence,
          });
      const cited = new Map(
        body.links.flatMap((r) => {
          const c = normalizeCitation(r.url);
          return c ? [[c.url, c] as const] : [];
        }),
      );
      for (const c of cited.values())
        sources.set(c.url, {
          url: c.url,
          domain: c.domain,
          type: sourceType(c.domain, brands),
        });
      const title = study.prompts[fact.promptId],
        provider = study.engines[fact.engine],
        at = fact.date + "T00:00:00Z";
      return {
        id,
        key: fact.sourceKey,
        title,
        at,
        provider,
        status: fact.judged ? "completed" : "failed",
        body: {
          promptId: prompts.get(fact.promptId),
          prompt: title,
          provider,
          model: "Unspecified",
          at,
          text: body.text,
          counts,
          citations: [...cited.values()],
          recommended: fact.judged ? fact.recommended.includes("attio") : null,
          capture: {
            country: "US",
            platform: platformForEngine(fact.engine),
            citationsObserved: fact.judged,
          },
          summary: fact.judged
            ? `${provider} · ${title} · Attio ${fact.named.includes("attio") ? "named" : "not named"}, ${fact.linked.includes("attio") ? "linked" : "not linked"}, ${fact.recommended.includes("attio") ? "recommended" : "not recommended"}.`
            : "No AI Overview returned.",
          ...(!fact.judged
            ? { error: "No AI Overview was returned for this prompt." }
            : {}),
          importDetails: {
            answer: body.answer,
            judgments: body.judgments,
            links: body.links,
          },
        },
      };
    });
    for (let i = 0; i < entries.length; i += 24) {
      const chunk = entries.slice(i, i + 24);
      const result = await db.query(
        `insert into marrai.records as r(id,project_id,kind,title,provider,origin,status,dedupe,observed_at,body)
        select x.id,$1,'visibility',x.title,x.provider,'imported',x.status,x.key,x.at,x.body from jsonb_to_recordset($2) x(id uuid,title text,provider text,status text,key text,at timestamptz,body jsonb)
        on conflict(id) do update set kind='visibility',provider=excluded.provider,status=excluded.status,body=excluded.body
        where r.project_id=$1 and r.kind='crm_answer' and r.origin='imported' and r.dedupe=excluded.dedupe`,
        [p.id, JSON.stringify(chunk)],
      );
      if (result.rowCount !== chunk.length)
        throw Error("Source record conflict.");
    }
    await writeFacts(
      db,
      p.id,
      entries.map((e) => e.id),
      ranks,
      [...sources.values()],
    );

    const dates = [...new Set(study.answers.map((a) => a.date))].sort();
    for (const date of dates) {
      const current = date === dates.at(-1),
        body = panel(study, date);
      const r = await s.add({
        kind: current ? "crm_current" : "crm_history",
        key: date,
        title: `Attio CRM visibility · ${date}`,
        body,
        origin: "imported",
        provider: "CRM visibility",
        at: date + "T00:00:00Z",
      });
      if (receipt)
        await db.query(
          `update marrai.records set provider='CRM visibility',body=$3 where project_id=$1 and id=$2`,
          [p.id, r.id, body],
        );
      if (!current) {
        await remember(s, r, "visibility_observation", body.summary);
        if (receipt)
          await db.query(
            `update marrai.jobs set payload=jsonb_set(payload,'{text}',to_jsonb($3::text)) where project_id=$1 and source_id=$2 and kind='retain' and status in ('queued','failed')`,
            [p.id, r.id, body.summary],
          );
      }
    }
    const details = {
      digest,
      attribution: publisher,
      brandRoster: dataset.brands,
      promptRoster: dataset.prompts,
      attempts: entries.length,
    };
    if (receipt)
      await db.query(
        `update marrai.records set kind='visibility_import',title='CRM visibility snapshot',provider='CRM visibility',body=$3 where project_id=$1 and id=$2`,
        [p.id, receipt.id, details],
      );
    else
      await s.add({
        kind: "visibility_import",
        title: "CRM visibility snapshot",
        key: studyKey,
        provider: "CRM visibility",
        origin: "imported",
        at: dates.at(-1) + "T00:00:00Z",
        body: details,
      });
    return {
      project: p.id,
      imported: true,
      responses: entries.length,
      prompts: prompts.size,
    };
  });
}
