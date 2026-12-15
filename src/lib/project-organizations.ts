import { clerkClient } from "@clerk/nextjs/server";

export async function listProjectOrganizations(userId: string) {
  const clerk = await clerkClient();
  const { data } = await clerk.users.getOrganizationMembershipList({ userId, limit: 50 });

  return data
    .map(({ organization }) => organization)
    .filter((organization) => organization.publicMetadata?.marraiProject === true);
}
