"use client";

import { useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

import { brandAssets, siteCopy } from "@/constants/homepage-copy";
import { primaryNavItems } from "@/constants/nav";

const navEase = [0.16, 1, 0.3, 1] as const;

type MobileNavProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function MobileNav({ open, onOpenChange }: MobileNavProps) {
  const reduceMotion = useReducedMotion();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeMenu, open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="dark fixed inset-0 z-50 flex min-h-dvh flex-col bg-background text-foreground lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          initial={{ opacity: 0, y: reduceMotion ? 0 : -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : -8 }}
          transition={{ duration: reduceMotion ? 0 : 0.2, ease: navEase }}
        >
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5 sm:h-20 sm:px-8">
            <Link
              href="/"
              aria-label={siteCopy.brandName}
              className="inline-flex items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={closeMenu}
            >
              <Image
                src={brandAssets.iconMarkDark}
                alt=""
                width={72}
                height={72}
                className="size-8 sm:size-10"
              />
            </Link>
            <button
              ref={closeButtonRef}
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label="Close menu"
              onClick={closeMenu}
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          <motion.nav
            className="min-h-0 flex-1 divide-y divide-border overflow-y-auto"
            aria-label="Mobile"
            initial="hidden"
            animate="show"
            variants={{
              show: {
                transition: {
                  staggerChildren: reduceMotion ? 0 : 0.035,
                  delayChildren: reduceMotion ? 0 : 0.04,
                },
              },
            }}
          >
            {primaryNavItems.map((item) => (
              <motion.div
                key={item.href}
                variants={{
                  hidden: { opacity: 0, y: reduceMotion ? 0 : 8 },
                  show: { opacity: 1, y: 0 },
                }}
                transition={{ duration: reduceMotion ? 0 : 0.16, ease: navEase }}
              >
                <Link
                  href={item.href}
                  className="flex h-18 items-center px-5 text-h3 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 sm:h-22 sm:px-8 sm:text-h2"
                  onClick={closeMenu}
                >
                  {item.label}
                </Link>
              </motion.div>
            ))}
          </motion.nav>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
