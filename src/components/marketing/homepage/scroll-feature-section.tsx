"use client"

import { useEffect, useRef, useState } from "react"
import { usePrefersReducedMotion } from "@/lib/use-prefers-reduced-motion"

import { ScrollFeatureVisual } from "@/components/marketing/visuals/scroll-feature-visual"

export function ScrollFeatureSection() {
  const sectionRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(1)
  const shouldReduceMotion = usePrefersReducedMotion()

  useEffect(() => {
    if (shouldReduceMotion) {
      return
    }

    const section = sectionRef.current
    const panel = panelRef.current

    if (!section || !panel) {
      return
    }

    let frame: number | null = null

    const updateProgress = () => {
      frame = null

      const sectionBounds = section.getBoundingClientRect()
      const scrollDistance = sectionBounds.height - panel.getBoundingClientRect().height
      const progress = scrollDistance > 0 ? -sectionBounds.top / scrollDistance : 1
      setProgress(Math.min(Math.max(progress, 0), 1))
    }

    const requestProgressUpdate = () => {
      if (frame === null) {
        frame = window.requestAnimationFrame(updateProgress)
      }
    }

    requestProgressUpdate()

    window.addEventListener("scroll", requestProgressUpdate, { passive: true })
    window.addEventListener("resize", requestProgressUpdate)

    return () => {
      window.removeEventListener("scroll", requestProgressUpdate)
      window.removeEventListener("resize", requestProgressUpdate)

      if (frame !== null) {
        window.cancelAnimationFrame(frame)
      }
    }
  }, [shouldReduceMotion])

  return (
    <section
      ref={sectionRef}
      aria-labelledby="future-of-search-heading"
      className="dark relative bg-background text-foreground motion-safe:after:block motion-safe:after:h-[60svh] sm:motion-safe:after:h-[75svh]"
    >
      <div
        ref={panelRef}
        className="grid min-h-[22rem] place-items-center px-5 py-16 sm:px-8 lg:px-10 motion-safe:sticky motion-safe:top-0 motion-safe:min-h-svh"
      >
        <ScrollFeatureVisual progress={shouldReduceMotion ? 1 : progress} />
      </div>
    </section>
  )
}
