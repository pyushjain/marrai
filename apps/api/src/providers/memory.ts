import { HindsightClient } from "@vectorize-io/hindsight-client";
import { z } from "zod";
import {
  category,
  origin,
  type Project,
  type MemoryUnit,
  question,
} from "@marrai/contracts";
import { config } from "../config.ts";
import { call } from "./status.ts";

export const experience = z.strictObject({
  sourceId: z.uuid(),
  text: z.string().min(1).max(6000),
  category,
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
const client = () =>
  new HindsightClient({
    // The SDK adds /v1/default itself. The Cloud console may display a versioned URL.
    baseUrl: config.HINDSIGHT_API_URL!.replace(/\/v1\/?$/, ""),
    apiKey: config.HINDSIGHT_API_KEY,
    maxAttempts: 2,
    userAgent: "marrai/0.1",
  });
export class HindsightMemoryProvider implements MemoryProvider {
  async provision(p: Project) {
    await call("hindsight", "provision", () =>
      client().createBank(bank(p), {
        reflectMission:
          "Synthesize cautious, source-grounded search experiments. Separate observations, constraints and hypotheses.",
        signal: AbortSignal.timeout(15000),
      }),
    );
  }
  async retain(p: Project, input: Experience) {
    const e = experience.parse(input);
    return call("hindsight", "retain", async () => {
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
    return call("hindsight", "recall", async () => {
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
    return call("hindsight", "reflect", async () => {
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
  return call("hindsight", "version", () =>
    client().getVersion({ signal: AbortSignal.timeout(10000) }),
  );
}
