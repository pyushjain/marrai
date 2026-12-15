import { ArrowLeft, Globe, Users } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { Project } from "@/lib/project";

export function WorkspaceOverview({ project }: { project: Project }) {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:px-8 sm:pt-20">
      <Button asChild variant="ghost" className="mb-5 -ml-2.5">
        <Link href="/onboarding">
          <ArrowLeft aria-hidden="true" /> Projects
        </Link>
      </Button>
      <h1 className="break-all text-h2 font-semibold tracking-tight sm:text-h1">
        {project.domain}
      </h1>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-7">
          <Globe className="mb-4 size-5 text-primary" aria-hidden="true" />
          <h2 className="text-h3 font-semibold">Website domain</h2>
          <p className="mt-2 break-all text-body text-muted-foreground">{project.domain}</p>
        </section>

        <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-7">
          <Users className="mb-4 size-5 text-primary" aria-hidden="true" />
          <h2 className="text-h3 font-semibold">Competitors</h2>
          {project.competitors.length ? (
            <ul className="mt-2 space-y-1.5 text-body text-muted-foreground">
              {project.competitors.map((competitor) => (
                <li key={competitor} className="break-all">{competitor}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body text-muted-foreground">No competitors added.</p>
          )}
        </section>
      </div>
    </div>
  );
}
