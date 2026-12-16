import { z } from "zod";
import {
  visibilityPlatforms,
  type Project,
  type SourceUrl,
  type Visibility,
  type VisibilityPlatform,
} from "@marrai/contracts";
import { config } from "../config.ts";
import { ApiError } from "../errors.ts";
import { call } from "./status.ts";
import { normalizeCitation, occurrences } from "../visibility/normalize.ts";

export const brightDataProvider = "Bright Data";
export const platformKey = z.enum(visibilityPlatformsKeys());
function visibilityPlatformsKeys() {
  return Object.keys(visibilityPlatforms) as [
    VisibilityPlatform,
    ...VisibilityPlatform[],
  ];
}
export const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
export const snapshotKey = z.string().regex(/^sd_[\w-]{1,100}$/);

const root = "https://api.brightdata.com/datasets/v3";
const scrapers = {
  chatgpt: { id: "gd_m7aof0k82r803d5bjm", url: "https://chatgpt.com/" },
  gemini: { id: "gd_mbz66arm2mf9cu856y", url: "https://gemini.google.com/" },
  google_ai_mode: {
    id: "gd_mcswdt6z2elth3zqr2",
    url: "https://google.com/aimode",
  },
};
type Input = { platform: VisibilityPlatform; prompt: string; country?: string };
type Controls = {
  reserveCapture: () => Promise<void>;
  checkpoint: (snapshotId: string) => Promise<void>;
  fetcher?: typeof fetch;
};
const documentedCountry = (value: unknown) => countryCode.safeParse(value).data;

function visibleLinks(value: unknown): SourceUrl[] {
  if (!Array.isArray(value)) return [];
  const links = new Map<string, SourceUrl>();
  for (const item of value.slice(0, 150)) {
    const url =
      typeof item === "string"
        ? item
        : item && typeof item.url === "string" && item.cited !== false
          ? item.url
          : null;
    const link = url && normalizeCitation(url);
    if (link && !links.has(link.url)) links.set(link.url, link);
  }
  return [...links.values()];
}

export function capturedVisibility(
  response: unknown,
  input: Input,
  snapshotId: string,
  project: Project,
  promptId: string,
): Visibility {
  const rows = z
    .array(
      z.looseObject({
        answer_text: z.string().nullish(),
        answer_text_markdown: z.string().nullish(),
        model: z.string().nullish(),
        web_search_triggered: z.boolean().nullish(),
        country: z.string().nullish(),
        timestamp: z.string().nullish(),
        url: z.string().nullish(),
      }),
    )
    .safeParse(response);
  const row = rows.data?.[0];
  const prose = row?.answer_text?.trim() || row?.answer_text_markdown?.trim();
  if (!row || !prose)
    throw new ApiError(
      422,
      "no_answer",
      "Bright Data completed the capture without an answer.",
    );
  const text = (row.answer_text_markdown?.trim() || prose).slice(0, 64000);
  const counts = Object.fromEntries(
    [project.domain, ...project.competitors].map((domain) => [
      domain,
      occurrences(prose.replace(/https?:\/\/[^\s)]+/g, ""), [
        domain,
        domain.split(".")[0],
        ...(domain === project.domain && project.profile.brand
          ? [project.profile.brand]
          : []),
      ]),
    ]),
  );
  const citations = visibleLinks(row.citations);
  const linkedSources = visibleLinks(row.links_attached).filter(
    (link) => !citations.some((cite) => cite.url === link.url),
  );
  const timestamp = row.timestamp ? Date.parse(row.timestamp) : NaN;
  const at = Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString()
    : new Date().toISOString();
  const { platform, country, prompt } = input;
  const answerUrl = row.url ? normalizeCitation(row.url)?.original : undefined;
  return {
    promptId,
    prompt,
    at,
    text,
    counts,
    citations,
    linkedSources,
    provider: brightDataProvider,
    model: row.model?.trim().slice(0, 80) || "Web interface",
    recommended: null,
    capture: {
      platform,
      country,
      snapshotId,
      answerUrl,
      reportedCountry: documentedCountry(row.country),
      searched: row.web_search_triggered ?? undefined,
      citationsObserved: Array.isArray(row.citations),
    },
    summary: `${visibilityPlatforms[platform].label} (${country ?? "provider default"}, ${at}) answered "${prompt}". Mentions: ${JSON.stringify(counts)}. Cited URLs: ${
      citations
        .slice(0, 8)
        .map((link) => link.url)
        .join(", ") || "none captured"
    }. Visible links: ${
      linkedSources
        .slice(0, 4)
        .map((link) => link.url)
        .join(", ") || "none captured"
    }.`,
  };
}

async function readBody(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Bright Data returned an empty body");
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw Object.assign(Error("Capture payload exceeds limit"), {
        statusCode: 422,
      });
    }
    body += decoder.decode(value, { stream: true });
  }
  return body + decoder.decode();
}

async function readJson(response: Response, maxBytes: number) {
  return JSON.parse(await readBody(response, maxBytes)) as unknown;
}

