import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { identity } from "../src/auth.ts";
import { config } from "../src/config.ts";
test("official Clerk verifier enforces signature, expiry, issuer, audience and authorized party", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  config.CLERK_JWT_KEY = publicKey
    .export({ type: "spki", format: "pem" })
    .toString();
  config.CLERK_SECRET_KEY = "unused-in-local-verification";
  config.CLERK_ISSUER = "https://clerk.example";
  config.CLERK_AUDIENCE = "marrai-api";
  const now = Math.floor(Date.now() / 1000);
  const jwt = (overrides: object = {}) => {
    const enc = (v: object) =>
      Buffer.from(JSON.stringify(v)).toString("base64url");
    const body =
      enc({ alg: "RS256", kid: "local", typ: "JWT", cat: "cl_B7d4PD111AAA" }) +
      "." +
      enc({
        iss: config.CLERK_ISSUER,
        sub: "user_test",
        sid: "sess_test",
        iat: now - 5,
        nbf: now - 5,
        exp: now + 60,
        azp: config.FRONTEND_ORIGINS[0],
        aud: config.CLERK_AUDIENCE,
        ...overrides,
      });
    return (
      "Bearer " +
      body +
      "." +
      sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")
    );
  };
  assert.equal(await identity.verify(jwt()), "user_test");
  for (const changes of [
    { iss: "https://else.example" },
    { exp: now - 150 },
    { azp: "https://else.example" },
    { aud: "other" },
  ])
    await assert.rejects(identity.verify(jwt(changes)));
  await assert.rejects(identity.verify(jwt() + "extra"));
});
