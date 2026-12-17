import { publicWorkspaceOrgId } from "@/lib/public-workspace";
import { redirect } from "next/navigation";
import { OnboardingPreview } from "@/components/onboarding/onboarding";
export const metadata = {
  title: "Onboarding preview",
  robots: { index: false, follow: false },
};
export default function PreviewPage() {
  const publicOrg = publicWorkspaceOrgId();
  if (publicOrg) redirect(`/workspace/${publicOrg}`);

  return (
    <main>
      <OnboardingPreview />
    </main>
  );
}
