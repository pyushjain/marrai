"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";

import { MobileNav } from "@/components/layout/mobile-nav";
import { Button } from "@/components/ui/button";
import { brandAssets, siteCopy } from "@/constants/homepage-copy";
import { primaryNavItems, type ProjectEntryAction } from "@/constants/nav";

export function SiteHeader({
  signedIn,
  projectAction,
}: {
  signedIn: boolean;
  projectAction: ProjectEntryAction;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <header className="dark relative z-40 border-b border-border bg-background text-foreground">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-5 sm:h-20 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={siteCopy.brandName}
          >
            <Image
              src={brandAssets.logoPrimaryDark}
              alt=""
              width={178}
              height={50}
              preload
              className="hidden h-12 w-auto lg:block"
            />
            <Image
              src={brandAssets.iconMarkDark}
              alt=""
              width={72}
              height={72}
              preload
              className="size-8 sm:size-10 lg:hidden"
            />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 lg:gap-4">
            <nav className="hidden items-center gap-2 lg:flex" aria-label="Primary">
              {primaryNavItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex h-11 items-center rounded-md px-4 text-body text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            {!signedIn && (
              <Button asChild variant="outline" className="h-11 px-2.5 sm:h-12 sm:px-4">
                <Link href="/sign-in">Sign in</Link>
              </Button>
            )}
            <Button asChild size="lg" className="h-11 rounded-lg px-3 sm:h-12 sm:px-6">
              <Link href={projectAction.href}>{projectAction.label}</Link>
            </Button>

            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
              aria-label="Open menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <MobileNav open={mobileOpen} onOpenChange={setMobileOpen} />
    </>
  );
}
