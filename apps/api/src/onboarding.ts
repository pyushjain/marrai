import type { FastifyInstance } from "fastify";
import type pg from "pg";
import freeEmailDomains from "free-email-domains";
import {
  bootstrap,
  domain,
  enrollment,
  type CompanyMatch,
  type Enrollment,
} from "@marrai/contracts";
import { clerk, workspaceFor, type Identity } from "./auth.ts";
import { database, syncProject, transaction } from "./db.ts";
import { ApiError } from "./errors.ts";

const shared = new Set<string>([
  ...freeEmailDomains,
  "privaterelay.appleid.com",
  "users.noreply.github.com",
  "duck.com",
  "mozmail.com",
  "simplelogin.com",
  "simplelogin.co",
  "passmail.net",
  "pm.me",
]);
type Address = {
  emailAddress: string;
  verification: { status: string | null } | null;
};

export function workDomain(address: Address | null) {
  if (!address || address.verification?.status !== "verified")
    throw new ApiError(
      403,
      "unverified",
      "Verify your primary email address before continuing.",
    );
  const host = address.emailAddress.split("@").at(-1)!.toLowerCase();
  if (!domain.safeParse(host).success || !address.emailAddress.includes("@"))
    return null;
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++)
    if (shared.has(parts.slice(i).join("."))) return null;
  return host;
}

type ProjectData = ReturnType<typeof bootstrap.parse>;
export interface Directory {
  email: (user: string) => Promise<Address | null>;
  membership: (user: string) => Promise<string | undefined>;
  company: (id: string) => Promise<{ domain: string; name: string } | null>;
  profile: (user: string, name: string, role: string) => Promise<void>;
  create: (
    user: string,
    name: string,
    project: ProjectData,
    companyDomain: string | null,
  ) => Promise<string>;
  join: (user: string, organizationId: string) => Promise<void>;
}
const directory: Directory = {
  async email(id) {
    return (await clerk().users.getUser(id)).primaryEmailAddress;
  },
  membership: workspaceFor,
  async company(organizationId) {
    try {
      const org = await clerk().organizations.getOrganization({
        organizationId,
      });
      const domain = org.privateMetadata.companyDomain;
      if (
        org.publicMetadata?.marraiProject !== true ||
        typeof domain !== "string" ||
        bootstrap.parse(org.privateMetadata.project).domain !== domain
      )
        return null;
      return { domain, name: org.name };
    } catch (e) {
      if (e && typeof e === "object" && "status" in e && e.status === 404)
        return null;
      throw e;
    }
  },
  async profile(userId, name, role) {
    await clerk().users.updateUserMetadata(userId, {
      privateMetadata: { marrai: { name, role } },
    });
  },
  async create(createdBy, name, project, companyDomain) {
    const org = await clerk().organizations.createOrganization({
      createdBy,
      name,
      publicMetadata: { marraiProject: true },
      privateMetadata: { project, companyDomain },
    });
    return org.id;
  },
  async join(userId, organizationId) {
    await clerk().organizations.createOrganizationMembership({
      userId,
      organizationId,
      role: "org:member",
    });
  },
};

// A tracked website alone never establishes ownership. Only a server-stamped
// domain created from the founder's verified primary address can enroll peers.
async function match(
  db: pg.Pool | pg.PoolClient,
  host: string | null,
  dir: Directory,
) {
  if (!host) return null;
  const rows = await db.query<{ org_id: string }>(
    "select org_id from marrai.projects where domain=$1 and not demo order by created_at",
    [host],
  );
  for (const { org_id } of rows.rows) {
    const company = await dir.company(org_id);
    if (company?.domain === host) return { id: org_id, name: company.name };
  }
  return null;
}

export async function companyFor(
  user: string,
  dir = directory,
): Promise<CompanyMatch> {
  const host = workDomain(await dir.email(user));
  const found = host ? await match(database(), host, dir) : null;
  return { domain: host, organization: found?.name ?? null };
}

export async function enroll(user: string, input: Enrollment, dir = directory) {
  return transaction(async (db) => {
    // Serialize concurrent submissions across API instances, including a
    // company's first two signups arriving at the same time.
    const lock = (key: string) =>
      db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [key]);
    await lock("onboarding:user:" + user);
    const current = await dir.membership(user);
    if (current) return current;
    const host = workDomain(await dir.email(user));
    if (host) await lock("onboarding:company:" + host);
    const existing = await match(db, host, dir);
    if (existing) {
      if (input.mode !== "join")
        throw new ApiError(
          409,
          "company_exists",
          "Your team just created a workspace. Go back to your profile and continue to join it.",
        );
      await dir.profile(user, input.name, input.role);
      await dir.join(user, existing.id);
      return existing.id;
    }
    if (input.mode === "join")
      throw new ApiError(
        409,
        "no_match",
        "This organization is no longer available. Restart setup.",
      );
    if (host && input.domain !== host)
      throw new ApiError(
        400,
        "domain_mismatch",
        "Use the domain of your verified work email.",
      );
    const hosts = [input.domain, ...input.competitors];
    if (
      hosts.some((h) => h !== h.toLowerCase() || h.endsWith(".")) ||
      new Set(hosts).size !== hosts.length
    )
      throw new ApiError(
        400,
        "invalid_domain",
        "Enter distinct, lowercase website domains.",
      );
    // The reserved demo project must remain empty until the explicit demo seed.
    const project = bootstrap.parse({
      domain: input.domain,
      competitors: input.competitors,
      ...(input.domain === "relaynest.example"
        ? {}
        : {
            initialProfile: {
              brand: input.organization,
              goals: input.goal,
              industry: "",
              audience: "",
              constraints: "",
              keywords: [],
            },
            initialPrompt: input.prompt,
          }),
    });
    await dir.profile(user, input.name, input.role);
    const id = await dir.create(user, input.organization, project, host);
    await syncProject(id, project, db);
    return id;
  });
}

export function onboardingRoutes(app: FastifyInstance, auth: Identity) {
  app.get("/v1/onboarding", async (req) =>
    companyFor(await auth.verify(req.headers.authorization)),
  );
  app.post("/v1/onboarding", async (req) => {
    const user = await auth.verify(req.headers.authorization);
    return { organizationId: await enroll(user, enrollment.parse(req.body)) };
  });
}
