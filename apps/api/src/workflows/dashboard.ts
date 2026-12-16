import type { FastifyInstance } from "fastify";
import type { Entry, Visibility, ImportSnapshot } from "@marrai/contracts";
import { keywordChanges } from "./signals.ts";
import { reports, visibilityReportLimit } from "./reports.ts";
import { ApiError } from "../errors.ts";
import { bank } from "../providers/memory.ts";
import { statuses } from "../providers/status.ts";
import type { Scope } from "../routes.ts";
import { rid } from "./routes.ts";
import { analytics, listPrompts } from "../visibility/repository.ts";
import { investigationSuggestions } from "./investigation.ts";
import { investigationView } from "./investigation-view.ts";
export function dashboardRoutes(app: FastifyInstance, scope: Scope) {
  const root = "/v1/projects/:org";
  app.get(root + "/workspace", async (req) => {
    const s = await scope(req);
    const [
      runs,
      benchmarks,
      activity,
      ledger,
      visibility,
      prompts,
      imports,
      scans,
      rivals,
      timeline,
      visibilityAnalytics,
      investigations,
      suggestions,
    ] = await Promise.all([
      s.list("strategy", 6),
      s.list("benchmark", 3),
      s.list("memory_activity", 5),
      s.db.query(
        "select id,source_id,status,payload,error,result from marrai.jobs where project_id=$1 and kind='retain' order by created_at desc limit 40",
        [s.project.id],
      ),
      s.db
        .query<Entry<Visibility>>(
          `with recent as (
           select id,project_id,kind,title,provider,origin,status,observed_at,created_at,body,
             row_number() over (order by observed_at desc,id) as position
           from marrai.records where project_id=$1 and kind='visibility'
           order by observed_at desc,id limit $2
         )
         select id,project_id,kind,title,provider,origin,status,observed_at,created_at,
            (case when position<=50 then body else body-'text'-'linkedSources' end) - 'importDetails' as body
         from recent order by position`,
          [s.project.id, visibilityReportLimit],
        )
        .then((result) => result.rows),
      listPrompts(s.db, s.project),
      s.list<ImportSnapshot>("keywords", 4),
      s.list("scan", 5),
      s.list("rival_scan", 5),
      s.db.query(
        "select id,title,kind,origin,observed_at,status from marrai.records where project_id=$1 order by observed_at desc limit 30",
        [s.project.id],
      ),
      analytics(s.db, s.project, { days: 30 }),
      s.list("investigation", 30),
      investigationSuggestions(s),
    ]);
    return {
      project: s.project,
      analytics: visibilityAnalytics,
      benchmarks,
      runs,
      memory: { bank: bank(s.project), events: ledger.rows, activity },
      reports: reports(s.project, visibility),
      promptReports: Object.fromEntries(
        [...Map.groupBy(visibility, (row) => row.body.promptId)].map(
          ([id, rows]) => [id, reports(s.project, rows)],
        ),
      ),
      rivals,
      keywordChanges: keywordChanges(imports),
      visibility: visibility.slice(0, 50),
      prompts,
      imports,
      scans,
      timeline: timeline.rows,
      capabilities: statuses(),
      investigations: investigations.map(investigationView),
      investigationSuggestions: suggestions,
    };
  });
  app.get(root + "/records/:id", async (req) => {
    const s = await scope(req);
    const row = (
      await s.db.query(
        "select * from marrai.records where project_id=$1 and id=$2",
        [s.project.id, rid(req)],
      )
    ).rows[0];
    if (!row)
      throw new ApiError(
        404,
        "not_found",
        "Source record not found in this workspace.",
      );
    if (row.kind === "visibility" && row.status === "completed") {
      const measurements = await s.db.query<{
        domain: string;
        count: number;
        position: number | null;
        evidence: string | null;
      }>(
        `select b.domain,coalesce(m.occurrences,0) as count,k.position,k.evidence
         from marrai.tracked_brands b
         left join marrai.brand_mentions m on m.project_id=b.project_id and m.brand_id=b.id and m.response_id=$2
         left join marrai.brand_rankings k on k.project_id=m.project_id and k.brand_id=m.brand_id and k.response_id=m.response_id
         where b.project_id=$1 and b.active`,
        [s.project.id, row.id],
      );
      row.body.measurements = measurements.rows;
    }
    return row;
  });
}
