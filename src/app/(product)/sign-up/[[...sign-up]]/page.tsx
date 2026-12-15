import { SignUp } from "@clerk/nextjs";
import { redirect } from "next/navigation";

import { AuthPageFrame } from "@/components/auth/auth-page-frame";
import { isClerkConfigured } from "@/lib/clerk-config";

export default function SignUpPage() {
  if (!isClerkConfigured()) {
    redirect("/");
  }

  return (
    <AuthPageFrame mode="sign-up">
      <SignUp />
    </AuthPageFrame>
  );
}
