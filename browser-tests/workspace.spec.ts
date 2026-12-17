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

test("the future of search lights up while pinned on desktop and mobile", async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const section = page.getByRole("region", { name: /^The future of search/ });
    const panel = section.locator(":scope > div");
    const highlights = section.locator("span[style*='opacity']");
    const firstWord = highlights.first();
    const lastWord = highlights.last();
    const scrollToProgress = (progress: number) =>
      panel.evaluate((element, progress) => {
        const section = element.parentElement!.getBoundingClientRect();
        const travel = section.height - element.getBoundingClientRect().height;
        window.scrollTo(0, window.scrollY + section.top + travel * progress);
      }, progress);

    await expect(firstWord).toHaveCSS("opacity", "0");
    await scrollToProgress(0.5);
    await expect(firstWord).toHaveCSS("opacity", "1");
    await expect(lastWord).toHaveCSS("opacity", "0");
    expect(Math.abs((await panel.boundingBox())!.y)).toBeLessThan(1);
    await scrollToProgress(0.95);
    await expect(lastWord).toHaveCSS("opacity", "1");
    expect(Math.abs((await panel.boundingBox())!.y)).toBeLessThan(1);
    await scrollToProgress(1.25);
    await expect.poll(async () => (await panel.boundingBox())!.y).toBeLessThan(-20);
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  const section = page.getByRole("region", { name: /^The future of search/ });
  await expect(section.locator(":scope > div")).toHaveCSS("position", "static");
  await expect(section.locator("span[style*='opacity']").last()).toHaveCSS("opacity", "1");
});

test("visibility analytics filters, exports, and opens captured evidence", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/v1/projects")) calls.push(request.url());
  });
  await page.goto("/demo");
  await expect(page.getByRole("switch", { name: "Live sync" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Data origin" })).toHaveCount(0);
  await expect(
    page.getByText(/of 450 answers mention your brand/),
  ).toBeVisible();
  await expect(page.getByText(/\d completed answers/)).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1050 });
  const legend = page.getByRole("button", {
    name: "RelayNest You",
    exact: true,
  });
  await legend.click();
  await expect(legend).toHaveAttribute("aria-pressed", "false");
  await legend.click();
  const platform = page.getByRole("combobox", { name: "Filter by platform" });
  await platform.click();
  await page.getByRole("option", { name: "ChatGPT", exact: true }).click();
  await expect(
    page.getByText(/of 150 answers mention your brand/),
  ).toBeVisible();
  await platform.click();
  await page.getByRole("option", { name: "All platforms" }).click();
  await expect(platform).toHaveText("All platforms");
  await expect(
    page.getByText(/of 450 answers mention your brand/),
  ).toBeVisible();
  await platform.click();
  await page.getByRole("option", { name: "ChatGPT", exact: true }).click();
  const range = page.getByRole("combobox", { name: "Date range" });
  await range.press("Space");
  const dates = page.getByRole("listbox", { name: "Date range" });
  await expect(
    dates.getByRole("option", { name: "Last 30 days", selected: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(range).toBeFocused();
  await expect(dates).toHaveCount(0);
  await range.press("Space");
  await expect(dates.getByRole("option", { name: "Last 30 days", selected: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(dates.getByRole("option", { name: "Last 7 days" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(range).toHaveText("Last 7 days");
  await expect(
    page.getByText(/of 35 answers mention your brand/),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(
    "visibility-2026-12-10-2026-12-16.csv",
  );
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString()).toContain('"chatgpt","All markets"');
  await page.getByRole("button", { name: "Position", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search citation sources" })
    .fill("reddit");
  await expect(page.locator(".source-link")).toHaveCount(1);
  await page
    .getByRole("button", {
      name: "Inspect answers: Which shared inbox tools work for small teams?",
      exact: true,
    })
    .click();
  const answers = page.getByRole("region", { name: "Recent answers" });
  await expect(answers.locator("tbody tr")).toHaveCount(7);
  await answers
    .getByRole("button", {
      name: "Which shared inbox tools work for small teams?",
      exact: true,
    })
    .first()
    .click();
  const source = page.getByRole("dialog");
  await expect(
    source.getByRole("heading", { name: "Captured answer" }),
  ).toBeVisible();
  await expect(
    source.getByRole("heading", { name: /Citations/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(source).toHaveCount(0);
  await page.getByRole("button", { name: "Back to overview" }).click();
  await expect(
    page.getByRole("heading", { name: "Visibility over time" }),
  ).toBeVisible();
  await expect(platform).toHaveText("ChatGPT");
  await expect(
    page.getByRole("combobox", { name: "Filter by prompt" }),
  ).toHaveText("Which shared inbox tools work for small teams?");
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
    "Site Audit",
    "Axiom",
    "Activity",
    "Settings",
    "AI Visibility",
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
  const prompt = page.getByRole("combobox", { name: "Filter by prompt" });
  await prompt.click();
  const prompts = page.getByRole("listbox", { name: "Filter by prompt" });
  await expect(prompts).toBeInViewport({ ratio: 1 });
  const option = prompts.getByRole("option", {
    name: "Which shared inbox tools work for small teams?",
    exact: true,
  });
  await expect(option).toBeInViewport({ ratio: 1 });
  await option.click();
  await page.getByRole("button", { name: "Responses", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Recent answers" })
      .locator("tbody tr")
      .filter({ hasText: "Which shared inbox tools" }),
  ).toHaveCount(25);
});

test("workspace tabs survive reload and follow browser history", async ({
  page,
}) => {
  await page.goto("/demo?ref=workspace");
  const nav = page.getByRole("navigation", { name: "Workspace screens" });
  const heading = (name: string) =>
    page.getByRole("heading", { name, level: 1 });

  await nav.getByRole("button", { name: "AI Visibility", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\?ref=workspace&tab=ai-visibility$/);
  await page.reload();
  await expect(heading("AI Visibility")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Visibility over time" }),
  ).toBeVisible();

  await nav.getByRole("button", { name: "Competitors", exact: true }).click();
  await expect(page).toHaveURL(/tab=competitors$/);
  await page.reload();
  await expect(heading("Competitors")).toBeVisible();

  await page.goBack();
  await expect(heading("AI Visibility")).toBeVisible();
  await page.goForward();
  await expect(heading("Competitors")).toBeVisible();
  await nav.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/\/demo\?ref=workspace$/);
  await page.getByRole("button", { name: "Investigate with Axiom" }).click();
  await expect(heading("Axiom")).toBeVisible();
  await expect(
    page.getByText("Read-only preview", { exact: true }),
  ).toBeVisible();
  await page.goto("/demo?tab=strategist");
  await expect(heading("Axiom")).toBeVisible();
  for (const retired of ["knowledge", "memory", "integrations"]) {
    await page.goto(`/demo?tab=${retired}`);
    await expect(heading("Overview")).toBeVisible();
  }
  await expect(nav.getByRole("button", { name: /^(Knowledge|Integrations)$/ })).toHaveCount(0);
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
  await page.getByRole("button", { name: "Site Audit", exact: true }).click();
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
  await page.getByRole("combobox", { name: "Filter crawl pages" }).click();
  await page.getByRole("option", { name: "Other crawl outcomes" }).click();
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
