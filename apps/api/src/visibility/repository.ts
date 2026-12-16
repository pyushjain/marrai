import { z } from "zod";
import {
  aggregateVisibility,
  type AnalyticsObservation,
  type AnalyticsQuery,
  type Entry,
  type ImportSnapshot,
  type Project,
  type SourceUrl,
  type TrackedBrand,
} from "@marrai/contracts";
import type pg from "pg";
import {
  extractRankings,
  normalizeCitation,
  observationFromEntry,
  projectBrands,
  sourceType,
} from "./normalize.ts";

type Database = pg.Pool | pg.PoolClient;
const scope = (project: Project) => project.id;
export const normalizedKinds = new Set(["prompt", "visibility", "keywords"]);

export async function listPrompts(db: Database, project: Project) {
  return (
    await db.query<Entry>(
      `select p.id,p.project_id,'prompt' as kind,p.text as title,
    jsonb_build_object('prompt',p.text,'tags',p.tags) as body,p.status,r.origin,r.provider,
    r.observed_at,p.created_at from marrai.tracked_prompts p
    join marrai.records r on r.project_id=p.project_id and r.id=p.id
    where p.project_id=$1 order by p.created_at desc,p.id`,
      [project.id],
    )
  ).rows;
}

export async function syncBrands(db: Database, project: Project) {
  const definitions = projectBrands(project);
  await db.query(
    "update marrai.tracked_brands set active=false where project_id=$1 and not (domain=any($2::text[]))",
    [project.id, definitions.map((b) => b.domain)],
  );
  for (const brand of definitions) {
    await db.query(
      `insert into marrai.tracked_brands(project_id,domain,name,is_primary)
      values($1,$2,$3,$4) on conflict(project_id,domain) do update
       set name=case when excluded.is_primary then excluded.name else marrai.tracked_brands.name end,is_primary=excluded.is_primary,active=true`,
      [project.id, brand.domain.toLowerCase(), brand.name, brand.own],
    );
  }
  return (
    await db.query<TrackedBrand & { aliases: string[] }>(
      "select id,domain,name,is_primary as own,aliases from marrai.tracked_brands where project_id=$1 and active order by is_primary desc,created_at,id",
      [project.id],
    )
  ).rows;
}

