"use client";

import { useId, useRef } from "react";
import { motion, useInView } from "framer-motion";
import { usePrefersReducedMotion } from "@/lib/use-prefers-reduced-motion";

const graphEase = [0.16, 1, 0.3, 1] as const;
const growthPath = "M72 220 C226 183 380 135 534 50";
const fillPath = `${growthPath} V220 Z`;
const gridLines = [
  { label: "1×", y: 220 },
  { label: "1.5×", y: 152 },
  { label: "2×", y: 84 },
];

export function AiDiscoveryVisual() {
  const visualRef = useRef<HTMLElement>(null);
  const captionId = useId();
  const fillId = useId();
  const shouldReduceMotion = usePrefersReducedMotion();
  const isInView = useInView(visualRef, { once: true, amount: 0.4 });
  const showGrowth = shouldReduceMotion || isInView;

  return (
    <figure
      ref={visualRef}
      aria-labelledby={captionId}
      className="overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-6"
    >
      <figcaption
        id={captionId}
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
      >
        <span className="text-body font-semibold">
          ChatGPT weekly user growth
        </span>
      </figcaption>

      <svg
        className="mt-4 w-full text-primary"
        viewBox="0 0 580 265"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={fillId}
            x1="0"
            y1="50"
            x2="0"
            y2="220"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="currentColor" stopOpacity="0.34" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <g className="text-muted-foreground" fontSize="22" fill="currentColor">
          {gridLines.map(({ label, y }) => (
            <g key={label}>
              <line
                x1="72"
                x2="534"
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.25"
                strokeDasharray={y === 220 ? undefined : "5 6"}
              />
              <text x="54" y={y} textAnchor="end" dominantBaseline="middle">
                {label}
              </text>
            </g>
          ))}
          <text x="72" y="256">
            Start
          </text>
          <text x="534" y="256" textAnchor="end">
            One year later
          </text>
        </g>

        <motion.path
          d={fillPath}
          fill={`url(#${fillId})`}
          initial={false}
          animate={{ opacity: showGrowth ? 1 : 0 }}
          transition={{
            duration: shouldReduceMotion ? 0 : 0.8,
            ease: graphEase,
          }}
        />
        <motion.path
          d={growthPath}
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: showGrowth ? 1 : 0 }}
          transition={{
            duration: shouldReduceMotion ? 0 : 1.2,
            ease: graphEase,
          }}
        />
        <motion.g
          initial={false}
          animate={{ opacity: showGrowth ? 1 : 0 }}
          transition={{
            duration: shouldReduceMotion ? 0 : 0.35,
            delay: shouldReduceMotion ? 0 : 0.65,
          }}
        >
          <circle cx="534" cy="50" r="14" fill="currentColor" opacity="0.18" />
          <circle cx="534" cy="50" r="6" fill="currentColor" />
          <text
            x="534"
            y="24"
            textAnchor="end"
            fill="currentColor"
            fontSize="25"
            fontWeight="700"
          >
            2.25×
          </text>
        </motion.g>
      </svg>
      <p className="sr-only">
        The curve illustrates 2.25 times growth over one year.
      </p>
    </figure>
  );
}
