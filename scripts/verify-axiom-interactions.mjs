import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";

// Replay the already loaded Attio snapshot. Every write in this check is handled
// in memory, so test decisions never enter the real workspace or its memory bank.
export async function verifyAxiomInteractions(
  page,
  url,
  snapshot,
  workspaceEndpoint,
) {
  const seed = snapshot.investigations.find(
    (row) =>
      row.status === "completed" &&
      row.id === new URL(url).searchParams.get("investigation"),
  );
  assert.ok(seed);
  const sample = structuredClone(seed);
  const approvals = ["record_user_feedback", "audit_competitor"].map(
    (action) => ({
      id: randomUUID(),
      action,
      title:
        action === "record_user_feedback"
          ? "Review the feedback"
          : "Review a competitor audit",
      description: "Browser interaction fixture",
      status: "pending",
      payload: {},
      createdAt: sample.observed_at,
    }),
  );
  sample.body.approvals = approvals;
  sample.body.memoryRecall = "no_matches";
  let run;
  let createCount = 0;
  let rejectLayout = false;
  const mutations = [];
  const projectRoot = workspaceEndpoint.replace(/\/workspace$/, "");
  const origin = new URL(url).origin;
  const mock = async (route) => {
    const { pathname, origin: apiOrigin } = new URL(route.request().url());
    const path = (apiOrigin + pathname).slice(projectRoot.length);
    const method = route.request().method();
    const reply = (json, status = 200) =>
      route.fulfill({
        status,
        json,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
          "access-control-allow-headers":
            "authorization, content-type, idempotency-key",
        },
      });
    if (method === "OPTIONS") return reply({});
    if (!path && method === "POST") return reply(snapshot.project);
    if (path === "/workspace" && method === "GET")
      return reply({
        ...snapshot,
        investigations: [...(run ? [run] : []), sample],
      });
    if (path === "/investigations" && method === "POST") {
      createCount++;
      const { task, parentId } = route.request().postDataJSON();
      run = {
        ...seed,
        id: randomUUID(),
        title: task,
        status: "queued",
        body: { task, parentId },
      };
      return reply(run);
    }
    if (path === `/investigations/${sample.id}` && method === "PATCH") {
      const patch = route.request().postDataJSON();
      mutations.push(patch);
      if (rejectLayout && patch.layout)
        return reply({ error: { message: "Layout write unavailable" } }, 503);
      if (patch.layout) sample.body.layout = patch.layout;
      if (patch.saved !== undefined) sample.body.saved = patch.saved;
      if (patch.title) sample.title = patch.title;
      return reply(sample);
    }
    const approval = approvals.find((a) => path.endsWith(`/approvals/${a.id}`));
    if (approval && method === "POST") {
      const decision = route.request().postDataJSON();
      mutations.push(decision);
      approval.status = decision.decision;
      return reply(sample);
    }
    if (method !== "GET")
      throw Error(
        `Unexpected write during Axiom interaction check: ${method} ${path}`,
      );
    return route.continue();
  };
  await page.route(`${projectRoot}/**`, mock);
  try {
    await page.goto(url);
    const canvas = page.getByRole("region", { name: "Investigation result" });
    const metrics = canvas.getByRole("region", {
      name: "Measured AI visibility",
    });
    await expect(canvas).toBeVisible({ timeout: 30000 });
    const inspector = page.getByRole("complementary", {
      name: "Investigation inspector",
    });
    await inspector
      .getByRole("button", { name: "Memory", exact: true })
      .click();
    await expect(
      inspector.getByRole("heading", { name: "No matching experiences" }),
    ).toBeVisible();
    await inspector
      .getByRole("button", { name: "Evidence", exact: true })
      .click();

    await canvas.getByRole("button", { name: "Layout", exact: true }).click();
    await canvas
      .getByRole("button", { name: "Move Visibility over time down" })
      .press("Enter");
    await expect
      .poll(() =>
        mutations.some(
          (p) =>
            p.layout &&
            p.layout.order.indexOf("card-competitors") <
              p.layout.order.indexOf("card-trend"),
        ),
      )
      .toBe(true);
    await expect(canvas.getByRole("status")).toContainText("Module moved");
    await canvas
      .getByRole("button", { name: "Collapse Measured AI visibility" })
      .click();
    await expect(canvas.getByRole("status")).toContainText("Layout saved");
    await page.reload();
    await expect(
      metrics.getByRole("button", { name: "Expand Measured AI visibility" }),
    ).toBeVisible();
    await expect(
      canvas.locator(".ax-grid > section").nth(1),
    ).toHaveAccessibleName("Competitor visibility");
    rejectLayout = true;
    await metrics
      .getByRole("button", { name: "Expand Measured AI visibility" })
      .click();
    await expect(canvas.getByRole("status")).toContainText(
      "previous layout was restored",
    );
    await expect(
      metrics.getByRole("button", { name: "Expand Measured AI visibility" }),
    ).toBeVisible();
    rejectLayout = false;
    await canvas.getByRole("button", { name: "Layout", exact: true }).click();
    await canvas.getByRole("button", { name: "Reset layout" }).click();
    await expect(canvas.getByRole("status")).toContainText(
      "Default layout restored",
    );

    const save = canvas.getByRole("button", {
      name: sample.body.saved ? "Unsave investigation" : "Save investigation",
      exact: true,
    });
    await save.click();
    await expect
      .poll(() => mutations.some((p) => typeof p.saved === "boolean"))
      .toBe(true);
    await page.getByRole("button", { name: "2 awaiting approval" }).click();
    await inspector.getByRole("button", { name: "Approve feedback" }).click();
    await expect(
      inspector.getByText("Approved", { exact: true }),
    ).toBeVisible();
    await inspector
      .getByRole("button", { name: "Reject", exact: true })
      .click();
    await inspector
      .getByRole("textbox", { name: /Reason for declining/ })
      .fill("Not this cycle");
    await inspector.getByRole("button", { name: "Confirm rejection" }).click();
    await expect(
      inspector.getByText("Rejected", { exact: true }),
    ).toBeVisible();
    assert.deepEqual(
      mutations.filter((p) => p.decision),
      [
        { decision: "approved" },
        { decision: "rejected", reason: "Not this cycle" },
      ],
    );
    await page.keyboard.press("Escape");

    await canvas.getByRole("button", { name: "Actions", exact: true }).click();
    await canvas
      .getByRole("button", { name: "Investigate", exact: true })
      .first()
      .click();
    const followUp = page.getByRole("textbox", { name: "Follow-up question" });
    await expect(followUp).toHaveValue(/^Investigate this recommendation:/);
    await canvas
      .locator(".ax-desk-scroll")
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(followUp).toBeInViewport({ ratio: 1 });
    await followUp.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Investigation queued" }),
    ).toBeVisible();
    assert.equal(run.body.parentId, sample.id);
    await page.getByRole("button", { name: "Parent investigation" }).click();
    await expect(canvas).toBeVisible();
    await page.getByRole("button", { name: "New investigation" }).click();
    const input = page.getByRole("textbox", { name: "Investigation question" });
    await input.fill("Which actions should we consider next?");
    await input.press("Shift+Enter");
    await input.pressSequentially("Focus on citations.");
    const question = "Which actions should we consider next?\nFocus on citations.";
    await expect(input).toHaveValue(question);
    await input.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Investigation queued" }),
    ).toBeVisible();
    assert.equal(createCount, 2);
    assert.equal(run.body.task, question);
    assert.equal(run.body.parentId, undefined);
    run.status = "running";
    await page.getByRole("button", { name: "Refresh workspace" }).click();
    await expect(
      page.getByRole("heading", { name: "Investigation running" }),
    ).toBeVisible();
    run.status = "failed";
    run.body.error = "This fixture did not finish.";
    await expect(
      page.getByRole("button", { name: "Retry investigation" }),
    ).toBeVisible({ timeout: 10000 });
  } finally {
    await page.unroute(`${projectRoot}/**`, mock);
  }
}
