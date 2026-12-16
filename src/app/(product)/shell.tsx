"use client";
import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

export function ProductShell({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const segment = useSelectedLayoutSegment();
  if (segment === "workspace" || segment === "onboarding")
    return <main>{children}</main>;
  return (
    <div className="dark min-h-dvh bg-background text-foreground">
      {header}
      <main>{children}</main>
    </div>
  );
}
