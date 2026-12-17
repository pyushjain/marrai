import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit } from "../providers/audit.ts";
import { ApiError } from "../errors.ts";
import { handlers, submit } from "../jobs.ts";
import { assertPublicWriteAllowed, type Scope } from "../routes.ts";
import { keyOf, rid } from "./routes.ts";
export function scanRoutes(app: FastifyInstance, scope: Scope) {
  const root = "/v1/projects/:org/scans";
  handlers.scan = async (s) => audit(s.project.domain);
  handlers.rival_scan = async (s, p) => {
    const d = z.string().parse(p.domain);
    if (!s.project.competitors.includes(d))
      throw new ApiError(
        400,
        "untracked_domain",
        "Select a tracked competitor.",
      );
    return audit(d);
  };
  app.post("/v1/projects/:org/competitors/scan", async (r) => {
    const s = await scope(r);
    assertPublicWriteAllowed(s.project.org_id);
    const { domain } = z.strictObject({ domain: z.string() }).parse(r.body);
    if (!s.project.competitors.includes(domain))
      throw new ApiError(
        400,
        "untracked_domain",
        "Select a tracked competitor.",
      );
    return submit(
      s,
      "rival_scan",
      `Competitor audit: ${domain}`,
      { domain },
      keyOf(r),
    );
  });
  app.post(root, async (r) => {
    const s = await scope(r);
    assertPublicWriteAllowed(s.project.org_id);
    z.strictObject({}).parse(r.body ?? {});
    return submit(s, "scan", `Audit ${s.project.domain}`, {}, keyOf(r));
  });
  app.get(root, async (r) => (await scope(r)).list("scan", 10));
  app.get(root + "/:id", async (r) => (await scope(r)).get("scan", rid(r)));
}
