import { publicWorkspaceOrgId } from "@/lib/public-workspace";
import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

import { AuthPageFrame } from "@/components/auth/auth-page-frame";
import { isClerkConfigured } from "@/lib/clerk-config";

export default function SignInPage() {
  const publicOrg = publicWorkspaceOrgId();
  if (publicOrg) redirect(`/workspace/${publicOrg}`);

  if (!isClerkConfigured()) {
    redirect("/");
  }

  return (
    <AuthPageFrame mode="sign-in">
      <SignIn />
    </AuthPageFrame>
  );
}
