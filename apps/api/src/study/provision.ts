import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { z } from "zod";
import { clerk, workspaceFor } from "../auth.ts";
import { config } from "../config.ts";
import { projectSetup, studyKey } from "./dataset.ts";

// Operates only in a development Clerk instance. Never adopt a pre-existing user or org.
export async function provisionJudge() {
  if (!config.CLERK_SECRET_KEY?.startsWith("sk_test_"))
    throw Error(
      "A development Clerk instance is required for the judge login.",
    );
  const file = new URL("../../.env.crm-judge", import.meta.url);
  let login: NodeJS.Dict<string>;
  try {
    login = parseEnv(await readFile(file, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    login = {
      CRM_JUDGE_EMAIL: `marrai.attio.${randomBytes(12).toString("hex")}+clerk_test@example.com`,
      CRM_JUDGE_PASSWORD: randomBytes(24).toString("base64url"),
    };
    await writeFile(
      file,
      `CRM_JUDGE_EMAIL=${login.CRM_JUDGE_EMAIL}\nCRM_JUDGE_PASSWORD=${login.CRM_JUDGE_PASSWORD}\n`,
      { flag: "wx", mode: 0o600 },
    );
  }
  const email = z.email().parse(login.CRM_JUDGE_EMAIL);
  const password = z.string().min(12).parse(login.CRM_JUDGE_PASSWORD);
  const client = clerk();
  const { data: users } = await client.users.getUserList({
    emailAddress: [email],
  });
  if (
    users.length &&
    (users.length !== 1 || users[0].privateMetadata.crmStudy !== studyKey)
  )
    throw Error("Judge address belongs to another account.");
  const user =
    users[0] ??
    (await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: "Marrai",
      lastName: "Judge",
      privateMetadata: {
        crmStudy: studyKey,
        marrai: { name: "Marrai Judge", role: "Marketing" },
      },
    }));
  await client.users.verifyPassword({ userId: user.id, password });
  const prior = await workspaceFor(user.id);
  const org = prior
    ? await client.organizations.getOrganization({ organizationId: prior })
    : await client.organizations.createOrganization({
        name: "Attio",
        createdBy: user.id,
        publicMetadata: { marraiProject: true },
        privateMetadata: { crmStudy: studyKey, project: projectSetup },
      });
  if (
    org.privateMetadata.crmStudy !== studyKey ||
    org.createdBy !== user.id ||
    org.privateMetadata.companyDomain ||
    org.publicMetadata?.marraiProject !== true
  )
    throw Error("Unexpected organization for the study account.");
  if ((await workspaceFor(user.id)) !== org.id)
    throw Error("Judge membership not confirmed.");
  if (org.name === "Attio · CRM Market Study")
    await client.organizations.updateOrganization(org.id, { name: "Attio" });
  return org.id;
}
