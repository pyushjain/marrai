import test from "node:test";
import assert from "node:assert/strict";
import { enrollment, primaryOrganization } from "@marrai/contracts";
import {
  workDomain,
  enroll,
  companyFor,
  type Directory,
} from "../src/onboarding.ts";
import { database, openProject, pool, Store, syncProject } from "../src/db.ts";

const verified = (emailAddress: string) => ({
  emailAddress,
  verification: { status: "verified" },
});
test("only verified primary work emails identify a company", () => {
  assert.equal(workDomain(verified("a@Company.COM")), "company.com");
  assert.equal(workDomain(verified("a@team.company.com")), "team.company.com");
  for (const domain of [
    "gmail.com",
    "outlook.com",
    "yahoo.com",
    "proton.me",
    "privaterelay.appleid.com",
    "users.noreply.github.com",
  ]) {
    assert.equal(workDomain(verified("person@" + domain)), null, domain);
  }
  assert.throws(() => workDomain(null), /Verify/);
  assert.throws(
    () =>
      workDomain({
        emailAddress: "a@company.com",
        verification: { status: "unverified" },
      }),
    /Verify/,
  );
});
test("new enrollments cannot nominate a workspace or an email", () => {
  const join = { mode: "join", name: "Asha", role: "SEO" };
  for (const extra of [
    { organizationId: "org_target" },
    { email: "ash@company.com" },
    { role: "org:admin" },
    { name: "  " },
  ])
    assert.equal(enrollment.safeParse({ ...join, ...extra }).success, false);
});
test("legacy accounts resolve to one stable Marrai membership across pages", async () => {
  const rows = [
    ["org_outside", 0],
    ["org_new", 5],
    ["org_old", 1],
  ] as const;
  const result = await primaryOrganization(async (offset) => {
    const [id, createdAt] = rows[offset];
    return {
      data: [
        {
          createdAt,
          organization: {
            id,
            publicMetadata: { marraiProject: id !== "org_outside" },
          },
        },
      ],
      totalCount: 3,
    };
  });
  assert.equal(result, "org_old");
});

test(
  "PostgreSQL: private sites do not claim domains, peers join only their company, setup is idempotent",
  { skip: process.env.MARRAI_TEST_DB !== "1" },
  async () => {
    const host = crypto.randomUUID() + ".example";
    const users = new Map<string, string>(),
      orgs = new Map<string, { name: string; domain: string | null }>();
    const profiles = new Map<string, string>();
    const dir: Directory = {
      async email(user) {
        return verified(
          user +
            "@" +
            (user.startsWith("private")
              ? "gmail.com"
              : user === "outside"
                ? "else.example"
                : host),
        );
      },
      async membership(id) {
        return users.get(id);
      },
      async company(id) {
        const o = orgs.get(id);
        return o?.domain ? { domain: o.domain, name: o.name } : null;
      },
      async profile(user, name, role) {
        profiles.set(user, name + " " + role);
      },
      async create(user, name, project, domain) {
        const id = "org_" + crypto.randomUUID().replaceAll("-", "");
        orgs.set(id, { name, domain });
        users.set(user, id);
        return id;
      },
      async join(user, id) {
        users.set(user, id);
      },
    };
    const me = { name: "Maya", role: "Founder" } as const;
    const create = {
      ...me,
      mode: "create",
      organization: "RelayNest",
      domain: host,
      competitors: ["rival.example"],
      goal: "Grow AI visibility",
      prompt: "Which products stand out?",
    } as const;
    const input = enrollment.parse(create);
    const join = enrollment.parse({
      mode: "join",
      name: "Jun",
      role: "Marketing",
    });
    try {
      const personal = await enroll("private1", input, dir);
      assert.notEqual(await enroll("private2", input, dir), personal);
      assert.deepEqual(await companyFor("owner", dir), {
        domain: host,
        organization: null,
      });
      const [org, retry] = await Promise.all([
        enroll("owner", input, dir),
        enroll("owner", input, dir),
      ]);
      assert.equal(org, retry);
      assert.equal(orgs.size, 3);
      assert.deepEqual(await companyFor("peer", dir), {
        domain: host,
        organization: "RelayNest",
      });
      await assert.rejects(enroll("peer", input, dir), /join/);
      assert.equal(await enroll("peer", join, dir), org);
      assert.equal(profiles.get("peer"), "Jun Marketing");
      assert.equal(await enroll("peer", input, dir), org);
      await assert.rejects(enroll("outside", input, dir), /domain/);
      await assert.rejects(enroll("outside", join, dir), /no longer available/);
      await assert.rejects(
        enroll("private3", join, dir),
        /no longer available/,
      );
      const p = await openProject(org);
      assert.equal(p.profile.brand, "RelayNest");
      assert.equal(p.profile.goals, create.goal);
      assert.deepEqual(p.competitors, create.competitors);
      await syncProject(org, {
        domain: host,
        competitors: [],
        initialPrompt: "Do not replace the first prompt",
      });
      const store = new Store(p);
      assert.deepEqual(
        (await store.list("prompt")).map((r) => r.title),
        [create.prompt],
      );
      assert.equal((await store.list("context")).length, 1);
      assert.equal(
        (
          await database().query(
            "select id from marrai.jobs where project_id=$1 and kind='retain'",
            [p.id],
          )
        ).rowCount,
        1,
      );
    } finally {
      await database().query(
        "delete from marrai.projects where org_id=any($1)",
        [[...orgs.keys()]],
      );
      await pool.end();
    }
  },
);
