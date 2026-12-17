import { publicWorkspaceOrgId } from "@/lib/public-workspace";
import { auth, clerkClient } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Onboarding } from "@/components/onboarding/onboarding";
import { isClerkConfigured } from "@/lib/clerk-config";
import { workspaceFor } from "@/lib/project-organizations";

export const metadata: Metadata = { title: "Welcome to Marrai" };

export default async function OnboardingPage() {
  const publicOrg = publicWorkspaceOrgId();
  if (publicOrg) redirect(`/workspace/${publicOrg}`);

  if (!isClerkConfigured()) notFound();
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const current = await workspaceFor(userId);
  if (current) redirect(`/workspace/${current}`);
  const user = await (await clerkClient()).users.getUser(userId);
  return (
    <Onboarding
      name={user.fullName ?? ""}
      email={user.primaryEmailAddress?.emailAddress ?? ""}
    />
  );
}
