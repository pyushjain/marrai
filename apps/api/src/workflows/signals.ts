import {
  question,
  visibilityPlatforms,
  type Entry,
  type ImportSnapshot,
  type Visibility,
} from "@marrai/contracts";
import { reports, visibilityReportLimit } from "./reports.ts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.ts";
import type { Scope } from "../routes.ts";
import { handlers, submit } from "../jobs.ts";
import { ApiError } from "../errors.ts";
import { SearchConsoleCsvProvider } from "../providers/rankings.ts";
import { AzureSearchVisibilityProvider } from "../providers/visibility.ts";
import {
  brightDataProvider,
  captureVisibility,
  countryCode,
  platformKey,
  snapshotKey,
} from "../providers/brightdata.ts";
import { keyOf, rid } from "./routes.ts";
import { hash } from "./learning.ts";
import { analytics, listPrompts } from "../visibility/repository.ts";
export { reports };

// Only compare the same query on two explicitly dated observations. Undated exports have unknown windows.
export function keywordChanges(imports: Entry<ImportSnapshot>[]) {
  const byQuery = new Map<
    string,
    Map<string, { position: number; id: string }>
  >();
  for (const r of imports) {
    for (const v of r.body.rows) {
      if (!v.date || !v.query || !v.impressions) continue;
      const dates = byQuery.get(v.query) ?? new Map();
      if (!dates.has(v.date))
        dates.set(v.date, { position: v.position, id: r.id });
      byQuery.set(v.query, dates);
    }
  }
  return [...byQuery]
    .flatMap(([query, map]) => {
      const [a, b] = [...map.keys()].sort().reverse();
      return b
        ? [
            {
              query,
              date: a,
              previousDate: b,
              position: map.get(a)!.position,
              previousPosition: map.get(b)!.position,
              sourceId: map.get(a)!.id,
              previousSourceId: map.get(b)!.id,
            },
          ]
        : [];
    })
    .slice(0, 100);
}

const root = "/v1/projects/:org";
export function signalRoutes(app: FastifyInstance, scope: Scope) {
  app.get(root + "/visibility/analytics", async (r) => {
    const s = await scope(r);
    const query = z
      .strictObject({
        days: z.coerce
          .number()
          .pipe(z.union([z.literal(7), z.literal(30), z.literal(90)]))
          .default(30),
        platform: z.string().min(1).max(120).optional(),
        country: z
          .string()
          .regex(/^(?:[A-Z]{2}|default)$/)
          .optional(),
        promptId: z.uuid().optional(),
        origin: z
          .enum(["live", "imported", "synthetic"])
          .default(s.project.demo ? "synthetic" : "live"),
      })
      .parse(r.query);
    return analytics(s.db, s.project, query);
  });
  handlers.visibility = async (s, p, job) => {
    const promptId = z.uuid().parse(p.promptId);
    const prompt = question.parse(p.prompt);
    if (p.provider === "Azure Responses web search")
      return new AzureSearchVisibilityProvider().sample(
        s.project,
        promptId,
        prompt,
      );
    return captureVisibility(
      {
        prompt,
        platform: platformKey.parse(p.platform),
        country: countryCode.optional().parse(p.country),
      },
      s.project,
      promptId,
      snapshotKey.optional().parse(p.snapshotId),
      Boolean(p.brightDataReservedAt),
      {
        reserveCapture: job.reserveCapture,
        checkpoint: (snapshotId) => job.checkpoint({ snapshotId }),
      },
    );
  };
  app.post(root + "/keywords/import", async (r) => {
    const s = await scope(r),
      { csv } = z.strictObject({ csv: z.string().max(400000) }).parse(r.body);
    const b = new SearchConsoleCsvProvider().parse(csv);
    return s.add({
      kind: "keywords",
      title: "Search Console import",
      body: b,
      provider: "Google Search Console CSV",
      origin: "imported",
      key: hash(b.rows),
    });
  });
  app.get(root + "/keywords", async (r) =>
    (await scope(r)).list("keywords", 8),
  );
  app.get(root + "/prompts", async (r) => {
    const s = await scope(r);
    return listPrompts(s.db, s.project);
  });
  app.post(root + "/prompts", async (r) => {
    const s = await scope(r),
      { prompt } = z.strictObject({ prompt: question }).parse(r.body);
    return s.atomic(async (tx) => {
      await tx.db.query(
        "select id from marrai.projects where id=$1 for update",
        [s.project.id],
      );
      if (
        (
          await tx.db.query(
            "select count(*)::int as n from marrai.tracked_prompts where project_id=$1 and status='active'",
            [s.project.id],
          )
        ).rows[0].n >= 5
      )
        throw new ApiError(
          400,
          "prompt_limit",
          "Archive a prompt first; five active prompts per workspace.",
        );
      return tx.add({
        kind: "prompt",
        title: prompt,
        status: "active",
        body: { prompt },
        key: keyOf(r),
      });
    });
  });
  app.patch(root + "/prompts/:id", async (r) => {
    const s = await scope(r),
      p = await s.get("prompt", rid(r));
    z.strictObject({ status: z.literal("archived") }).parse(r.body);
    return s.update(p.id, "archived", p.body);
  });
  app.post(root + "/visibility/run", async (r) => {
    const s = await scope(r),
      { promptId, platform, country } = z
        .strictObject({
          promptId: z.uuid(),
          platform: platformKey.default("chatgpt"),
          country: countryCode.optional(),
        })
        .parse(r.body);
    const p = await s.get("prompt", promptId);
    if (p.status !== "active")
      throw new ApiError(409, "archived", "Select an active prompt.");
    if (s.project.demo)
      throw new ApiError(
        409,
        "synthetic_workspace",
        "Open a live workspace to capture new answers.",
      );
    if (!config.BRIGHTDATA_API_TOKEN)
      throw new ApiError(
        503,
        "not_configured",
        "Configure BRIGHTDATA_API_TOKEN on the API to capture live answers.",
      );
    if (country && !visibilityPlatforms[platform].localized)
      throw new ApiError(
        400,
        "unsupported_market",
        "This platform uses the provider's default market.",
      );
    return submit(
      s,
      "visibility",
      p.title,
      {
        promptId,
        prompt: p.title,
        provider: brightDataProvider,
        platform,
        country: visibilityPlatforms[platform].localized
          ? (country ?? "US")
          : undefined,
        model: "Web interface",
      },
      keyOf(r),
    );
  });
  app.get(root + "/visibility", async (r) =>
    (await scope(r)).list("visibility", 50),
  );
  for (const path of ["overview", "citations", "competitors"])
    app.get(root + "/" + path, async (r) => {
      const s = await scope(r);
      return reports(
        s.project,
        await s.list<Visibility>("visibility", visibilityReportLimit),
      );
    });
}
