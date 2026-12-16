"use client";

import { useState } from "react";
import {
  Archive,
  ChevronDown,
  MessageSquareText,
  Play,
  Plus,
} from "lucide-react";
import {
  visibilityPlatforms,
  type Snapshot,
  type VisibilityPlatform,
} from "@marrai/contracts";
import { Button } from "@/components/ui/button";
import { AnalyticsDashboard, type LoadAnalytics } from "./analytics";
import { input, type Act } from "./learning";
import { SearchConsoleImports } from "./intelligence";

export function VisibilityScreen({
  s,
  act,
  preview,
  load,
  inspect,
}: {
  s: Snapshot;
  act: Act;
  preview: boolean;
  load?: LoadAnalytics;
  inspect: (id: string) => void;
}) {
  return (
    <AnalyticsDashboard
      s={s}
      load={load}
      inspect={inspect}
      mode="visibility"
      promptManager={<PromptManager s={s} act={act} preview={preview} />}
    />
  );
}

function PromptManager({
  s,
  act,
  preview,
}: {
  s: Snapshot;
  act: Act;
  preview: boolean;
}) {
  const [platform, setPlatform] = useState<VisibilityPlatform>("chatgpt");
  const [country, setCountry] = useState("US");
  const [archived, setArchived] = useState(false);
  const active = s.prompts.filter((p) => p.status === "active");
  const rows = s.prompts.filter((p) => archived || p.status === "active");
  const market = visibilityPlatforms[platform].localized ? country : undefined;
  const unavailable =
    s.capabilities.find((p) => p.provider === "brightdata")?.status ===
    "not_configured";
  return (
    <div className="space-y-5">
      <section className="analytics-card">
        <div className="analytics-card-head">
          <div>
            <h3>Tracked prompts</h3>
            <p>The questions your customers ask AI about your category</p>
          </div>
          <span className="analytics-count">{active.length} / 5 active</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-y bg-[#fafbfc] px-5 py-3">
          <div className="flex flex-wrap gap-2">
            <label className="analytics-filter">
              <span className="sr-only">Capture platform</span>
              <select
                aria-label="Capture platform"
                value={platform}
                onChange={(e) =>
                  setPlatform(e.target.value as VisibilityPlatform)
                }
              >
                {Object.entries(visibilityPlatforms).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={12} />
            </label>
            {visibilityPlatforms[platform].localized ? (
              <label className="analytics-filter">
                <span className="sr-only">Capture country</span>
                <select
                  aria-label="Capture country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  {[
                    ["US", "United States"],
                    ["IN", "India"],
                    ["GB", "United Kingdom"],
                    ["CA", "Canada"],
                    ["AU", "Australia"],
                    ["DE", "Germany"],
                  ].map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={12} />
              </label>
            ) : (
              <span className="self-center text-xs text-muted-foreground">
                Provider default market
              </span>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>
        {!preview && !s.project.demo && unavailable && (
          <p className="mx-5 mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Connect Bright Data on the server to start capturing live answers.
          </p>
        )}
        {preview && (
          <p className="px-5 pt-4 text-xs text-muted-foreground">
            Example prompts from a fictional workspace. Open your workspace to
            add prompts and capture live answers.
          </p>
        )}
        {!preview && active.length < 5 && (
          <form
            className="flex flex-wrap gap-2 px-5 pt-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              if (
                await act("/prompts", {
                  prompt: new FormData(form).get("prompt"),
                })
              )
                form.reset();
            }}
          >
            <input
              className={`${input} min-w-0 flex-1`}
              name="prompt"
              aria-label="New tracked prompt"
              placeholder="Which tools would you recommend for…?"
              required
              minLength={3}
              maxLength={1000}
            />
            <Button type="submit" size="sm">
              <Plus size={14} />
              Add prompt
            </Button>
          </form>
        )}
        <ul className="divide-y px-5">
          {rows.map((p) => {
            const pending = s.visibility.some(
              (r) =>
                r.body.promptId === p.id &&
                ["queued", "running"].includes(r.status) &&
                "platform" in r.body &&
                r.body.platform === platform &&
                ("country" in r.body ? r.body.country : undefined) === market,
            );
            const stats = s.analytics?.prompts.find((r) => r.id === p.id);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border text-muted-foreground">
                  <MessageSquareText size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{p.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {p.status === "archived"
                      ? "Archived"
                      : stats
                        ? `${stats.answers} answers in the last 30 days`
                        : "Ready to capture"}
                  </p>
                </div>
                {!preview && p.status === "active" && (
                  <div className="flex gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending || s.project.demo || unavailable}
                      onClick={() =>
                        void act("/visibility/run", {
                          promptId: p.id,
                          platform,
                          country: market,
                        })
                      }
                    >
                      <Play size={12} />
                      {pending ? "Capturing…" : "Run capture"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Archive prompt: ${p.title}`}
                      onClick={() =>
                        void act(
                          `/prompts/${p.id}`,
                          { status: "archived" },
                          "PATCH",
                        )
                      }
                    >
                      <Archive size={14} />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!rows.length && (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            Add your first customer question to start tracking visibility.
          </p>
        )}
      </section>
      {!preview && (
        <details className="analytics-card p-5">
          <summary className="text-sm">Search Console imports</summary>
          <div className="mt-4">
            <SearchConsoleImports s={s} act={act} />
          </div>
        </details>
      )}
    </div>
  );
}
