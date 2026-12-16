import { expect, test } from "@playwright/test";
test("marketing landing is visible and unauthenticated visitors cannot open a workspace", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/workspace/org_Unauthenticated");
  await expect(page).toHaveURL(/\/(sign-in|onboarding)/);
  await expect(
    page.getByRole("navigation", { name: "Workspace screens" }),
  ).toHaveCount(0);
});

test("preview connects a chart observation to a question and a memory source", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/v1/projects")) calls.push(request.url());
  });
  await page.goto("/demo");
  await expect(page.getByText("Synthetic preview · Read only")).toBeVisible();
  await expect(page.getByText("62.9%")).toBeVisible();
  const legend = page.getByRole("button", { name: "Citation rate" });
  await legend.click();
  await expect(legend).toHaveAttribute("aria-pressed", "false");
  await legend.click();
  await page.locator("rect.cursor-crosshair").click();
  const dates = page.getByRole("combobox", { name: "Inspect sample date" });
  await expect(dates).not.toHaveValue("");
  await dates.selectOption("2026-12-14");
  await page.getByRole("button", { name: "Investigate" }).click();
  await expect(
    page.getByText(/On 2026-12-14, 4 of 10 responses/),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Memory off" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Memory on" })).toBeVisible();
  await page.getByRole("button", { name: "Source title-test" }).first().click();
  const source = page.getByRole("dialog");
  await expect(source).toContainText("unsuccessful");
  await page.keyboard.press("Escape");
  await expect(source).toHaveCount(0);
  await page.getByRole("button", { name: /Sessions \(/ }).click();
  await expect(page.getByText("Retest the comparison table")).toBeVisible();
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
});

test("workspace navigation fits a narrow screen and filters responses", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/demo");
  for (const name of [
    "Overview",
    "Competitors",
    "Site audit",
    "Strategist",
    "Experiments",
    "Memory",
    "Activity",
    "Settings",
    "Visibility",
  ]) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page
      .getByRole("navigation", { name: "Workspace screens" })
      .getByRole("button", { name, exact: true })
      .click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.body.scrollWidth),
      name,
    ).toBeLessThanOrEqual(375);
  }
  await page
    .getByRole("combobox", { name: "Filter by prompt" })
    .selectOption("prompt-0");
  await expect(
    page.locator("summary").filter({ hasText: "Which shared inbox tools" }),
  ).toHaveCount(5);
});

test("onboarding validates competitors, preserves edits and previews a first prompt", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/v1/")) calls.push(r.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/onboarding");
  await page.getByLabel("Full name").fill("Maya Singh");
  await page.getByText("Marketing", { exact: true }).first().click();
  const next = page.getByRole("button", { name: "Continue" });
  await next.click();
  await expect(page.getByLabel("Website domain")).toHaveAttribute(
    "readonly",
    "",
  );
  await page.getByLabel("Organization name").fill("RelayNest");
  await page.getByLabel("Competitor 1").fill("www.relaynest.example");
  await next.click();
  const validation = page.locator("form").getByRole("alert");
  await expect(validation).toContainText("different domain");
  await page.getByLabel("Competitor 1").fill("rival.example");
  await page.getByRole("button", { name: "Add competitor" }).click();
  await page
    .getByRole("textbox", { name: "Competitor 2" })
    .fill("https://rival.example/pricing");
  await next.click();
  await expect(validation).toContainText("already added");
  await page.getByRole("button", { name: "Remove competitor 2" }).click();
  await next.click();
  const prompt = page.getByRole("textbox", { name: /First tracked prompt/ });
  await expect(prompt).toHaveValue(
    "What are the best alternatives to RelayNest?",
  );
  await prompt.fill("Which shared inbox tools support small teams?");
  await page.getByText("Earn more citations", { exact: true }).first().click();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Competitor 1")).toHaveValue("rival.example");
  await next.click();
  await expect(prompt).toHaveValue(
    "Which shared inbox tools support small teams?",
  );
  await expect(
    page.getByRole("radio", { name: "Earn more citations" }),
  ).toBeChecked();
  await page.getByRole("button", { name: "View sample dashboard" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  expect(calls).toEqual([]);
});

test("site audit connects canvas nodes, discovery files, and filtered crawl results", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/demo");
  await page.getByRole("button", { name: "Site audit", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Crawl explorer" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Findings by category" }),
  ).toBeVisible();
  await expect(page.getByText("13", { exact: true }).first()).toBeVisible();
  await expect(page.locator("canvas")).toBeVisible();
  await page
    .getByRole("button", { name: "Inspect /pricing · Audited", exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Page details" }),
  ).toContainText("Pricing and plans");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByText("103%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Page list" }).click();
  await page
    .getByRole("combobox", { name: "Filter crawl pages" })
    .selectOption("skipped");
  await page.getByRole("button", { name: /integrations\/legacy/ }).click();
  await expect(
    page.getByRole("complementary", { name: "Page details" }),
  ).toContainText("HTTP 404");
  await page
    .getByRole("heading", { name: "llms.txt", exact: true })
    .locator("..")
    .locator("..")
    .getByText("File details")
    .click();
  await expect(
    page.getByText("https://relaynest.example/llms.txt", { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
