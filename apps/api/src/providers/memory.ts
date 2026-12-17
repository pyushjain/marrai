import {
  HindsightClient,
  HindsightError,
} from "@vectorize-io/hindsight-client";
import { z } from "zod";
import {
  network,
  type BankLive,
  type Network,
  category,
  origin,
  type Project,
  type MemoryUnit,
  question,
} from "@marrai/contracts";
import { config } from "../config.ts";
import { ApiError } from "../errors.ts";
import { logger } from "../logger.ts";
import { configured, call } from "./status.ts";

export const experience = z.strictObject({
  sourceId: z.uuid(),
  text: z.string().min(1).max(6000),
  // Retain jobs queued by older releases can still be delivered as historical insights.
  category: z.preprocess(
    (value) => (value === "experiment_outcome" ? "learned_insight" : value),
    category,
  ),
  origin,
  at: z.iso.datetime(),
});
export type Experience = z.infer<typeof experience>;
export interface MemoryProvider {
  provision(p: Project): Promise<void>;
  retain(p: Project, e: Experience): Promise<object>;
  recall(p: Project, task: string): Promise<MemoryUnit[]>;
  reflect(p: Project, task: string): Promise<{ text: string }>;
}
export function bank(p: Pick<Project, "id" | "demo">) {
  return `${config.HINDSIGHT_BANK_PREFIX}-${p.demo ? "demo" : "project"}-${z.uuid().parse(p.id)}`;
}
// The SDK adds the API path itself. Accept the service root or a versioned URL.
const baseUrl = (config.HINDSIGHT_API_URL ?? "")
  .replace(/\/+$/, "")
  .replace(/\/v1(?:\/default)?$/, "");
const client = () =>
  new HindsightClient({
    baseUrl,
    apiKey: config.HINDSIGHT_API_KEY,
    maxAttempts: 2,
    userAgent: "marrai/0.1",
  });

function callMemory<T>(operation: string, request: () => Promise<T>) {
  return call("hindsight", operation, async () => {
    try {
      return await request();
    } catch (error) {
      if (
        error instanceof HindsightError &&
        (error.statusCode === 401 || error.statusCode === 403)
      ) {
        const inferenceOnly =
          typeof error.details === "string" &&
          error.details.includes("scoped to the inference API");
        throw new ApiError(
          502,
          "authentication_failed",
          inferenceOnly
            ? "Hindsight rejected the inference-only key. Set HINDSIGHT_API_KEY to a Hindsight Cloud key with memory bank access."
            : "Hindsight denied memory bank access. Check HINDSIGHT_API_KEY and its bank permissions.",
          { cause: error },
        );
      }
      throw error;
    }
  });
}

const networks: Network[] = ["experience", "observation", "world"];
const rules = [
  [
    "Past outcomes",
    "Never recommend tactics or campaigns that previous project experiences marked as unsuccessful, rejected, or zero-lift.",
  ],
  [
    "Resources",
    "Always respect the most recent confirmed team budget, headcount, and engineering constraints when prioritizing SEO and citation actions.",
  ],
  [
    "Evidence",
    "Distinguish verified workspace measurements from historical lessons and never fabricate metrics or causal guarantees.",
  ],
] as const;
const models = [
  [
    "active-strategy",
    "Active Strategy & Constraints",
    "What are our current confirmed business goals, audience, budget, and team constraints?",
  ],
  [
    "tactic-outcomes",
    "What Worked vs. Failed Tactics",
    "Which SEO and AI visibility optimization tactics succeeded, failed, or were rejected, and what should we avoid repeating?",
  ],
] as const;

async function optional<T>(
  id: string,
  operation: string,
  run: () => Promise<T>,
) {
  try {
    return await run();
  } catch (err) {
    logger.warn(
      { bank: id, operation, err },
      "Hindsight optional operation unavailable",
    );
    return undefined;
  }
}

async function setup(p: Project) {
  const id = bank(p),
    sdk = client(),
    mission = `You are Axiom, the persistent AI search and citation strategist for ${p.domain}. Synthesize verified optimization outcomes, respect active resource and budget constraints, avoid tactics previously marked unsuccessful or rejected, and separate confirmed facts from hypotheses.`;
  await callMemory("provision", () =>
    sdk.createBank(id, {
      name: `${p.profile.brand || p.domain} — Axiom Memory`,
      mission,
      reflectMission: mission,
      disposition: { skepticism: 4, literalism: 3, empathy: 3 },
      signal: AbortSignal.timeout(15000),
    }),
  );
  const signal = AbortSignal.timeout(6000);
  await Promise.all([
    optional(id, "directives", async () => {
      const list = await sdk.listDirectives(id, { signal });
      if (!list.total)
        await Promise.all(
          rules.map(([name, content]) =>
            sdk.createDirective(id, name, content, { signal, isActive: true }),
          ),
        );
    }),
    optional(id, "mental models", async () => {
      const list = await sdk.listMentalModels(id, { signal, limit: 100 });
      await Promise.all(
        models
          .filter(
            ([key, name]) =>
              !list.items.some((m) => m.name === name || m.id === key),
          )
          .map(([key, name, query]) =>
            sdk.createMentalModel(id, name, query, {
              id: key,
              trigger: { refreshAfterConsolidation: true },
              signal,
            }),
          ),
      );
    }),
  ]);
  live.delete(id);
}