// Caller holds the same transaction as the evidence write / job lease fence.
export async function persistFacts(db: Database, project: Project, row: Entry) {
  if (row.kind === "prompt") {
    await db.query(
      `insert into marrai.tracked_prompts(id,project_id,text,status,created_at)
      values($1,$2,$3,$4,$5) on conflict(id) do update set text=excluded.text,status=excluded.status,updated_at=now()`,
      [
        row.id,
        scope(project),
        row.title,
        row.status === "archived" ? "archived" : "active",
        row.created_at,
      ],
    );
    return;
  }
  if (row.kind === "keywords" && row.status === "completed") {
    const body = row.body as unknown as ImportSnapshot;
    await db.query(
      "delete from marrai.search_rankings where project_id=$1 and import_id=$2",
      [project.id, row.id],
    );
    await db.query(
      `insert into marrai.search_rankings(project_id,import_id,row_number,query,observed_on,clicks,impressions,position)
      select $1,$2,n::int,x->>'query',(x->>'date')::date,(x->>'clicks')::int,(x->>'impressions')::int,(x->>'position')::numeric
      from jsonb_array_elements($3::jsonb) with ordinality as r(x,n)`,
      [project.id, row.id, JSON.stringify(body.rows)],
    );
    return;
  }
  if (row.kind !== "visibility") return;
  const promptId = z.uuid().parse(row.body.promptId);
  // Backfill may encounter an archived prompt or a response older than its prompt.
  await db.query(
    `insert into marrai.tracked_prompts(id,project_id,text,status,created_at)
    select id,project_id,title,case when status='archived' then 'archived' else 'active' end,created_at
    from marrai.records where project_id=$1 and id=$2 and kind='prompt' on conflict do nothing`,
    [project.id, promptId],
  );
  const brands = await syncBrands(db, project);
  const fact = observationFromEntry(row, brands);
  const b = row.body;
  const capture = b.capture as Record<string, unknown> | undefined;
  if (row.status === "completed") {
    z.object({
      text: z.string().min(1),
      counts: z.record(z.string(), z.number().int().nonnegative()),
      citations: z.array(z.object({ url: z.string() })),
    }).parse(b);
  }
  await db.query(
    `insert into marrai.visibility_responses
    (id,project_id,prompt_id,prompt_text,provider,platform,model,country,reported_country,origin,status,answer_text,answer_url,snapshot_id,citations_observed,searched,recommended,error,observed_at,created_at)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
    on conflict(id) do update set provider=excluded.provider,platform=excluded.platform,model=excluded.model,country=excluded.country,
    reported_country=excluded.reported_country,status=excluded.status,answer_text=excluded.answer_text,answer_url=excluded.answer_url,
    snapshot_id=excluded.snapshot_id,citations_observed=excluded.citations_observed,searched=excluded.searched,recommended=excluded.recommended,error=excluded.error,observed_at=excluded.observed_at`,
    [
      row.id,
      project.id,
      promptId,
      fact.prompt,
      fact.provider,
      fact.platform,
      fact.model,
      fact.country,
      capture?.reportedCountry ?? null,
      row.origin,
      row.status,
      b.text ?? null,
      capture?.answerUrl ?? null,
      capture?.snapshotId ?? b.snapshotId ?? null,
      fact.citationsObserved,
      capture?.searched ?? null,
      fact.recommended,
      b.error ?? null,
      fact.at,
      row.created_at,
    ],
  );
  await db.query(
    "delete from marrai.brand_mentions where project_id=$1 and response_id=$2",
    [project.id, row.id],
  );
  await db.query(
    "delete from marrai.response_citations where project_id=$1 and response_id=$2",
    [project.id, row.id],
  );
  for (const mention of fact.mentions) {
    await db.query(
      "insert into marrai.brand_mentions(project_id,response_id,brand_id,occurrences,method) values($1,$2,$3,$4,$5)",
      [
        project.id,
        row.id,
        mention.brandId,
        mention.count,
        b.text && !(row.origin === "imported" && b.importDetails)
          ? "alias_match"
          : "legacy_count",
      ],
    );
  }
  if (row.status !== "completed") return;
  for (const rank of extractRankings(String(b.text), brands).filter((r) =>
    fact.mentions.some((m) => m.brandId === r.brandId),
  )) {
    await db.query(
      "insert into marrai.brand_rankings(project_id,response_id,brand_id,position,evidence) values($1,$2,$3,$4,$5)",
      [project.id, row.id, rank.brandId, rank.position, rank.evidence],
    );
  }
  for (const kind of ["citation", "link"] as const) {
    const raw = (kind === "citation" ? b.citations : b.linkedSources) as
      SourceUrl[] | undefined;
    const sources = [
      ...new Map(
        (raw ?? []).flatMap((c) => {
          const normalized = normalizeCitation(c.original || c.url);
          return normalized ? [[normalized.url, normalized] as const] : [];
        }),
      ).values(),
    ];
    for (const [i, c] of sources.entries()) {
      const source = (
        await db.query<{ id: string }>(
          `insert into marrai.citation_sources(project_id,url,domain,source_type) values($1,$2,$3,$4)
        on conflict(project_id,url) do update set source_type=excluded.source_type returning id`,
          [project.id, c.url, c.domain, sourceType(c.domain, brands)],
        )
      ).rows[0];
      await db.query(
        "insert into marrai.response_citations(project_id,response_id,source_id,original_url,position,kind) values($1,$2,$3,$4,$5,$6)",
        [project.id, row.id, source.id, c.original, i + 1, kind],
      );
    }
  }
}

