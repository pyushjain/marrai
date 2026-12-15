import { createClerkClient, verifyToken } from "@clerk/backend";
import { bootstrap, orgId } from "@marrai/contracts";
import { config } from "./config.ts";
import { ApiError, missing } from "./errors.ts";

export interface Identity {
  verify: (header?: string) => Promise<string>;
  member: (user: string, org: string) => Promise<void>;
  metadata: (org: string) => Promise<ReturnType<typeof bootstrap.parse>>;
  organizations: (user: string) => Promise<string[]>;
}
const clerk = () =>
  createClerkClient({
    secretKey: config.CLERK_SECRET_KEY ?? missing("CLERK_SECRET_KEY"),
  });
export const identity: Identity = {
  async verify(header) {
    const token = header?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) throw new ApiError(401, "unauthorized", "Sign in to continue.");
    if (!config.CLERK_SECRET_KEY || !config.CLERK_ISSUER)
      missing("CLERK_SECRET_KEY and CLERK_ISSUER");
    try {
      const claims = await verifyToken(token, {
        secretKey: config.CLERK_SECRET_KEY,
        jwtKey: config.CLERK_JWT_KEY,
        authorizedParties: config.FRONTEND_ORIGINS,
        audience: config.CLERK_AUDIENCE,
      });
      if (
        claims.iss !== config.CLERK_ISSUER ||
        !claims.sub ||
        !claims.sid ||
        !Number.isFinite(claims.exp) ||
        claims.sts === "pending" ||
        !claims.azp ||
        !config.FRONTEND_ORIGINS.includes(claims.azp)
      )
        throw Error();
      return claims.sub;
    } catch {
      throw new ApiError(
        401,
        "unauthorized",
        "Invalid or expired Clerk session.",
      );
    }
  },
  async member(user, org) {
    orgId.parse(org);
    const { data } = await clerk().organizations.getOrganizationMembershipList({
      organizationId: org,
      userId: [user],
      limit: 1,
    });
    if (!data.some((m) => m.publicUserData?.userId === user))
      throw new ApiError(403, "forbidden", "Workspace membership required.");
  },
  async metadata(org) {
    const o = await clerk().organizations.getOrganization({
      organizationId: org,
    });
    if (o.publicMetadata?.marraiProject !== true)
      throw new ApiError(404, "not_found", "Not a Marrai project.");
    return bootstrap.parse(o.privateMetadata.project);
  },
  async organizations(user) {
    return (
      await clerk().users.getOrganizationMembershipList({
        userId: user,
        limit: 100,
      })
    ).data
      .filter((m) => m.organization.publicMetadata?.marraiProject === true)
      .map((m) => m.organization.id);
  },
};
