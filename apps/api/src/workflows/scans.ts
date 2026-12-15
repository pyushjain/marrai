import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "../providers/crawl.ts";
import { handlers, submit } from "../jobs.ts";
import type { Scope } from "../routes.ts";
import { keyOf, rid } from "./routes.ts";
export function scanRoutes(app: FastifyInstance, scope: Scope) {
  const root = "/v1/projects/:org/scans";
  handlers.scan = async (s) => audit(s.project.domain);
  app.post(root, async (r) => {
    const s = await scope(r);
    z.strictObject({}).parse(r.body ?? {});
    return submit(s, "scan", `Audit ${s.project.domain}`, {}, keyOf(r));
  });
  app.get(root, async (r) => (await scope(r)).list("scan", 10));
  app.get(root + "/:id", async (r) => (await scope(r)).get("scan", rid(r)));
}
