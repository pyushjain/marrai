import test from "node:test";
import assert from "node:assert/strict";
import { bank } from "../src/providers/memory.ts";
import { classify } from "../src/providers/status.ts";
test("bank names isolate project UUIDs and synthetic environments", () => {
  const a = { id: crypto.randomUUID(), demo: false };
  assert.notEqual(bank(a), bank({ ...a, id: crypto.randomUUID() }));
  assert.notEqual(bank(a), bank({ ...a, demo: true }));
  assert.throws(() => bank({ ...a, id: "client-supplied" }));
});
test("provider failures remain distinguishable and redact raw error details", () => {
  assert.equal(classify({ statusCode: 401 }), "authentication_failed");
  assert.equal(classify({ statusCode: 429 }), "quota_or_rate_limited");
  assert.equal(
    classify(new DOMException("timeout", "TimeoutError")),
    "temporarily_unavailable",
  );
});
