import { auth } from "@clerk/nextjs/server"

import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { AiDiscoverySection } from "@/components/marketing/homepage/ai-discovery-section"
import { CtaSection } from "@/components/marketing/homepage/cta-section"
import { FaqSection } from "@/components/marketing/homepage/faq-section"
import { HeroSection } from "@/components/marketing/homepage/hero-section"
import { ScrollFeatureSection } from "@/components/marketing/homepage/scroll-feature-section"
import { TrackingFeatureSection } from "@/components/marketing/homepage/tracking-feature-section"
import type { ProjectEntryAction } from "@/constants/nav"
import { isClerkConfigured } from "@/lib/clerk-config"

import { publicWorkspaceOrgId } from "@/lib/public-workspace"

export default async function HomePage() {
  const publicOrg = publicWorkspaceOrgId()
  const signedIn = Boolean(publicOrg) || (isClerkConfigured() && (await auth()).isAuthenticated)
  const projectAction: ProjectEntryAction = signedIn
    ? { href: publicOrg ? `/workspace/${publicOrg}` : "/onboarding", label: "Go to Dashboard" }
    : { href: "/sign-up", label: "Get Started" }

  return (
    <>
      <SiteHeader signedIn={signedIn} projectAction={projectAction} />
      <main className="flex-1">
        <HeroSection projectAction={projectAction} />
        <AiDiscoverySection />
        <ScrollFeatureSection />
        <TrackingFeatureSection />
        <CtaSection projectAction={projectAction} />
        <FaqSection />
      </main>
      <SiteFooter />
    </>
  )
}
