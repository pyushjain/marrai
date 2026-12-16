import { ProductShell } from "./shell";
import { ClerkProvider, Show, UserButton } from "@clerk/nextjs";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { marraiClerkAppearance } from "@/components/auth/clerk-appearance";
import { brandAssets } from "@/constants/homepage-copy";
import { isClerkConfigured } from "@/lib/clerk-config";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const configured = isClerkConfigured();
  const shell = (
    <ProductShell
      header={
        <header className="border-b border-border">
          <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
            <Link
              href="/"
              aria-label="Marrai home"
              className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Image
                src={brandAssets.logoPrimaryDark}
                alt=""
                width={178}
                height={50}
                className="h-10 w-auto"
              />
            </Link>

            {configured && (
              <Suspense fallback={null}>
                <Show when="signed-in">
                  <UserButton />
                </Show>
              </Suspense>
            )}
          </div>
        </header>
      }
    >
      {children}
    </ProductShell>
  );

  if (!configured) {
    return shell;
  }

  return (
    <ClerkProvider
      appearance={marraiClerkAppearance}
      localization={{
        signIn: { start: { title: "Sign in to Marrai" } },
        signUp: { start: { title: "Create your Marrai account" } },
      }}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/onboarding"
      signUpFallbackRedirectUrl="/onboarding"
      afterSignOutUrl="/"
    >
      {shell}
    </ClerkProvider>
  );
}
