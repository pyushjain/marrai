import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.ts";
test("liveness does not require provider keys", async () => {
  const app = await buildApp();
  try {
    assert.equal((await app.inject("/health")).json().status, "ok");
  } finally {
    await app.close();
  }
});
