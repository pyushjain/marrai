import { load } from "cheerio";
import type { AuditFile, AuditSnapshot } from "@marrai/contracts";
import {
  auditAgent,
  auditPage,
  BoundedHttpCrawlerProvider,
  safeUrl,
  type CrawlProvider,
  type Page,
} from "./crawl.ts";

const minimum = 10;
const target = 20;
const attemptLimit = 40;
const discoveryLimit = 600;
const sitemapLimit = 8;
const concurrency = 3;
type AuditPage = AuditSnapshot["pages"][number];
type Discovery = NonNullable<AuditPage["discovery"]>;
type Rule = { allow: boolean; path: string };
type Probe = { file: AuditFile; page?: Page };
type Sitemap = { file: AuditFile; urls: Set<string> };

function siteUrl(value: string, domain: string, base?: string) {
  try {
    const url = safeUrl(new URL(value, base), domain);
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function pageUrl(value: string, domain: string) {
  const url = siteUrl(value, domain);
  if (
    !url ||
    url.search ||
    /\.(?:xml|json|txt|md|csv|pdf|png|gif|ico|jpe?g|webp|avif|svg|zip|gz|mp[34]|webm|woff2?|css|js)$/i.test(
      url.pathname,
    )
  )
    return null;
  return url.href;
}

async function probe(
  crawler: CrawlProvider,
  url: URL,
  domain: string,
): Promise<Probe> {
  const file: AuditFile = {
    url: url.href,
    state: "unverified",
    detail: "Request could not be completed.",
    notes: [],
  };
  try {
    const page = await crawler.page(url, domain);
    const state =
      page.status === 200
        ? "available"
        : [404, 410].includes(page.status)
          ? "missing"
          : "unverified";
    return {
      page,
      file: {
        ...file,
        url: page.url,
        status: page.status,
        state,
        detail: `HTTP ${page.status}`,
      },
    };
  } catch {
    return { file };
  }
}

function normalizeRule(value: string) {
  return encodeURI(value).replace(/%25([\da-f]{2})/gi, (_, hex: string) => {
    const char = String.fromCharCode(Number.parseInt(hex, 16));
    return /^[a-z0-9._~-]$/i.test(char) ? char : `%${hex.toUpperCase()}`;
  });
}

function robotsRules(text: string) {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  const sitemaps: string[] = [];
  let group: (typeof groups)[number] | undefined;
  let sawRule = false;
  for (const line of text.split(/\r\n?|\n/)) {
    const [directive, value] =
      line
        .replace(/#.*$/, "")
        .match(/^\s*([^:]+):\s*(.*?)\s*$/)
        ?.slice(1) ?? [];
    if (!directive) continue;
    switch (directive.trim().toLowerCase()) {
      case "user-agent":
        if (!value) break;
        if (!group || sawRule) {
          group = { agents: [], rules: [] };
          groups.push(group);
          sawRule = false;
        }
        group.agents.push(value.toLowerCase());
        break;
      case "allow":
      case "disallow":
        if (group) sawRule = true;
        if (group && value.startsWith("/") && value.length <= 2048) {
          group.rules.push({
            allow: directive.trim().toLowerCase() === "allow",
            path: normalizeRule(value),
          });
        }
        break;
      case "sitemap":
        if (value) sitemaps.push(value);
        break;
    }
  }
  const specific = groups.filter((entry) =>
    entry.agents.includes(auditAgent.toLowerCase()),
  );
  const matching = specific.length
    ? specific
    : groups.filter((entry) => entry.agents.includes("*"));
  return {
    groups: groups.length,
    rules: matching.flatMap((entry) => entry.rules),
    sitemaps,
  };
}

function matchesRule(pattern: string, path: string) {
  const exact = pattern.endsWith("$");
  const [prefix, ...parts] = (exact ? pattern.slice(0, -1) : pattern).split(
    "*",
  );
  if (!path.startsWith(prefix)) return false;
  if (!parts.length) return !exact || prefix === path;
  const suffix = exact ? parts.pop()! : "";
  const end = path.length - suffix.length;
  let offset = prefix.length;
  if (end < offset || !path.endsWith(suffix)) return false;
  for (const part of parts) {
    const at = path.indexOf(part, offset);
    if (at < 0 || at + part.length > end) return false;
    offset = at + part.length;
  }
  return true;
}

function isAllowed(url: URL, rules: Rule[]) {
  const path = normalizeRule(url.pathname + url.search);
  let match: Rule | undefined;
  for (const rule of rules) {
    if (
      match &&
      (rule.path.length < match.path.length ||
        (rule.path.length === match.path.length && !rule.allow))
    )
      continue;
    if (matchesRule(rule.path, path)) match = rule;
  }
  return match?.allow ?? true;
}

async function readRobots(crawler: CrawlProvider, url: URL, domain: string) {
  const { file, page } = await probe(
    crawler,
    new URL("/robots.txt", url),
    domain,
  );
  if (!page || file.state !== "available") {
    const permitsCrawl = file.state === "missing";
    file.detail += permitsCrawl
      ? " · no published rules"
      : " · page requests withheld";
    return { file, permitsCrawl, rules: [], sitemaps: [] };
  }
  if (/<(?:!doctype\s+html|html\b|head\b|body\b)/i.test(page.html)) {
    file.state = "invalid";
    file.detail = "Serves HTML instead of crawler directives.";
    return { file, permitsCrawl: false, rules: [], sitemaps: [] };
  }
  const { groups, rules, sitemaps } = robotsRules(page.html);
  file.detail = `${groups} user-agent groups · ${sitemaps.length} sitemap declarations`;
  if (rules.length)
    file.notes.push(`${rules.length} rules apply to ${auditAgent}.`);
  if (page.contentType && !/^text\/plain\b/i.test(page.contentType))
    file.notes.push("Expected a text/plain response.");
  return { file, permitsCrawl: true, rules, sitemaps };
}

function sitemapEntries(page: Page) {
  const $ = load(page.html, { xml: true });
  const roots = $.root().children();
  const kind = roots[0]?.tagName.split(":").at(-1);
  if (roots.length !== 1 || (kind !== "sitemapindex" && kind !== "urlset"))
    return null;
  const entryName = kind === "sitemapindex" ? "sitemap" : "url";
  const entries = roots
    .children()
    .filter((_, node) => node.tagName.split(":").at(-1) === entryName);
  const urls = entries
    .map((_, node) =>
      $(node)
        .children()
        .filter((_, child) => child.tagName.split(":").at(-1) === "loc")
        .first()
        .text()
        .trim(),
    )
    .get();
  return {
    kind,
    urls: urls.filter(Boolean),
    skipped: urls.filter((url) => !url).length,
  };
}

async function readSitemaps(
  crawler: CrawlProvider,
  base: URL,
  domain: string,
  declarations: string[],
): Promise<Sitemap> {
  const fallback = new URL("/sitemap.xml", base);
  const queue: URL[] = [];
  const queued = new Set<string>();
  const urls = new Set<string>();
  const notes: string[] = [];
  const enqueue = (url: URL) => {
    if (!queued.has(url.href)) {
      queued.add(url.href);
      if (queue.length <= sitemapLimit) queue.push(url);
    }
  };
  for (const value of declarations) {
    const url = siteUrl(value, domain);
    if (url) enqueue(url);
  }
  enqueue(fallback);
  let file: AuditFile | undefined;
  let validFiles = 0;
  let unavailable = 0;
  let skipped = 0;
  const read = new Set<string>();
  for (let i = 0; i < Math.min(queue.length, sitemapLimit);) {
    const batch = queue.slice(i, Math.min(i + concurrency, sitemapLimit));
    i += batch.length;
    const results = await Promise.all(
      batch.map((url) => probe(crawler, url, domain)),
    );
    for (const result of results) {
      const current = result.file;
      file ??= current;
      if (current.state !== "available" || !result.page) {
        unavailable++;
        continue;
      }
      if (read.has(current.url)) continue;
      read.add(current.url);
      const entries = sitemapEntries(result.page);
      if (!entries) {
        current.state = "invalid";
        current.detail = "Expected a sitemap XML URL set or index.";
        if (!validFiles) file = current;
        unavailable++;
        continue;
      }
      if (!validFiles) file = current;
      validFiles++;
      skipped += entries.skipped;
      for (const value of entries.urls) {
        const url = siteUrl(value, domain);
        if (!url) {
          skipped++;
          continue;
        }
        if (entries.kind === "sitemapindex") enqueue(url);
        else if (urls.size < discoveryLimit) urls.add(url.href);
      }
    }
  }
  file ??= {
    url: fallback.href,
    state: "unverified",
    detail: "No sitemap could be checked.",
    notes: [],
  };
  if (validFiles)
    file.detail = `${validFiles} XML files read · ${urls.size} in-scope URLs`;
  if (validFiles && unavailable)
    notes.push(`${unavailable} sitemap endpoints were missing or unreadable.`);
  if (skipped)
    notes.push(
      `${skipped} missing, invalid, or out-of-scope sitemap entries skipped.`,
    );
  if (queued.size > sitemapLimit || urls.size === discoveryLimit)
    notes.push("Sitemap sampling limit reached.");
  file.notes.push(...notes);
  return { file, urls };
}

async function readLlms(crawler: CrawlProvider, base: URL, domain: string) {
  const { file, page } = await probe(
    crawler,
    new URL("/llms.txt", base),
    domain,
  );
  if (!page || file.state !== "available") return file;
  const text = page.html.trimStart();
  const h1 = /^#[ \t]+\S/.test(text);
  const links = [...text.matchAll(/^\s*[-*+]\s+\[[^\]\r\n]+\]\([^)\r\n]+\)/gm)]
    .length;
  if (!h1) {
    file.state = "invalid";
    file.detail =
      "Expected a Markdown document starting with a site title (H1).";
  } else {
    file.detail = `Markdown title found · ${links} listed links`;
    if (!links) file.notes.push("No Markdown link entries detected.");
  }
  return file;
}

function unavailablePage(
  discovery: Discovery,
  state: NonNullable<AuditPage["state"]>,
  message: string,
  page?: Page,
): AuditPage {
  return {
    url: page?.url ?? discovery.requestedUrl,
    status: page?.status ?? 0,
    title: "",
    description: "",
    canonical: null,
    robots: page?.robots ?? "",
    headings: [],
    words: 0,
    internalLinks: 0,
    jsonLd: 0,
    invalidJsonLd: 0,
    issues: [message],
    findings: [{ category: "Crawlability", message }],
    redirectCount: page?.redirectCount,
    discovery,
    state,
  };
}

class CrawlWithheld extends Error {}

export async function audit(
  domain: string,
  crawler: CrawlProvider = new BoundedHttpCrawlerProvider(),
): Promise<AuditSnapshot> {
  const start = new URL(`https://${domain}/`);
  const robotsByOrigin = new Map<string, ReturnType<typeof readRobots>>();
  const robotsFor = (url: URL) => {
    let rules = robotsByOrigin.get(url.origin);
    if (!rules) {
      rules = readRobots(crawler, url, domain);
      robotsByOrigin.set(url.origin, rules);
    }
    return rules;
  };
  const checkRobots = async (url: URL) => {
    const { permitsCrawl, rules } = await robotsFor(url);
    if (!permitsCrawl)
      throw new CrawlWithheld("Robots rules could not be verified");
    if (!isAllowed(url, rules))
      throw new CrawlWithheld("Blocked by robots.txt for Marrai-Audit");
  };
  const fetchPage = async (discovery: Discovery) => {
    const url = new URL(discovery.requestedUrl);
    try {
      await checkRobots(url);
      const page = await crawler.page(url, domain, checkRobots);
      if (page.status < 200 || page.status >= 300)
        return {
          result: unavailablePage(
            discovery,
            "http_error",
            `HTTP ${page.status}`,
            page,
          ),
          links: [],
        };
      if (
        page.contentType &&
        !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(page.contentType)
      )
        return {
          result: unavailablePage(
            discovery,
            "non_html",
            "Non-HTML response",
            page,
          ),
          links: [],
        };
      const { links, ...result } = auditPage(page, domain);
      return {
        result: {
          ...result,
          discovery,
          state: "html" as const,
          redirectCount: page.redirectCount,
        },
        links,
      };
    } catch (error) {
      const withheld = error instanceof CrawlWithheld;
      return {
        result: unavailablePage(
          discovery,
          withheld ? "blocked" : "unreachable",
          withheld ? error.message : "Page could not be fetched",
        ),
        links: [],
      };
    }
  };

  const home = await fetchPage({
    requestedUrl: start.href,
    parentUrl: null,
    source: "home",
    depth: 0,
  });
  const base = new URL(home.result.url);
  const robots = await robotsFor(base);
  const [sitemap, llms] = await Promise.all([
    readSitemaps(crawler, base, domain, robots.sitemaps),
    readLlms(crawler, base, domain),
  ]);
  if (base.origin !== start.origin)
    robots.file.notes.push(
      `Homepage redirected from ${start.host}; its origin was checked separately.`,
    );

  const pages: AuditPage[] = [home.result];
  const seen = new Set([start.href, home.result.url]);
  const audited = new Set(
    home.result.state === "html" ? [home.result.url] : [],
  );
  const links: Discovery[] = [];
  const sitemapPages: Discovery[] = [];
  let nextLink = 0;
  let nextSitemap = 0;
  let discovered = 1;
  function enqueueLinks(values: Iterable<string>, parent: Discovery) {
    for (const value of values) {
      if (discovered >= discoveryLimit) break;
      const requestedUrl = pageUrl(value, domain);
      if (!requestedUrl || seen.has(requestedUrl)) continue;
      seen.add(requestedUrl);
      discovered++;
      links.push({
        requestedUrl,
        parentUrl: parent.requestedUrl,
        depth: parent.depth + 1,
        source: "link",
      });
    }
  }
  const homeDiscovery = home.result.discovery!;
  enqueueLinks(home.links, homeDiscovery);
  // Reserve sitemap URLs for gaps in the link crawl while preferring link ancestry.
  for (const value of sitemap.urls) {
    const requestedUrl = pageUrl(value, domain);
    if (requestedUrl)
      sitemapPages.push({
        requestedUrl,
        parentUrl: start.href,
        depth: 1,
        source: "sitemap",
      });
  }
  const available = () =>
    nextLink < links.length || nextSitemap < sitemapPages.length;
  function takeSitemapPage() {
    while (nextSitemap < sitemapPages.length && discovered < discoveryLimit) {
      const candidate = sitemapPages[nextSitemap++];
      if (seen.has(candidate.requestedUrl)) continue;
      seen.add(candidate.requestedUrl);
      discovered++;
      return candidate;
    }
    return undefined;
  }
  while (audited.size < target && pages.length < attemptLimit && available()) {
    const batch: Discovery[] = [];
    const slots = Math.min(
      concurrency,
      target - audited.size,
      attemptLimit - pages.length,
    );
    while (batch.length < Math.max(1, slots - 1) && nextLink < links.length)
      batch.push(links[nextLink++]);
    if (batch.length < slots) {
      const sitemapPage = takeSitemapPage();
      if (sitemapPage) batch.push(sitemapPage);
    }
    while (batch.length < slots && nextLink < links.length)
      batch.push(links[nextLink++]);
    while (batch.length < slots) {
      const sitemapPage = takeSitemapPage();
      if (!sitemapPage) break;
      batch.push(sitemapPage);
    }
    if (!batch.length) break;
    for (const { result, links: outgoing } of await Promise.all(
      batch.map(fetchPage),
    )) {
      if (result.state === "html") {
        if (audited.has(result.url)) {
          result.state = "redirect";
          result.issues = [];
          result.findings = [];
        } else {
          audited.add(result.url);
          seen.add(result.url);
          enqueueLinks(outgoing, result.discovery!);
        }
      }
      pages.push(result);
    }
  }

  const knownUrls = new Set([
    ...seen,
    ...sitemapPages.map((page) => page.requestedUrl),
  ]);
  function addFinding(
    page: AuditPage,
    category: "Metadata" | "Indexability",
    message: string,
  ) {
    page.issues.push(message);
    page.findings?.push({ category, message });
  }
  for (const page of pages) {
    const requested = page.discovery!.requestedUrl;
    page.sitemapListed =
      sitemap.file.state === "available"
        ? sitemap.urls.has(page.url) || sitemap.urls.has(requested)
        : undefined;
    if (
      page.sitemapListed &&
      page.state === "html" &&
      page.issues.includes("Noindex directive present")
    )
      addFinding(page, "Indexability", "Sitemap-listed page declares noindex");
    if (requested !== page.url && sitemap.urls.has(requested))
      addFinding(page, "Indexability", "Sitemap URL redirects to another URL");
  }
  const html = pages.filter((page) => page.state === "html");
  for (const [field, label] of [
    ["title", "title"],
    ["description", "meta description"],
  ] as const) {
    const duplicates = new Map<string, AuditPage[]>();
    for (const page of html) {
      const value = page[field].trim().replace(/\s+/g, " ").toLowerCase();
      if (!value) continue;
      const group = duplicates.get(value) ?? [];
      group.push(page);
      duplicates.set(value, group);
    }
    for (const group of duplicates.values())
      if (group.length > 1)
        for (const page of group)
          addFinding(page, "Metadata", `Duplicate ${label} in this scan`);
  }
  const stopped =
    audited.size >= target
      ? "target"
      : available() || discovered >= discoveryLimit
        ? "limit"
        : "exhausted";
  const common = new Map<string, number>();
  let findingsCount = 0;
  for (const page of pages)
    for (const issue of page.issues) {
      findingsCount++;
      common.set(issue, (common.get(issue) ?? 0) + 1);
    }
  const top = [...common]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([issue, count]) => `${issue} (${count})`);
  return {
    provider: crawler.name,
    at: new Date().toISOString(),
    pages,
    files: { robots: robots.file, sitemap: sitemap.file, llms },
    sitemap:
      sitemap.file.state === "available"
        ? true
        : sitemap.file.state === "unverified"
          ? null
          : false,
    crawl: {
      minimum,
      target,
      audited: audited.size,
      discovered: knownUrls.size,
      stopped,
    },
    summary: `${audited.size} HTML pages audited across ${pages.length} crawl nodes. ${findingsCount} page findings${top.length ? `: ${top.join(", ")}` : ""}. robots.txt ${robots.file.state}, sitemap ${sitemap.file.state}, llms.txt ${llms.state}.`,
  };
}