const captureFields = new Set([
  "url",
  "prompt",
  "country",
  "index",
  "web_search",
  "hl",
]);
const triggerError = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  errors: z.array(z.unknown()).optional(),
});

async function badRequestDetail(response: Response) {
  const body = await readBody(response, 16384).catch(() => "");
  let data: z.infer<typeof triggerError> | undefined;
  try {
    data = triggerError.safeParse(JSON.parse(body)).data;
  } catch {
    // Bright Data also returns plain-text errors.
  }

  // Error bodies can echo the prompt and other inputs. Only surface known fields and messages.
  if (data?.code === "validation_error") {
    const fields = [
      ...new Set(
        data.errors?.flatMap((issue) => {
          const field = Array.isArray(issue) ? issue[0] : undefined;
          return typeof field === "string" && captureFields.has(field)
            ? [field]
            : [];
        }),
      ),
    ];
    if (fields.length === 1 && fields[0] === "country")
      return "The country was rejected. Try another country.";
    if (fields.length === 1 && fields[0] === "prompt")
      return "The prompt was rejected. Try a different tracked prompt.";
    return fields.length
      ? `Invalid capture fields: ${fields.join(", ")}.`
      : "One or more capture inputs failed validation.";
  }
  if (data?.code === "parse_error")
    return "Bright Data could not read the request body.";
  switch ((data?.error ?? body).trim().replace(/\.$/, "").toLowerCase()) {
    case "this dataset is not allowed for api":
      return "This scraper is not enabled for API access on the Bright Data account.";
    case "this dataset is not ready yet":
      return "This scraper is not ready on Bright Data. Try again later.";
    case "no data to trigger":
      return "Bright Data did not receive a usable capture input.";
  }
  return "Bright Data did not provide a recognized reason.";
}

export async function captureVisibility(
  input: Input,
  project: Project,
  promptId: string,
  existingSnapshot: string | undefined,
  alreadyReserved: boolean,
  { reserveCapture, checkpoint, fetcher = fetch }: Controls,
) {
  return call("brightdata", "capture_answer", async () => {
    const headers = {
      authorization: `Bearer ${config.BRIGHTDATA_API_TOKEN}`,
      "content-type": "application/json",
    };
    const request = (path: string, options?: RequestInit) =>
      fetcher(root + path, {
        ...options,
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    let snapshotId = existingSnapshot;
    if (!snapshotId) {
      const unknown = () =>
        new ApiError(
          502,
          "capture_submission_unknown",
          "Bright Data did not confirm the capture. A new capture can be started manually.",
        );
      if (alreadyReserved) throw unknown();
      await reserveCapture();
      const { platform, prompt, country } = input;
      const scraper = scrapers[platform];
      const data = {
        url: scraper.url,
        prompt,
        ...(platform === "chatgpt" ? { country, web_search: false } : {}),
        ...(platform === "gemini" ? { index: 1 } : {}),
        ...(platform === "google_ai_mode" ? { country, hl: "en" } : {}),
      };
      // A timeout or gateway error can happen after acceptance. Never auto-repeat this POST.
      const trigger = await request(
        `/trigger?dataset_id=${scraper.id}&include_errors=true`,
        {
          method: "POST",
          body: JSON.stringify([data]),
        },
      ).catch(() => {
        throw unknown();
      });
      if (trigger.status >= 500) throw unknown();
      if (trigger.status === 400) {
        const detail = await badRequestDetail(trigger);
        throw new ApiError(
          502,
          "capture_rejected",
          `Bright Data rejected the ${visibilityPlatforms[platform].label} capture (HTTP 400). ${detail}`,
        );
      }
      if (!trigger.ok)
        throw new ApiError(
          trigger.status === 429 ? 429 : 502,
          [401, 403].includes(trigger.status)
            ? "authentication_failed"
            : "capture_rejected",
          `Bright Data rejected the capture request (HTTP ${trigger.status}).`,
        );
      const parsed = await readJson(trigger, 16384).catch(() => {
        throw unknown();
      });
      snapshotId = z.object({ snapshot_id: snapshotKey }).safeParse(parsed)
        .data?.snapshot_id;
      if (!snapshotId) throw unknown();
      await checkpoint(snapshotId);
    }

    // Poll once per job claim so a slow capture does not monopolize the worker.
    const progress = await request(`/progress/${snapshotId}`);
    if (!progress.ok)
      throw Object.assign(Error(), { statusCode: progress.status });
    const { status } = z
      .object({ status: z.string() })
      .parse(await readJson(progress, 65536));
    if (status === "failed")
      throw new ApiError(
        502,
        "capture_failed",
        "Bright Data could not collect an answer from this platform.",
      );
    if (status === "ready") {
      const response = await request(`/snapshot/${snapshotId}?format=json`);
      if (response.status !== 202) {
        if (!response.ok)
          throw Object.assign(Error(), { statusCode: response.status });
        return capturedVisibility(
          await readJson(response, 8 * 1024 * 1024),
          input,
          snapshotId,
          project,
          promptId,
        );
      }
    }
    throw new ApiError(
      202,
      "capture_pending",
      "Bright Data is still preparing the answer.",
    );
  });
}
