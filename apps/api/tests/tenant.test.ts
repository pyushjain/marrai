import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.ts";
import { ApiError } from "../src/errors.ts";
import { parseProjectForm } from "../../../src/lib/project.ts";

test("onboarding normalizes hosts and rejects duplicate competitors", () => {
  const f = new FormData();
  f.set("domain", "https://www.MarRai.com/path");
  f.set("competitor1", "alpha.example");
  assert.equal(parseProjectForm(f).project?.domain, "marrai.com");
  f.set("competitor2", "www.alpha.example");
  assert.ok(parseProjectForm(f).errors?.competitor2);
});
test("project authorization precedes storage; posted tenant fields grant no access", async () => {
  const app = await buildApp({
    verify: async (h) => {
      if (h !== "Bearer valid")
        throw new ApiError(401, "unauthorized", "Invalid");
      return "user_a";
    },
    member: async (_, org) => {
      if (org !== "org_A") throw new ApiError(403, "forbidden", "Wrong org");
    },
    metadata: async () => {
      throw Error("unreachable");
    },
    organizations: async () => [],
  });
  try {
    assert.equal((await app.inject("/v1/projects/org_A")).statusCode, 401);
    assert.equal(
      (
        await app.inject({
          url: "/v1/projects/org_B",
          headers: { authorization: "Bearer valid" },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          url: "/v1/projects",
          method: "POST",
          headers: { authorization: "Bearer valid" },
          payload: { organizationId: "org_B" },
        })
      ).statusCode,
      403,
    );
  } finally {
    await app.close();
  }
});
