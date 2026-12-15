import { auth } from "@clerk/nextjs/server";
import { ArrowRight, Globe } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ProjectForm } from "@/components/onboarding/project-form";
import { isClerkConfigured } from "@/lib/clerk-config";
import { listProjectOrganizations } from "@/lib/project-organizations";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Projects" };

export default async function OnboardingPage() {
  if (!isClerkConfigured()) {
    notFound();
  }

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const projects = await listProjectOrganizations(userId).catch(() => null);

  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:px-8 sm:pt-20">
      <h1 className="text-h2 font-semibold tracking-tight sm:text-h1">Set up your project</h1>
      <p className="mt-3 max-w-2xl text-body text-muted-foreground sm:text-body-lg">
        Add your website and up to three competitors to get started.
      </p>

      <div
        className={cn(
          "mt-8 grid items-start gap-5 sm:mt-10",
          projects?.length ? "md:grid-cols-[1.2fr_1fr]" : "max-w-2xl",
        )}
      >
        <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-7">
          <Globe className="mb-4 size-5 text-primary" aria-hidden="true" />
          <h2 className="text-h3 font-semibold">Use your domain</h2>
          <ProjectForm />
        </section>

        {projects === null && (
          <p role="status" className="text-small text-muted-foreground">
            Your saved projects couldn’t be loaded.
          </p>
        )}
        {projects && projects.length > 0 && (
          <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-7">
            <h2 className="text-h3 font-semibold">Your projects</h2>
            <ul className="mt-3 divide-y divide-border">
              {projects.map((project) => (
                <li key={project.id}>
                  <Link
                    href={`/workspace/${project.id}`}
                    className="flex items-center justify-between gap-3 rounded py-3 text-body hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="break-all">{project.name}</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
