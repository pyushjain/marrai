import { OnboardingPreview } from "@/components/onboarding/onboarding";
export const metadata = {
  title: "Onboarding preview",
  robots: { index: false, follow: false },
};
export default function PreviewPage() {
  return (
    <main>
      <OnboardingPreview />
    </main>
  );
}