export async function analytics(
  db: Database,
  project: Project,
  filters: Omit<AnalyticsQuery, "origin"> & {
    origin?: AnalyticsQuery["origin"];
  },
  now = new Date().toISOString(),
) {
  const { rows: cohorts } = await db.query<{
    origin: AnalyticsObservation["origin"];
    latest: string;
  }>(
    `select origin,to_char(max(observed_at) at time zone 'UTC','YYYY-MM-DD') as latest
     from marrai.visibility_responses where project_id=$1 and observed_at < ($2::date + 1)::timestamp at time zone 'UTC'
     group by origin order by max(observed_at) filter(where status='completed') desc nulls last,max(observed_at) desc,origin`,
    [project.id, now.slice(0, 10)],
  );
  const origin =
    filters.origin ??
    (project.demo
      ? "synthetic"
      : (cohorts.find((cohort) => cohort.origin !== "synthetic")?.origin ??
        cohorts[0]?.origin ??
        "live"));
  const origins = origin === "combined" ? ["imported", "synthetic"] : [origin];
  const end =
    origin === "live" || project.demo
      ? now
      : (cohorts
          .filter((cohort) => origins.includes(cohort.origin))
          .map((cohort) => cohort.latest)
          .sort()
          .at(-1) ?? now);
  const query: AnalyticsQuery = { ...filters, origin };
  const brands = (
    await db.query<TrackedBrand>(
      "select id,domain,name,is_primary as own from marrai.tracked_brands where project_id=$1 and active order by is_primary desc,created_at,id",
      [project.id],
    )
  ).rows;
  // No latest-N record cap. Read the full current and comparison windows, without answer bodies.
  const rows = (
    await db.query<AnalyticsObservation>(
      `select r.id,r.prompt_id as "promptId",r.prompt_text as prompt,r.provider,r.platform,r.model,r.country,r.origin,r.status,
      to_char(r.observed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at,r.citations_observed as "citationsObserved",r.recommended,
      coalesce((select jsonb_agg(jsonb_build_object('brandId',m.brand_id,'count',m.occurrences,'position',k.position))
        from marrai.brand_mentions m join marrai.tracked_brands b on b.project_id=m.project_id and b.id=m.brand_id and b.active
        left join marrai.brand_rankings k on k.project_id=m.project_id and k.response_id=m.response_id and k.brand_id=m.brand_id
        where m.project_id=r.project_id and m.response_id=r.id),'[]') as mentions,
      coalesce((select jsonb_agg(jsonb_build_object('url',s.url,'domain',s.domain,'type',s.source_type))
        from marrai.response_citations c join marrai.citation_sources s on s.project_id=c.project_id and s.id=c.source_id
        where c.project_id=r.project_id and c.response_id=r.id and c.kind='citation'),'[]') as citations
    from marrai.visibility_responses r where r.project_id=$1 and r.origin=any($2::text[])
      and r.observed_at >= ($3::date - ($4::int * 2 - 1))::timestamp at time zone 'UTC'
      and r.observed_at < ($3::date + 1)::timestamp at time zone 'UTC'`,
      [project.id, origins, end.slice(0, 10), query.days],
    )
  ).rows;
  const report = aggregateVisibility(
    brands.length ? brands : projectBrands(project),
    rows,
    query,
    end,
  );
  report.options.origins = cohorts.map((cohort) => cohort.origin);
  return report;
}

const count = z.number().int().nonnegative();
const investigationWindow = z.object({
  origin: z.enum(["live", "imported", "synthetic"]),
  from: z.iso.date(),
  to: z.iso.date(),
  platforms: z.array(
    z.object({
      platform: z.string(),
      answers: count,
      citationCoverage: count,
      firstPartyCited: count,
      recommendationCoverage: count,
      recommended: count,
      recommendedWithCitationCoverage: count,
      recommendedWithoutFirstPartyCitation: count,
    }),
  ),
  brands: z.array(
    z.object({
      name: z.string(),
      domain: z.string(),
      mentioned: count,
      ranked: count,
      position: z.number().nullable(),
    }),
  ),
  examples: z.array(
    z.object({
      id: z.uuid(),
      platform: z.string(),
      title: z.string(),
      at: z.iso.datetime(),
      citationDomains: z.array(z.string()),
    }),
  ),
});

