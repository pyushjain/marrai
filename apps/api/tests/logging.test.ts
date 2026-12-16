import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("provider and request logs share an ID and omit sensitive inputs", () => {
  const output = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
        import assert from "node:assert/strict";
        import { buildApp } from "./src/app.ts";
        import { call, configured } from "./src/providers/status.ts";

        const app = await buildApp();
        configured.hindsight = true;
        app.post("/logging-test/:id", () =>
          call("hindsight", "recall", () => {
            const err = new Error("secret-upstream-body\\n    at secret-fake-frame");
            throw Object.assign(err, { statusCode: 401 });
          }),
        );

        try {
          const response = await app.inject({
            method: "POST",
            url: "/logging-test/secret-path?key=secret-query",
            headers: { authorization: "Bearer secret-token", cookie: "token=secret-cookie" },
            payload: { prompt: "secret-prompt" },
          });
          assert.equal(response.statusCode, 502);
          assert.match(response.headers["x-request-id"], /^[a-f0-9-]{36}$/);
          assert.equal(response.json().error.code, "authentication_failed");
          console.log(JSON.stringify({ responseRequestId: response.headers["x-request-id"] }));
        } finally {
          await app.close();
        }
      `,
    ],
    {
      cwd: new URL("../", import.meta.url),
      encoding: "utf8",
      env: { ...process.env, LOG_FORMAT: "json", LOG_LEVEL: "info" },
    },
  );

  assert.doesNotMatch(output, /secret-/);
  const records = output
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const provider = records.find(({ event }) => event === "provider.call");
  const request = records.find(({ event }) => event === "http.request");
  const response = records.find(({ responseRequestId }) => responseRequestId);
  assert.equal(provider.requestId, response.responseRequestId);
  assert.equal(request.requestId, response.responseRequestId);
  assert.equal(provider.provider, "hindsight");
  assert.equal(provider.operation, "recall");
  assert.equal(provider.err.statusCode, 401);
  assert.ok(provider.err.frames.length > 0);
  assert.equal(request.route, "/logging-test/:id");
  assert.equal(request.level, "error");
  assert.equal(request.statusCode, 502);
});
