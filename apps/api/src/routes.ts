import type { FastifyInstance, FastifyRequest } from "fastify";
import { orgId } from "@marrai/contracts";
import { z } from "zod";
import type { Identity } from "./auth.ts";
import { config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { database, openProject, Store, syncProject } from "./db.ts";

export function isPublicWorkspaceOrg(org: string): boolean {
  return Boolean(config.PUBLIC_WORKSPACE_ORG_ID && config.PUBLIC_WORKSPACE_ORG_ID === org);
}

export function assertPublicWriteAllowed(org: string): void {
  if (isPublicWorkspaceOrg(org) && !config.PUBLIC_WORKSPACE_ALLOW_EXPENSIVE_WRITES) {
    throw new ApiError(
      403,
      "public_workspace_protected",
      "This live showcase workspace uses pre-seeded Attio data. Settings edits and external crawls are locked, while Axiom chat, Hindsight memory, and comparisons are fully live.",
    );
  }
}

export type Scope = (req: FastifyRequest) => Promise<Store>;
export function projectRoutes(app: FastifyInstance, auth: Identity) {
  const authorize = async (req: FastifyRequest, org: string) => {
    const user = await auth.verify(req.headers.authorization);
    await auth.member(user, org);
  };
  const scope: Scope = async (req) => {
    const { org } = z.object({ org: orgId }).parse(req.params);
    if (!isPublicWorkspaceOrg(org)) await authorize(req, org);
    return new Store(await openProject(org));
  };
  app.post("/v1/projects", async (req) => {
    const { organizationId: org } = z
      .strictObject({ organizationId: orgId })
      .parse(req.body);
    if (isPublicWorkspaceOrg(org)) return openProject(org);
    await authorize(req, org);
    return syncProject(org, await auth.metadata(org));
  });
  app.get("/v1/projects", async (req) => {
    const orgs = await auth.organizations(
      await auth.verify(req.headers.authorization),
    );
    return (
      await database().query(
        "select * from marrai.projects where org_id=any($1)",
        [orgs],
      )
    ).rows;
  });
  app.get("/v1/projects/:org", async (req) => (await scope(req)).project);
  app.get("/v1/projects/:org/timeline", async (req) => {
    const s = await scope(req);
    const { offset } = z
      .object({ offset: z.coerce.number().int().min(0).max(100000).default(0) })
      .parse(req.query);
    return (
      await s.db.query(
        "select id,kind,title,status,observed_at,provider,origin from marrai.records where project_id=$1 order by observed_at desc,id limit 50 offset $2",
        [s.project.id, offset],
      )
    ).rows;
  });
  return scope;
}
