import test from "node:test";
import assert from "node:assert/strict";
import {
  safeUrl,
  publicAddress,
  auditPage,
  type CrawlProvider,
} from "../src/providers/crawl.ts";
import { audit } from "../src/providers/audit.ts";
test("crawl boundary rejects non-public addresses, off-site redirects, credentials and ports", () => {
  for (const ip of [
    "127.0.0.1",
    "10.8.8.8",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::5",
    "2001:db8::1",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.ok(publicAddress("93.184.216.34"));
  for (const url of [
    "https://other.example/a",
    "https://x@site.example",
    "http://site.example:4000",
    "file://site.example/tmp",
  ])
    assert.throws(() => safeUrl(new URL(url), "site.example"));
});
test("audit findings come from the fetched document", () => {
  const r = auditPage(
    {
      status: 200,
      url: "https://site.example",
      html: '<title>Example</title><h1>Hello</h1><script type="application/ld+json">{</script><a href="/compare">Compare</a>',
    },
    "site.example",
  );
  assert.deepEqual(r.issues, ["Missing description", "Invalid JSON-LD syntax"]);
  assert.deepEqual(r.links, ["https://site.example/compare"]);
});

const base = "https://site.example";
function fixture(
  routes: Record<
    string,
    { html: string; status?: number; contentType?: string; redirect?: string }
  >,
) {
  const calls: string[] = [];
  const crawler: CrawlProvider = {
    name: "fixture",
    async page(url, _domain, beforeRequest) {
      const route = routes[url.pathname];
      calls.push(url.pathname);
      if (route?.redirect) {
        const final = new URL(route.redirect, url);
        await beforeRequest?.(final);
        return {
          url: final.href,
          status: 200,
          html: routes[final.pathname]?.html ?? "",
          redirectCount: 1,
        };
      }
      return {
        url: url.href,
        status: route?.status ?? (route ? 200 : 404),
        html: route?.html ?? "",
        contentType: route?.contentType,
      };
    },
  };
  return { crawler, calls };
}

const html = (name: string, links: string[] = []) =>
  `<title>${name}</title><meta name="description" content="Example"><h1>${name}</h1>${links.map((link) => `<a href="${link}">${link}</a>`).join("")}`;
const urlset = (paths: string[]) =>
  `<urlset>${paths.map((path) => `<url><loc>${base}${path}</loc></url>`).join("")}</urlset>`;

test("crawl reaches its target through links and nested sitemaps, keeping first-discovery ancestry", async () => {
  const entries = Array.from({ length: 23 }, (_, index) => `/sitemap-${index}`);
  const { crawler } = fixture({
    "/": {
      html: html("Home", ["/docs", "/broken", "/private", "/docs#start"]),
    },
    "/docs": { html: html("Docs", ["/docs/setup"]) },
    "/docs/setup": { html: html("Setup") },
    "/private": { html: html("Private") },
    "/llms.txt": { html: "# Example\n\n## Docs\n- [Setup](/docs/setup)" },
    "/robots.txt": {
      html: `User-agent: *\nDisallow: /private\nSitemap: ${base}/index.xml`,
    },
    "/index.xml": {
      html: `<sitemapindex><sitemap><loc>${base}/child.xml</loc></sitemap></sitemapindex>`,
    },
    "/child.xml": { html: urlset(entries) },
    ...Object.fromEntries(entries.map((path) => [path, { html: html(path) }])),
  });
  const result = await audit("site.example", crawler);
  assert.equal(result.crawl?.minimum, 10);
  assert.equal(result.crawl?.audited, 20);
  assert.equal(result.crawl?.stopped, "target");
  assert.equal(
    result.pages.find((page) => page.url.endsWith("/broken"))?.state,
    "http_error",
  );
  assert.equal(
    result.pages.find((page) => page.url.endsWith("/private"))?.state,
    "blocked",
  );
  assert.equal(
    result.pages.filter((page) => page.url.endsWith("/docs")).length,
    1,
  );
  assert.deepEqual(
    result.pages.find((page) => page.url.endsWith("/docs/setup"))?.discovery,
    {
      requestedUrl: base + "/docs/setup",
      parentUrl: base + "/docs",
      depth: 2,
      source: "link",
    },
  );
  assert.equal(
    result.pages.find((page) => page.url.endsWith("/sitemap-0"))?.discovery
      ?.source,
    "sitemap",
  );
  assert.equal(result.files?.sitemap.state, "available");
  assert.match(result.files?.llms.detail ?? "", /1 listed links/);
});

test("robots matching is applied before a page or redirect and short crawls stay truthful", async () => {
  const { crawler, calls } = fixture({
    "/": {
      html: html("Home", ["/docs/guide", "/docs/guide1", "/jump", "/asset"]),
    },
    "/robots.txt": {
      html: "User-agent: *\nDisallow: /\n\nUser-agent: Marrai-Audit\nDisallow: /docs/*\nAllow: /docs/guide$",
    },
    "/docs/guide": { html: html("Guide") },
    "/jump": { html: "", redirect: "/docs/guide1" },
    "/docs/guide1": { html: html("Blocked") },
    "/asset": { html: "data", contentType: "application/json" },
    "/llms.txt": { html: "<!doctype html><h1>Not a text file</h1>" },
    "/sitemap.xml": { html: "<html>Soft 404</html>" },
  });
  const result = await audit("site.example", crawler);
  assert.equal(result.crawl?.audited, 2);
  assert.equal(result.crawl?.stopped, "exhausted");
  assert.ok(!calls.includes("/docs/guide1"));
  assert.equal(
    result.pages.find((page) => page.url.endsWith("/jump"))?.state,
    "blocked",
  );
  assert.equal(
    result.pages.find((page) => page.url.endsWith("/asset"))?.state,
    "non_html",
  );
  assert.equal(result.files?.llms.state, "invalid");
  assert.equal(result.files?.sitemap.state, "invalid");
});

test("sitemap pages get crawl slots when an initial branch has many broken links", async () => {
  const dead = Array.from({ length: 45 }, (_, index) => `/missing-${index}`);
  const available = Array.from({ length: 20 }, (_, index) => `/guide-${index}`);
  const { crawler } = fixture({
    "/": { html: html("Home", dead) },
    "/sitemap.xml": { html: urlset(available) },
    ...Object.fromEntries(
      available.map((path) => [path, { html: html(path) }]),
    ),
  });
  const result = await audit("site.example", crawler);
  assert.equal(result.pages.length, 40);
  assert.ok((result.crawl?.audited ?? 0) >= 10);
  assert.equal(result.crawl?.stopped, "limit");
});
