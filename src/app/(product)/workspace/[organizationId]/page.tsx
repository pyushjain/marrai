import { auth, clerkClient } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Workspace } from "@/components/workspace/workspace";
import { isClerkConfigured } from "@/lib/clerk-config";
import { workspaceFor } from "@/lib/project-organizations";
import { readProject } from "@/lib/project";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { organizationId } = await params;
  if (!/^org_[a-zA-Z0-9]+$/.test(organizationId)) {
    notFound();
  }

  if (!isClerkConfigured()) {
    redirect("/onboarding");
  }

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const clerk = await clerkClient();
  if ((await workspaceFor(userId)) !== organizationId) notFound();
  const [organization, user] = await Promise.all([
    clerk.organizations.getOrganization({ organizationId }),
    clerk.users.getUser(userId),
  ]);
  const profile = user.privateMetadata.marrai as
    { name?: string; role?: string } | undefined;
  const project = readProject(organization.privateMetadata.project);
  if (!project) {
    notFound();
  }
  const { tab } = await searchParams;

  return (
    <Workspace
      key={organizationId}
      org={organizationId}
      domain={project.domain}
      initialTab={Array.isArray(tab) ? tab[0] : tab}
      member={{
        name: profile?.name || user.fullName || "",
        role: profile?.role || "",
        organization: organization.name,
      }}
    />
  );
}
