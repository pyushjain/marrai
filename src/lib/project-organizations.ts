import { clerkClient } from "@clerk/nextjs/server";
import { primaryOrganization } from "@marrai/contracts";

export async function workspaceFor(userId: string) {
  const { users } = await clerkClient();
  return primaryOrganization((offset) =>
    users.getOrganizationMembershipList({ userId, limit: 100, offset }),
  );
}
