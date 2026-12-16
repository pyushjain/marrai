import { config as c } from "../config.ts";
import { ApiError, missing } from "../errors.ts";
import { currentLogger } from "../logger.ts";
export const configured = {
  hindsight: !!(c.HINDSIGHT_API_URL && c.HINDSIGHT_API_KEY),
  azure: !!(
    c.AZURE_OPENAI_API_KEY &&
    (c.AZURE_RESOURCE_NAME || c.AZURE_OPENAI_BASE_URL) &&
    c.AZURE_PRIMARY_DEPLOYMENT
  ),
  groq: !!(c.GROQ_API_KEY && c.GROQ_MODEL),
  azure_search: !!(
    c.AZURE_OPENAI_API_KEY &&
    (c.AZURE_RESOURCE_NAME || c.AZURE_OPENAI_BASE_URL) &&
    c.AZURE_SEARCH_DEPLOYMENT
  ),
  firecrawl: !!c.FIRECRAWL_API_KEY,
  brightdata: !!c.BRIGHTDATA_API_TOKEN,
};
type Capability = keyof typeof configured;
const checks = new Map<Capability, { status: string; at: string }>();
export function statuses() {
  return Object.entries(configured).map(([provider, ready]) => ({
    provider,
    ...(checks.get(provider as Capability) ?? {
      status: ready ? "configured_unverified" : "not_configured",
      at: null,
    }),
  }));
}
export function classify(e: unknown) {
  if (e && typeof e === "object" && "lastError" in e && e.lastError !== e)
    return classify(e.lastError);
  const status =
    typeof e === "object" && e && "statusCode" in e ? Number(e.statusCode) : 0;
  return [401, 403].includes(status)
    ? "authentication_failed"
    : status === 429
      ? "quota_or_rate_limited"
      : [400, 404, 422, 501].includes(status)
        ? "unsupported_capability"
        : "temporarily_unavailable";
}
export async function call<T>(
  name: Capability,
  operation: string,
  fn: () => Promise<T>,
): Promise<T> {
  const log = currentLogger();
  const started = performance.now();
  const fields = { event: "provider.call", provider: name, operation };
  if (!configured[name]) {
    log.warn(
      { ...fields, errorCode: "not_configured" },
      "Provider is not configured",
    );
    missing(
      {
        hindsight: "HINDSIGHT_API_URL and HINDSIGHT_API_KEY",
        azure:
          "AZURE_OPENAI_API_KEY, resource/base URL and AZURE_PRIMARY_DEPLOYMENT",
        azure_search: "Azure credentials and AZURE_SEARCH_DEPLOYMENT",
        groq: "GROQ_API_KEY and GROQ_MODEL",
        firecrawl: "FIRECRAWL_API_KEY",
        brightdata: "BRIGHTDATA_API_TOKEN",
      }[name],
    );
  }
  try {
    const r = await fn();
    checks.set(name, { status: "operational", at: new Date().toISOString() });
    log.debug(
      { ...fields, durationMs: Math.round(performance.now() - started) },
      "Provider call completed",
    );
    return r;
  } catch (e) {
    if (
      name === "brightdata" &&
      e instanceof ApiError &&
      e.code === "capture_pending"
    ) {
      checks.set(name, { status: "operational", at: new Date().toISOString() });
      log.debug(
        { ...fields, durationMs: Math.round(performance.now() - started) },
        "Capture is still preparing",
      );
      throw e;
    }
    const status =
      e instanceof ApiError
        ? e.code === "capture_submission_unknown"
          ? "temporarily_unavailable"
          : e.code
        : classify(e);
    checks.set(name, { status, at: new Date().toISOString() });
    log.warn(
      {
        ...fields,
        errorCode: status,
        durationMs: Math.round(performance.now() - started),
        err: e,
      },
      "Provider call failed",
    );
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      status === "quota_or_rate_limited" ? 429 : 502,
      status,
      `${name}: ${status.replaceAll("_", " ")}. Check provider configuration or retry later.`,
    );
  }
}
