import { createHash } from "node:crypto";
import type { SourceUrl, SourceType, TrackedBrand } from "@marrai/contracts";
import { loadDataset, platformForEngine } from "./dataset.ts";
import {
  normalizeCitation,
  occurrences,
  sourceType,
} from "../visibility/normalize.ts";

// A fixed rehearsal window, not a generator that shifts or replaces history on each run.
export const monthKey = "attio-crm-month-2026-12-v1";
export const monthStart = Date.UTC(2026, 10, 17);
type Dataset = Awaited<ReturnType<typeof loadDataset>>;
export function random(seed: string) {
  let state = createHash("sha256").update(seed).digest().readUInt32LE();
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
function shuffled<T>(list: readonly T[], rng: () => number) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
const criteria: Record<string, string> = {
  BP1: "pipeline visibility, onboarding effort and reporting",
  BP2: "contact ownership, reminders and export options",
  BP3: "workflow fit and the cost of adding seats",
  BP4: "how quickly a team can set up and maintain its pipeline",
  BU1: "setup time and predictable per-seat costs",
  BU2: "team permissions, handoffs and forecast reporting",
  BU3: "mobile contact notes and lead follow-up for agents",
  BU4: "entry-plan limits and the cost of the first upgrade",
  BU5: "donor relationships and volunteer access",
  BU6: "email logging and contact sync from Gmail",
  BU7: "mobile usability and offline access for field reps",
  BU8: "account relationships and multistage deal tracking",
  IN1: "how a contact advances from lead to opportunity",
  IN2: "which daily workflows a CRM needs to support",
  IN3: "how often follow-ups are missed with the current system",
  IN4: "seat pricing, automation limits and onboarding fees",
  IN5: "sales pipeline ownership versus marketing campaign automation",
  IN6: "pipeline reporting and the handoff between sales reps",
  IN7: "field mapping, duplicate records and export formats",
  IN8: "record ownership, permissions and consistent pipeline stages",
};

export function generateMonth(dataset: Dataset, brands: TrackedBrand[]) {
  const pages = new Map<string, SourceUrl>();
  for (const { body } of dataset.rows)
    for (const link of body.links) {
      const c = normalizeCitation(link.url);
      if (c) pages.set(c.url, c);
    }
  // The source cohort has no reference sites. These are reference examples in
  // simulated responses only; no new citation is attributed to a real capture.
  for (const topic of [
    "Customer_relationship_management",
    "Sales_process",
    "Marketing_automation",
    "Contact_manager",
    "Sales_force_management_system",
  ]) {
    const c = normalizeCitation(`https://en.wikipedia.org/wiki/${topic}`)!;
    pages.set(c.url, c);
  }
  const byType = Map.groupBy([...pages.values()], (c) =>
    sourceType(c.domain, brands),
  );
  for (const k of [
    "first_party",
    "competitor",
    "community",
    "reference",
    "other",
  ] as const)
    if (!byType.get(k)?.length) throw Error(`Missing ${k} citation pool`);
  const examples = Map.groupBy(
    dataset.rows.filter((r) => r.fact.judged),
    (r) => `${r.fact.promptId}:${r.fact.engine}`,
  );
  const promptPages = new Map(
    [...Map.groupBy(dataset.rows, (r) => r.fact.promptId)].map(([id, rows]) => [
      id,
      new Set(
        rows.flatMap((r) =>
          r.body.links.map((l) => normalizeCitation(l.url)?.url),
        ),
      ),
    ]),
  );
  const observedDates = new Set(dataset.rows.map((r) => r.fact.date));
  const result = [];
  for (let day = 0; day < 30; day++) {
    const dayStart = monthStart + day * 86400000,
      date = new Date(dayStart).toISOString().slice(0, 10);
    for (const engine of Object.keys(dataset.engines)) {
      const rng = random(`${monthKey}:${date}:${engine}`);
      const slots = 6 + Math.floor(rng() * 5);
      for (const [i, prompt] of shuffled(dataset.prompts, rng)
        .slice(0, slots)
        .entries()) {
        const pid = prompt.prompt_id;
        const group = examples.get(`${pid}:${engine}`)!;
        const sample = group[Math.floor(rng() * group.length)].fact;
        // Reuse the distribution of brands for this question/engine, not its answer text.
        const recommended = shuffled(sample.recommended, rng).slice(0, 5);
        const mentioned = shuffled(
          sample.named.filter(
            (k) => !recommended.includes(k) && !sample.recommended.includes(k),
          ),
          rng,
        ).slice(0, 3);
        const focus = criteria[pid.split("-")[1]],
          info = prompt.prompt_type === "informational";
        if (!focus) throw Error(`Missing prompt scenario: ${pid}`);
        const prose = [
          info
            ? `Start with ${focus}. Write down what you need before comparing software.`
            : `For this shortlist, compare ${focus}. Try each option with the same sample contacts and deals.`,
        ];
        if (recommended.length)
          prose.push(
            "Options to try:",
            ...recommended.map((k, n) => `${n + 1}. ${dataset.byBrand[k]}`),
          );
        if (mentioned.length)
          prose.push(
            `Also mentioned for comparison: ${mentioned.map((k) => dataset.byBrand[k]).join(", ")}.`,
          );
        if (!recommended.length && !mentioned.length)
          prose.push(
            "Map the workflow first, then test it on a small set of records before selecting a vendor.",
          );
        const text = prose.join("\n");
        const counts = Object.fromEntries(
          brands.map((b) => [
            b.domain,
            occurrences(text, [b.domain, b.domain.split(".")[0], b.name]),
          ]),
        );
        const cited = new Map<string, SourceUrl>();
        function add(type: SourceType, probability: number) {
          if (rng() >= probability) return;
          const pool = byType.get(type)!;
          const available = pool.filter((c) => !cited.has(c.url));
          if (!available.length) return;
          // Prefer pages actually seen for this question and, for vendor
          // sources, a vendor mentioned in this particular simulated response.
          const relevant = available.filter((c) =>
            promptPages.get(pid)?.has(c.url),
          );
          const candidates =
            relevant.length && rng() < 0.8 ? relevant : available;
          const namedVendor =
            type === "competitor"
              ? candidates.filter((c) =>
                  brands.some(
                    (b) =>
                      counts[b.domain] > 0 &&
                      (c.domain === b.domain ||
                        c.domain.endsWith("." + b.domain)),
                  ),
                )
              : [];
          const choices =
            namedVendor.length && rng() < 0.8 ? namedVendor : candidates;
          const pick = choices[Math.floor(rng() * choices.length)];
          cited.set(pick.url, pick);
        }
        // Intent and engine affect the mix: buying prompts lean toward vendor
        // pages and discussions; informational prompts lean toward reference pages.
        add(
          "first_party",
          counts["attio.com"] ? (engine === "chatgpt" ? 0.9 : 0.55) : 0.08,
        );
        add("competitor", info ? 0.53 : 0.92);
        add("competitor", info ? 0.16 : 0.51);
        add("community", info ? 0.58 : 0.81);
        add("reference", info ? 0.89 : 0.36);
        add("other", engine === "perplexity" ? 0.84 : 0.38);
        // On measured dates the US cohort is already complete; use a separate
        // simulated market rather than duplicating any prompt/engine/day observation.
        const country = observedDates.has(date) || rng() < 0.27 ? "IN" : "US";
        const at = new Date(
          dayStart +
            (i * 6 + Object.keys(dataset.engines).indexOf(engine)) * 60_000,
        ).toISOString();
        const platform = platformForEngine(engine),
          citations = [...cited.values()];
        result.push({
          key: `${monthKey}:${date}:${engine}:${pid}:${country}`,
          promptKey: pid,
          body: {
            prompt: prompt.prompt,
            provider: "Marrai simulation",
            model: "CRM panel v1",
            at,
            text,
            counts,
            citations,
            recommended: recommended.includes("attio"),
            capture: { platform, country, citationsObserved: true },
            summary: `Simulated ${dataset.engines[engine]} response (${country}): ${prompt.prompt} Attio ${counts["attio.com"] ? "named" : "absent"}; ${citations.length} cited sources.`,
          },
        });
      }
    }
  }
  return result;
}
