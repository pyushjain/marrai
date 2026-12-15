import type {
  Entry,
  Project,
  SignalReport,
  Visibility,
} from "@marrai/contracts";
import { question } from "@marrai/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.ts";
import type { Scope } from "../routes.ts";
import { handlers, submit } from "../jobs.ts";
import { ApiError } from "../errors.ts";
import { SearchConsoleCsvProvider } from "../providers/rankings.ts";
import { AzureSearchVisibilityProvider } from "../providers/visibility.ts";
import { keyOf, rid } from "./routes.ts";
import { hash } from "./learning.ts";
import type { ImportSnapshot } from "@marrai/contracts";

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

const owns = (host: string, d: string) => host === d || host.endsWith("." + d);
export function reports(
  p: Project,
  records: Entry<Visibility>[],
): SignalReport[] {
  const groups = Map.groupBy(records, (r) =>
    JSON.stringify([r.body.provider, r.body.model, r.origin]),
  );
  return [...groups.values()]
    .filter((rows) => rows[0].body.provider)
    .map((rows) => {
      const samples = rows
        .filter((r) => r.status === "completed")
        .sort(
          (a, b) =>
            new Date(a.observed_at).getTime() -
            new Date(b.observed_at).getTime(),
        );
      const n = samples.length,
        rec = samples.filter((r) => r.body.recommended !== null);
      const cites = new Map<string, SignalReport["citations"][number]>(),
        last = new Map<string, Entry<Visibility>>(),
        changes: SignalReport["changes"] = [],
        days = new Map<
          string,
          { at: string; mentions: number; responses: number }
        >();
      for (const r of samples) {
        for (const source of r.body.citations) {
          const c = cites.get(source.url) ?? {
            source,
            count: 0,
            firstParty: owns(source.domain, p.domain),
            recordIds: [],
          };
          c.count++;
          c.recordIds.push(r.id);
          cites.set(source.url, c);
        }
        const prev = last.get(r.body.promptId);
        if (prev) {
          const a = new Set(prev.body.citations.map((c) => c.url)),
            b = new Set(r.body.citations.map((c) => c.url));
          changes.push({
            prompt: r.body.prompt,
            id: r.id,
            previousId: prev.id,
            gained: [...b].filter((u) => !a.has(u)),
            lost: [...a].filter((u) => !b.has(u)),
          });
        }
        last.set(r.body.promptId, r);
        const day = new Date(r.observed_at).toISOString().slice(0, 10);
        const d = days.get(day) ?? { at: day, mentions: 0, responses: 0 };
        d.responses++;
        if (r.body.counts[p.domain] > 0) d.mentions++;
        days.set(day, d);
      }
      const total = samples.reduce(
        (a, r) => a + Object.values(r.body.counts).reduce((a, b) => a + b, 0),
        0,
      );
      return {
        provider: rows[0].body.provider,
        model: rows[0].body.model,
        origin: rows[0].origin,
        n,
        attempted: rows.length,
        from: new Date(
          samples[0]?.observed_at ?? rows[0].observed_at,
        ).toISOString(),
        to: new Date(
          samples.at(-1)?.observed_at ?? rows[0].observed_at,
        ).toISOString(),
        visibility: n
          ? samples.filter((r) => r.body.counts[p.domain] > 0).length / n
          : null,
        recommendation: rec.length
          ? rec.filter((r) => r.body.recommended).length / rec.length
          : null,
        eligibleRecommendations: rec.length,
        gaps: samples
          .filter(
            (r) => !r.body.citations.some((c) => owns(c.domain, p.domain)),
          )
          .flatMap((r) =>
            r.body.citations
              .filter((c) => p.competitors.some((d) => owns(c.domain, d)))
              .map((c) => ({
                domain: c.domain,
                prompt: r.body.prompt,
                recordId: r.id,
                url: c.original,
              })),
          )
          .slice(-25)
          .reverse(),
        competitors: [p.domain, ...p.competitors].map((domain) => {
          const mentions = samples.reduce(
            (a, r) => a + (r.body.counts[domain] ?? 0),
            0,
          );
          return {
            domain,
            mentions,
            share: total ? mentions / total : null,
            citedResponses: samples.filter((r) =>
              r.body.citations.some((c) => owns(c.domain, domain)),
            ).length,
          };
        }),
        citations: [...cites.values()].sort((a, b) => b.count - a.count),
        changes: changes.reverse(),
        trend: [...days.values()],
      };
    });
}
const root = "/v1/projects/:org";
export function signalRoutes(app: FastifyInstance, scope: Scope) {
  handlers.visibility = async (s, p) =>
    new AzureSearchVisibilityProvider().sample(
      s.project,
      z.uuid().parse(p.promptId),
      question.parse(p.prompt),
    );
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
  app.get(root + "/prompts", async (r) => (await scope(r)).list("prompt", 50));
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
            "select count(*)::int as n from marrai.records where project_id=$1 and kind='prompt' and status='active'",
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
      { promptId } = z.strictObject({ promptId: z.uuid() }).parse(r.body);
    const p = await s.get("prompt", promptId);
    if (p.status !== "active")
      throw new ApiError(409, "archived", "Select an active prompt.");
    return submit(
      s,
      "visibility",
      p.title,
      {
        promptId,
        prompt: p.title,
        provider: "Azure Responses web search",
        model: config.AZURE_SEARCH_DEPLOYMENT ?? "unconfigured",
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
      return reports(s.project, await s.list<Visibility>("visibility", 200));
    });
}
