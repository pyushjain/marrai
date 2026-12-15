import { auth, clerkClient } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Workspace } from "@/components/workspace/workspace";
import { isClerkConfigured } from "@/lib/clerk-config";
import { readProject } from "@/lib/project";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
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
  const { data } = await clerk.organizations.getOrganizationMembershipList({
    organizationId,
    userId: [userId],
    limit: 1,
  });
  if (!data.length) {
    notFound();
  }

  const organization = await clerk.organizations.getOrganization({ organizationId });
  const project = readProject(organization.privateMetadata.project);
  if (!project) {
    notFound();
  }

  return <Workspace org={organizationId} domain={project.domain} />;
}
