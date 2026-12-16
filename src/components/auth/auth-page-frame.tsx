import { Suspense, type ReactNode } from "react";

const copy = {
  "sign-in": {
    title: "Back to your workspace.",
    description:
      "Continue tracking your organization’s visibility in AI search.",
    loading: "Loading sign in…",
  },
  "sign-up": {
    title: "Meet your search team.",
    description:
      "Use your work email to find your organization or create its workspace.",
    loading: "Loading sign up…",
  },
} as const;

export function AuthPageFrame({
  mode,
  children,
}: {
  mode: keyof typeof copy;
  children: ReactNode;
}) {
  const content = copy[mode];

  return (
    <div className="relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--primary)_9%,transparent),transparent_65%)]"
      />
      <div className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl items-center px-4 py-10 sm:px-8 sm:py-14 lg:grid-cols-[minmax(0,1fr)_28rem] lg:gap-16">
        <div className="relative isolate hidden py-16 lg:block">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -left-12 -z-10 overflow-hidden [mask-image:linear-gradient(to_right,black,transparent)]"
          >
            <div className="absolute left-0 top-1/2 size-72 -translate-x-1/3 -translate-y-1/2 rounded-full border border-primary/15" />
            <div className="absolute left-0 top-1/2 size-96 -translate-x-1/3 -translate-y-1/2 rounded-full border border-primary/10" />
            <div className="absolute left-0 top-1/2 size-[30rem] -translate-x-1/3 -translate-y-1/2 rounded-full border border-primary/10" />
          </div>
          <p className="max-w-lg text-balance text-display font-bold leading-[1.04] tracking-tight">
            {content.title}
          </p>
          <p className="mt-5 max-w-sm text-pretty text-body-lg text-muted-foreground">
            {content.description}
          </p>
        </div>

        <div className="mx-auto w-full min-w-0 max-w-md">
          <Suspense
            fallback={
              <p
                role="status"
                className="py-10 text-center text-body text-muted-foreground"
              >
                {content.loading}
              </p>
            }
          >
            {children}
          </Suspense>
        </div>
      </div>
    </div>
  );
}