export async function investigationVisibility(db: Database, project: Project) {
  const { rows } = await db.query(
    `with cohort as (
      select origin, (max(observed_at) at time zone 'UTC')::date as last_day
      from marrai.visibility_responses
      where project_id=$1 and status='completed' and origin=any($2::text[])
      group by origin order by array_position($2::text[],origin) limit 1
    ), answers as (
      select r.id,r.platform,r.prompt_text,r.observed_at,r.recommended,r.citations_observed,
        r.citations_observed and exists (
          select 1 from marrai.response_citations c
          join marrai.citation_sources s on (s.project_id,s.id)=(c.project_id,c.source_id)
          where (c.project_id,c.response_id)=(r.project_id,r.id)
            and c.kind='citation' and (s.domain=$3 or right(s.domain,length($3)+1)='.'||$3)
        ) as first_party_cited
      from marrai.visibility_responses r join cohort c using(origin)
      where r.project_id=$1 and r.status='completed'
        and r.observed_at >= (c.last_day-29)::timestamp at time zone 'UTC'
        and r.observed_at < (c.last_day+1)::timestamp at time zone 'UTC'
    ), platforms as (
      select platform,count(*)::int as answers,
        count(*) filter(where citations_observed)::int as "citationCoverage",
        count(*) filter(where first_party_cited)::int as "firstPartyCited",
        count(recommended)::int as "recommendationCoverage",
        count(*) filter(where recommended)::int as recommended,
        count(*) filter(where recommended and citations_observed)::int as "recommendedWithCitationCoverage",
        count(*) filter(where recommended and citations_observed and not first_party_cited)::int
          as "recommendedWithoutFirstPartyCitation"
      from answers group by platform order by answers desc,platform limit 8
    ), brand_stats as (
      select m.brand_id,count(*)::int as mentioned,
        count(r.position)::int as ranked,round(avg(r.position),1)::float8 as position
      from answers a join marrai.brand_mentions m on m.project_id=$1 and m.response_id=a.id
      left join marrai.brand_rankings r using(project_id,response_id,brand_id) group by m.brand_id
    ), brands as (
      select b.name,b.domain,coalesce(s.mentioned,0) as mentioned,coalesce(s.ranked,0) as ranked,s.position
      from marrai.tracked_brands b left join brand_stats s on s.brand_id=b.id
      where b.project_id=$1 and b.active order by b.is_primary desc,b.domain limit 4
    ), gap_examples as (
      select distinct on(platform) id,platform,prompt_text,observed_at
      from answers where recommended and citations_observed and not first_party_cited
      order by platform,observed_at desc,id
    ), examples as (
      select e.id,e.platform,e.prompt_text as title,
        to_char(e.observed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at,
        array(select s.domain from marrai.response_citations c
          join marrai.citation_sources s on (s.project_id,s.id)=(c.project_id,c.source_id)
          where c.project_id=$1 and c.response_id=e.id and c.kind='citation'
          group by s.domain order by count(*) desc,s.domain limit 4) as "citationDomains"
      from gap_examples e order by e.observed_at desc,e.platform limit 3
    )
    select origin,to_char(last_day-29,'YYYY-MM-DD') as "from",to_char(last_day,'YYYY-MM-DD') as "to",
      (select jsonb_agg(to_jsonb(p) order by p.answers desc,p.platform) from platforms p) as platforms,
      coalesce((select jsonb_agg(to_jsonb(b) order by b.domain) from brands b),'[]') as brands,
      coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc,e.platform) from examples e),'[]') as examples
    from cohort`,
    [
      project.id,
      project.demo ? ["synthetic"] : ["live", "imported"],
      project.domain,
    ],
  );
  return rows[0] ? investigationWindow.parse(rows[0]) : null;
}
