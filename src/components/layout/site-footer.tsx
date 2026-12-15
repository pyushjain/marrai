"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { usePrefersReducedMotion } from "@/lib/use-prefers-reduced-motion";
import { brandAssets } from "@/constants/homepage-copy";

const footerEase = [0.16, 1, 0.3, 1] as const;

export function SiteFooter() {
  const shouldReduceMotion = usePrefersReducedMotion();

  return (
    <footer
      id="contact"
      className="dark overflow-hidden bg-background text-foreground"
    >
      <div className="mx-auto w-full max-w-7xl px-5 pb-6 pt-20 sm:px-12 sm:pt-28 lg:px-8 lg:pb-10">
        <div className="pt-14 sm:pt-24 lg:pt-20">
          <motion.div
            initial={{
              opacity: shouldReduceMotion ? 1 : 0.45,
              y: shouldReduceMotion ? 0 : "42%",
            }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{
              delay: shouldReduceMotion ? 0 : 0.12,
              duration: shouldReduceMotion ? 0 : 0.9,
              ease: footerEase,
            }}
            className="w-full overflow-hidden"
            aria-label="marrai"
          >
            <Image
              src={brandAssets.wordMarkLight}
              alt="marrai"
              width={1600}
              height={360}
              className="block h-auto w-full select-none"
              priority
            />
          </motion.div>
        </div>
      </div>
    </footer>
  );
}
