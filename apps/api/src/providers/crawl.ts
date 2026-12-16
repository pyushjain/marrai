import https from "node:https";
import http from "node:http";
import { lookup } from "node:dns/promises";
import { gunzipSync, inflateSync, brotliDecompressSync } from "node:zlib";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
import { z } from "zod";
import type { AuditCategory } from "@marrai/contracts";
import { ApiError } from "../errors.ts";
import { call } from "./status.ts";
import { config } from "../config.ts";
const limit = 1024 * 1024;
export const auditAgent = "Marrai-Audit";
const blocked = () =>
  new ApiError(
    400,
    "crawl_boundary",
    "Page is outside the allowed public website boundary.",
  );
export function safeUrl(url: URL, domain: string) {
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.port ||
    url.username ||
    url.password ||
    ![domain, `www.${domain}`].includes(url.hostname) ||
    url.href.length > 2048
  )
    throw blocked();
  return url;
}
export function publicAddress(address: string) {
  const ip = ipaddr.parse(address);
  return (
    ip.range() === "unicast" &&
    (ip.kind() === "ipv4" || ip.match(ipaddr.IPv6.parse("2000::"), 3))
  );
}
async function resolve(url: URL) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new ApiError(
            504,
            "temporarily_unavailable",
            "Website DNS lookup timed out.",
          ),
        ),
      3000,
    );
  });
  const addresses = await Promise.race([
    lookup(url.hostname, { all: true }),
    timeout,
  ]).finally(() => clearTimeout(timer));
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw blocked();
  return addresses.find((a) => a.family === 4) ?? addresses[0];
}
export interface Page {
  url: string;
  status: number;
  html: string;
  robots?: string;
  contentType?: string;
  redirectCount?: number;
}
export interface CrawlProvider {
  name: string;
  page(
    url: URL,
    domain: string,
    beforeRequest?: (url: URL) => Promise<void>,
  ): Promise<Page>;
}
export class BoundedHttpCrawlerProvider implements CrawlProvider {
  name = "bounded-http";
  async page(
    start: URL,
    domain: string,
    beforeRequest?: (url: URL) => Promise<void>,
  ) {
    let u = start;
    const signal = AbortSignal.timeout(12000);
    for (let i = 0; i < 4; i++) {
      safeUrl(u, domain);
      await beforeRequest?.(u);
      const ip = await resolve(u);
      signal.throwIfAborted();
      const res = await new Promise<http.IncomingMessage>((ok, fail) => {
        const client = u.protocol === "https:" ? https : http;
        client
          .get(
            {
              hostname: ip.address,
              port: u.protocol === "https:" ? 443 : 80,
              path: u.pathname + u.search,
              servername: u.hostname,
              headers: {
                host: u.host,
                "user-agent": `${auditAgent}/0.1`,
                "accept-encoding": "identity",
              },
              signal,
              agent: false,
            },
            ok,
          )
          .once("error", fail);
      });
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        u = new URL(res.headers.location, u);
        continue;
      }
      let size = 0;
      const chunks = [];
      for await (const b of res) {
        size += b.length;
        if (size > limit) {
          res.destroy();
          throw new ApiError(
            422,
            "page_too_large",
            "Page exceeds the 1 MiB audit limit.",
          );
        }
        chunks.push(b);
      }
      const body = Buffer.concat(chunks),
        decoder =
          {
            gzip: gunzipSync,
            deflate: inflateSync,
            br: brotliDecompressSync,
          }[String(res.headers["content-encoding"])] ??
          (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync : undefined);
      return {
        url: u.href,
        status,
        html: (decoder
          ? decoder(body, { maxOutputLength: limit })
          : body
        ).toString("utf8"),
        robots: String(res.headers["x-robots-tag"] ?? ""),
        contentType: res.headers["content-type"],
        redirectCount: i,
      };
    }
    throw blocked();
  }
}
export class FirecrawlProvider implements CrawlProvider {
  name = "firecrawl";
  async page(url: URL, domain: string) {
    safeUrl(url, domain);
    await resolve(url);
    return call("firecrawl", "crawl", async () => {
      const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        redirect: "error",
        headers: {
          authorization: `Bearer ${config.FIRECRAWL_API_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          url: url.href,
          formats: ["rawHtml"],
          onlyMainContent: false,
          timeout: 15000,
          maxAge: 0,
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw Object.assign(Error(), { statusCode: res.status });
      const reader = res.body!.getReader(),
        chunks = [];
      let size = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2 * limit) {
          await reader.cancel();
          throw Error("Response too large");
        }
        chunks.push(value);
      }
      const r = z
        .object({
          success: z.literal(true),
          data: z.object({
            rawHtml: z.string().max(limit),
            metadata: z.object({
              statusCode: z.number().int(),
              url: z.url().optional(),
              sourceURL: z.url(),
            }),
          }),
        })
        .parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      return {
        url: safeUrl(
          new URL(r.data.metadata.url ?? r.data.metadata.sourceURL),
          domain,
        ).href,
        status: r.data.metadata.statusCode,
        html: r.data.rawHtml,
      };
    });
  }
}
export function auditPage(p: Page, domain: string) {
  const $ = load(p.html);
  const urls = new Set<string>();
  $("a[href]").each((_, a) => {
    try {
      const u = safeUrl(new URL($(a).attr("href")!, p.url), domain);
      u.hash = "";
      urls.add(u.href);
    } catch {
      /* ignore external or invalid link */
    }
  });
  const json = $('script[type="application/ld+json"]');
  let invalid = 0;
  json.each((_, s) => {
    try {
      JSON.parse($(s).text());
    } catch {
      invalid++;
    }
  });
  const title = $("title").first().text().trim().slice(0, 200),
    description = ($('meta[name="description" i]').attr("content") ?? "")
      .trim()
      .slice(0, 500),
    headings = $("h1,h2,h3,h4,h5,h6")
      .slice(0, 100)
      .map((_, n) => n.tagName)
      .get();
  const canonicals = $('link[rel~="canonical" i]');
  const canonical =
    canonicals.first().attr("href")?.trim().slice(0, 2048) ?? null;
  const robots = [
    p.robots,
    ...$('meta[name="robots" i]')
      .map((_, n) => $(n).attr("content"))
      .get(),
  ]
    .filter(Boolean)
    .join("; ");
  const findings: { category: AuditCategory; message: string }[] = [];
  const add = (category: AuditCategory, message: string) =>
    findings.push({ category, message });
  if (!title) add("Metadata", "Missing title");
  if (!description) add("Metadata", "Missing description");
  if (!headings.includes("h1")) add("Page structure", "Missing H1");
  if ($("h1").length > 1) add("Page structure", "Multiple H1 headings");
  if (invalid) add("Structured data", "Invalid JSON-LD syntax");
  if (p.status >= 400) add("Crawlability", `HTTP ${p.status}`);
  if (/\b(?:noindex|none)\b/i.test(robots))
    add("Indexability", "Noindex directive present");
  if (canonicals.length > 1) add("Indexability", "Multiple canonical tags");
  if (canonicals.length) {
    try {
      if (!canonical) throw Error("Empty canonical");
      const target = new URL(canonical, p.url);
      if (
        !["http:", "https:"].includes(target.protocol) ||
        target.username ||
        target.password
      )
        throw Error("Invalid canonical URL");
      if (target.hash) add("Indexability", "Canonical URL contains a fragment");
      if (![domain, `www.${domain}`].includes(target.hostname))
        add("Indexability", "Canonical points to a different host");
    } catch {
      add("Indexability", "Invalid canonical URL");
    }
  }
  if (new URL(p.url).protocol === "http:")
    add("Crawlability", "Page served over HTTP");
  if ($("img:not([alt])").length)
    add("Page structure", "Images missing alt attributes");
  $("script,style,nav").remove();
  const words = $("body").text().trim().split(/\s+/).filter(Boolean).length;
  return {
    url: p.url,
    status: p.status,
    title,
    description,
    headings,
    canonical,
    robots,
    jsonLd: json.length,
    invalidJsonLd: invalid,
    words,
    internalLinks: urls.size,
    links: [...urls].slice(0, 150),
    findings,
    issues: findings.map((finding) => finding.message),
  };
}
