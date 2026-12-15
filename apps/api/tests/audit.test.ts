import test from "node:test";
import assert from "node:assert/strict";
import { safeUrl, publicAddress, auditPage } from "../src/providers/crawl.ts";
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
