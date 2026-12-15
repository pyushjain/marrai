"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { isClerkConfigured } from "@/lib/clerk-config";
import { parseProjectForm, type ProjectFormState } from "@/lib/project";
import { listProjectOrganizations } from "@/lib/project-organizations";

export async function createProject(
  _previous: ProjectFormState,
  form: FormData,
): Promise<ProjectFormState> {
  if (!isClerkConfigured()) {
    return { error: "Sign-in is unavailable. Please try again later." };
  }

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const result = parseProjectForm(form);
  if (!result.project) {
    return { errors: result.errors };
  }

  const { project } = result;
  let organizationId: string;
  try {
    const projects = await listProjectOrganizations(userId);
    const existing = projects.find((organization) => organization.name === project.domain);
    if (existing) {
      organizationId = existing.id;
    } else {
      const clerk = await clerkClient();
      const organization = await clerk.organizations.createOrganization({
        name: project.domain,
        createdBy: userId,
        publicMetadata: { marraiProject: true },
        privateMetadata: { project },
      });
      organizationId = organization.id;
    }
  } catch {
    return { error: "We couldn’t save the project. Please try again." };
  }

  redirect(`/workspace/${organizationId}`);
}