function normalize(u: {
  id: string;
  text?: string;
  type?: string | null;
  fact_type?: string | null;
  document_id?: string | null;
  metadata?: Record<string, unknown> | null;
  context?: string | null;
  occurred_start?: string | null;
  mentioned_at?: string | null;
  date?: string;
  scores?: { final: number } | null;
}): MemoryUnit[] {
  if (!u.text?.trim()) return [];
  const sourceId = z
    .uuid()
    .safeParse(u.document_id ?? u.metadata?.sourceId).data;
  return [
    {
      id: u.id,
      text: u.text,
      sourceId,
      factType: network.safeParse(u.type ?? u.fact_type).data,
      context: u.context ?? undefined,
      category: String(u.metadata?.category || "unknown"),
      at: u.occurred_start ?? u.mentioned_at ?? u.date ?? null,
      origin: String(u.metadata?.origin || "unknown"),
      score: u.scores?.final,
    },
  ];
}

async function bankStats(id: string, signal: AbortSignal) {
  const response = await fetch(
    `${baseUrl}/v1/default/banks/${encodeURIComponent(id)}/stats`,
    {
      headers: { Authorization: `Bearer ${config.HINDSIGHT_API_KEY}` },
      signal,
      redirect: "error",
    },
  );
  if (!response.ok)
    throw new HindsightError("Bank stats unavailable", response.status);
  return z
    .object({
      total_documents: z.number(),
      pending_operations: z.number(),
      last_consolidated_at: z.string().nullish(),
      nodes_by_fact_type: z.record(z.string(), z.number()),
    })
    .parse(await response.json());
}

async function inspect(id: string): Promise<BankLive> {
  const result: BankLive = {
    bank: id,
    connected: false,
    checkedAt: new Date().toISOString(),
    counts: {
      experience: null,
      world: null,
      observation: null,
      mentalModels: null,
      directives: null,
    },
    units: [],
    models: [],
    directives: [],
  };
  if (!configured.hindsight) return result;
  const sdk = client(),
    signal = AbortSignal.timeout(5000);
  const [stats, mental, directives, ...pages] = await Promise.all([
    optional(id, "stats", () => bankStats(id, signal)),
    optional(id, "models", () =>
      sdk.listMentalModels(id, { detail: "content", limit: 100, signal }),
    ),
    optional(id, "directives", () =>
      sdk.listDirectives(id, { limit: 100, signal }),
    ),
    ...networks.map((type) =>
      optional(id, type, () =>
        sdk.listMemories(id, { type, state: "valid", limit: 60, signal }),
      ),
    ),
  ]);
  result.connected = Boolean(stats || pages.some(Boolean));
  result.stats = stats;
  result.models =
    mental?.items.map(({ id, name, content, last_refreshed_at }) => ({
      id,
      name,
      content,
      last_refreshed_at,
    })) ?? [];
  result.directives = directives?.items ?? [];
  result.counts.mentalModels = mental?.total ?? null;
  result.counts.directives = directives?.total ?? null;
  networks.forEach((type, i) => {
    const page = pages[i];
    result.counts[type] =
      page?.total ?? stats?.nodes_by_fact_type[type] ?? null;
    if (page)
      result.units.push(
        ...page.items.flatMap((u) =>
          normalize({ ...u, fact_type: u.fact_type ?? type }),
        ),
      );
  });
  return result;
}
const live = new Map<string, { until: number; value: Promise<BankLive> }>();
export function bankLive(p: Project) {
  const id = bank(p),
    cached = live.get(id);
  if (cached && cached.until > Date.now()) return cached.value;
  for (const [key, entry] of live)
    if (entry.until <= Date.now()) live.delete(key);
  const value = inspect(id);
  live.set(id, { until: Date.now() + 15000, value });
  return value;
}
export async function experienceConfirmed(p: Project, sourceId: string) {
  const id = bank(p);
  const page = await optional(id, "verify classification", () =>
    client().listMemories(id, {
      type: "experience",
      documentId: sourceId,
      limit: 5,
      signal: AbortSignal.timeout(2500),
    }),
  );
  return (
    page?.items.some(
      (unit) =>
        unit.fact_type === "experience" && unit.document_id === sourceId,
    ) ?? false
  );
}

// Chat only needs the model text. Avoid listing every network on each turn.
const summaries = new Map<
  string,
  { until: number; value: Promise<string[]> }
