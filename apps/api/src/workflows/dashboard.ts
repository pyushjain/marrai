import type { FastifyInstance } from "fastify";
import type { Visibility, ImportSnapshot } from "@marrai/contracts";
import { reports, keywordChanges } from "./signals.ts";
import { ApiError } from "../errors.ts";
import { bank } from "../providers/memory.ts";
import { statuses } from "../providers/status.ts";
import type { Scope } from "../routes.ts";
import { rid } from "./routes.ts";
export function dashboardRoutes(app: FastifyInstance, scope: Scope) {
  const root = "/v1/projects/:org";
  app.get(root + "/workspace", async (req) => {
    const s = await scope(req);
    const [
      runs,
      benchmarks,
      experiments,
      activity,
      ledger,
      visibility,
      prompts,
      imports,
      scans,
      rivals,
      timeline,
    ] = await Promise.all([
      s.list("strategy", 6),
      s.list("benchmark", 3),
      s.list("experiment", 50),
      s.list("memory_activity", 5),
      s.db.query(
        "select id,source_id,status,payload,error,result from marrai.jobs where project_id=$1 and kind='retain' order by created_at desc limit 40",
        [s.project.id],
      ),
      s.list<Visibility>("visibility", 200),
      s.list("prompt", 50),
      s.list<ImportSnapshot>("keywords", 4),
      s.list("scan", 5),
      s.list("rival_scan", 5),
      s.db.query(
        "select id,title,kind,origin,observed_at,status from marrai.records where project_id=$1 order by observed_at desc limit 30",
        [s.project.id],
      ),
    ]);
    return {
      project: s.project,
      benchmarks,
      runs,
      experiments,
      memory: { bank: bank(s.project), events: ledger.rows, activity },
      reports: reports(s.project, visibility),
      rivals,
      keywordChanges: keywordChanges(imports),
      visibility: visibility.slice(0, 25),
      prompts,
      imports,
      scans,
      timeline: timeline.rows,
      capabilities: statuses(),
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
    return row;
  });
}
