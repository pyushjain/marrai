import Link from "next/link";

import { Button } from "@/components/ui/button";
import { MarketingContainer } from "@/components/marketing/primitives/marketing-container";
import { MarketingSection } from "@/components/marketing/primitives/marketing-section";
import type { ProjectEntryAction } from "@/constants/nav";

export function CtaSection({ projectAction }: { projectAction: ProjectEntryAction }) {
  return (
    <MarketingSection
      spacing="none"
      className="dark bg-background text-foreground"
      aria-labelledby="cta-heading"
    >
      <MarketingContainer
        size="full"
        className="flex min-h-[38rem] flex-col items-center justify-center px-5 py-20 text-center sm:min-h-[48rem] sm:px-10 sm:py-28 lg:min-h-[44rem] lg:py-28"
      >
        <div className="mx-auto max-w-6xl">
          <h2
            id="cta-heading"
            className="mx-auto max-w-5xl text-balance text-[clamp(2.65rem,10.5vw,3.75rem)] font-bold leading-[1.08] text-foreground sm:text-[clamp(4rem,6.2vw,5.5rem)] lg:text-[clamp(3.75rem,4.6vw,5rem)]"
          >
            Find your next AI visibility opportunity
          </h2>

          <p className="mx-auto mt-6 max-w-3xl text-balance text-body leading-relaxed text-muted-foreground sm:mt-8 sm:text-body-lg">
            Start with a buyer question and see which brands and sources show up
            in the answer.
          </p>

          <Button
            asChild
            className="mt-8 h-11 rounded-lg px-5 font-normal sm:mt-10 sm:h-14 sm:px-8 sm:text-body-lg"
          >
            <Link href={projectAction.href}>{projectAction.label}</Link>
          </Button>
        </div>
      </MarketingContainer>
    </MarketingSection>
  );
}