>();
export function modelSummaries(
  p: Project,
  latestReflection: () => Promise<string | undefined>,
) {
  const id = bank(p);
  const cached = summaries.get(id);
  if (cached && cached.until > Date.now()) return cached.value;
  const value = (async () => {
    const snapshot = live.get(id);
    const models =
      snapshot && snapshot.until > Date.now()
        ? (await snapshot.value).models
        : (
            await optional(id, "model summary", () =>
              client().listMentalModels(id, {
                detail: "content",
                limit: 10,
                signal: AbortSignal.timeout(3000),
              }),
            )
          )?.items;
    const texts =
      models?.flatMap((m) => (m.content ? [m.name + " — " + m.content] : [])) ??
      [];
    if (texts.length) return texts;
    const reflection = await latestReflection();
    return reflection ? ["Latest reflection — " + reflection] : [];
  })();
  summaries.set(id, { until: Date.now() + 15000, value });
  setTimeout(() => {
    if (summaries.get(id)?.value === value) summaries.delete(id);
  }, 15000).unref();
  return value;
}
const provisioned = new Map<string, Promise<void>>();
export class HindsightMemoryProvider implements MemoryProvider {
  async provision(p: Project) {
    const id = bank(p);
    if (!provisioned.has(id))
      provisioned.set(
        id,
        setup(p).catch((err) => {
          provisioned.delete(id);
          throw err;
        }),
      );
    await provisioned.get(id);
  }
  async retain(p: Project, input: Experience) {
    const e = experience.parse(input);
    return callMemory("retain", async () => {
      const external =
        e.category === "visibility_observation" ||
        e.category === "competitor_event";
      const context = external
        ? `Objective external AI search visibility measurement and competitor observation for ${p.domain}.`
        : "The assistant (Axiom, the AI search strategist) is speaking in first person about its own recommendations, confirmed client constraints, past optimization trials, user decisions, and lessons learned.";
      const content =
        external || /^(I|We)\b/i.test(e.text.trim())
          ? e.text
          : `I recorded this ${e.category.replaceAll("_", " ")} for ${p.domain}: ${e.text}`;
      const r = await client().retain(bank(p), content, {
        context,
        timestamp: e.at,
        documentId: e.sourceId,
        updateMode: "replace",
        metadata: {
          sourceId: e.sourceId,
          origin: e.origin,
          category: e.category,
        },
        tags: [e.category, e.origin, `domain:${p.domain}`],
        async: false,
        signal: AbortSignal.timeout(90000),
      });
      if (
        !r.success ||
        r.async !== false ||
        r.bank_id !== bank(p) ||
        r.items_count !== 1
      )
        throw Error("Synchronous ingestion not confirmed");
      live.delete(bank(p));
      summaries.delete(bank(p));
      return {
        documentId: e.sourceId,
        bank: r.bank_id,
        items: r.items_count,
        usage: r.usage ?? null,
        confirmedAt: new Date().toISOString(),
      };
    });
  }
  async recall(p: Project, task: string) {
    const started = Date.now(),
      id = bank(p);
    return callMemory("recall", async () => {
      const r = await client().recall(
        id,
        z.string().trim().min(1).max(1000).parse(task),
        {
          types: networks,
          budget: "mid",
          maxTokens: 2400,
          signal: AbortSignal.timeout(25000),
        },
      );
      const units = r.results.flatMap(normalize);
      const count = (type: Network) =>
        units.filter((u) => u.factType === type).length;
      logger.info(
        {
          bank: id,
          queryLength: task.length,
          rawCount: r.results.length,
          experienceCount: count("experience"),
          observationCount: count("observation"),
          worldCount: count("world"),
          durationMs: Date.now() - started,
        },
        "Hindsight recall",
      );
      return units;
    });
  }
  async reflect(p: Project, task: string) {
    return callMemory("reflect", async () => {
      const r = await client().reflect(bank(p), question.parse(task), {
        budget: "low",
        includeFacts: true,
        applyAllDirectives: true,
        factTypes: networks,
        signal: AbortSignal.timeout(60000),
      });
      summaries.delete(bank(p));
      return { text: z.string().min(1).parse(r.text), basedOn: r.based_on };
    });
  }
}

export const memory = new HindsightMemoryProvider();

export function probeMemory() {
  // The SDK exposes an unauthenticated version endpoint but has no bank-list wrapper.
  return callMemory("bank_access", async () => {
    const response = await fetch(`${baseUrl}/v1/default/banks?limit=1`, {
      headers: { Authorization: `Bearer ${config.HINDSIGHT_API_KEY}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok)
      throw new HindsightError(
        "Bank access check failed",
        response.status,
        body?.detail,
      );
    z.object({
      banks: z.array(z.object({ bank_id: z.string().min(1) })),
    }).parse(body);
  });
}
