import {
  HindsightClient,
  HindsightError,
} from "@vectorize-io/hindsight-client";
import { z } from "zod";
import {
  category,
  origin,
  type Project,
  type MemoryUnit,
  question,
} from "@marrai/contracts";
import { config } from "../config.ts";
import { ApiError } from "../errors.ts";
import { call } from "./status.ts";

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

export class HindsightMemoryProvider implements MemoryProvider {
  async provision(p: Project) {
    await callMemory("provision", () =>
      client().createBank(bank(p), {
        reflectMission:
          "Make source-grounded search recommendations. Separate observations, constraints and hypotheses.",
        signal: AbortSignal.timeout(15000),
      }),
    );
  }
  async retain(p: Project, input: Experience) {
    const e = experience.parse(input);
    return callMemory("retain", async () => {
      const r = await client().retain(
        bank(p),
        `${e.text}\nSource record: ${e.sourceId}. Data origin: ${e.origin}.`,
        {
          timestamp: e.at,
          documentId: e.sourceId,
          updateMode: "replace",
          metadata: {
            sourceId: e.sourceId,
            origin: e.origin,
            category: e.category,
          },
          tags: [e.category, e.origin],
          async: false,
          signal: AbortSignal.timeout(90000),
        },
      );
      if (
        !r.success ||
        r.async !== false ||
        r.bank_id !== bank(p) ||
        r.items_count !== 1
      )
        throw Error("Synchronous ingestion not confirmed");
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
    return callMemory("recall", async () => {
      const r = await client().recall(bank(p), question.parse(task), {
        types: ["world", "experience"],
        budget: "low",
        maxTokens: 1800,
        signal: AbortSignal.timeout(25000),
      });
      return r.results.slice(0, 20).flatMap((unit) => {
        const source = z
          .uuid()
          .safeParse(unit.document_id ?? unit.metadata?.sourceId);
        return source.success && typeof unit.text === "string"
          ? [
              {
                id: z.string().parse(unit.id),
                text: unit.text.slice(0, 2500),
                sourceId: source.data,
                category: unit.metadata?.category ?? "unknown",
                at: unit.occurred_start ?? unit.mentioned_at ?? null,
                origin: unit.metadata?.origin ?? "unknown",
                score: unit.scores?.final,
              },
            ]
          : [];
      });
    });
  }
  async reflect(p: Project, task: string) {
    return callMemory("reflect", async () => {
      const r = await client().reflect(bank(p), question.parse(task), {
        budget: "low",
        includeFacts: true,
        signal: AbortSignal.timeout(60000),
      });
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
