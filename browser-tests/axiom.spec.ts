import { expect, test } from "@playwright/test";

test("investigation desk preserves measurement scope, source drill-down and read-only boundaries", async ({
  page,
}, info) => {
  const requests: string[] = [],
    errors: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/v1/projects")) requests.push(r.method());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?tab=axiom");
  const canvas = page.getByRole("region", { name: "Investigation result" });
  const kpis = canvas.getByRole("region", { name: "Measured AI visibility" });
  await expect(kpis.getByText("66.2%", { exact: true })).toBeVisible();
  await expect(kpis.getByText("Not measured", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New chat", exact: true }),
  ).toHaveCount(0);
  const history = page.getByRole("complementary", {
    name: "Chat history",
  });
  await history.getByRole("textbox").fill("unmatched investigation");
  await expect(
    history.getByText("No investigations match these filters."),
  ).toBeVisible();
  await history.getByRole("textbox").fill("citation opportunities");
  await history
    .getByRole("button", {
      name: /RelayNest visibility and citation opportunities/,
    })
    .click();
  await expect(page).toHaveURL(/investigation=relaynest-review/);
  await page.reload();
  const trend = canvas.getByRole("region", { name: "Visibility over time" });
  await trend.getByRole("button", { name: "QueueFern" }).click();
  await trend.getByRole("button", { name: "Trend Table" }).click();
  await expect(
    trend.getByRole("columnheader", { name: "QueueFern" }),
  ).toHaveCount(0);
  await expect(
    trend.getByRole("columnheader", { name: "RelayNest" }),
  ).toBeVisible();
  await trend.getByRole("button", { name: "QueueFern" }).click();
  await trend.getByRole("button", { name: "Trend Chart" }).click();
  const openInspector = page.getByRole("button", {
    name: "Open evidence inspector",
  });
  await openInspector.click();
  const inspector = page.getByRole("dialog", {
    name: "Investigation inspector",
  });
  await inspector.getByRole("button", { name: "Memory", exact: true }).click();
  await expect(
    inspector.getByRole("button", { name: /Recommendation · Retest/ }).first(),
  ).toBeVisible();
  await inspector
    .getByRole("button", { name: "Open original source" })
    .first()
    .click();
  await expect(
    inspector.getByText("Title rewrites left citations unchanged at three in ten answers.", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    canvas.getByRole("button", { name: "Analysis", exact: true }),
  ).toBeEnabled();
  await canvas.getByRole("button", { name: "Actions", exact: true }).click();
  await expect(
    canvas.getByText("Approvals are read-only in preview."),
  ).toBeVisible();
  await expect(
    canvas.getByRole("button", { name: "Approve audit" }),
  ).toHaveCount(0);
  await history
    .getByRole("button", { name: "Benchmark history" })
    .click();
  const compare = page.getByRole("dialog", { name: "Compare memory off / on" });
  for (const name of [
    "Rewrite the comparison page title",
    "Retest the comparison table",
  ])
    await expect(compare.getByRole("heading", { name })).toBeVisible();
  await expect(
    compare.getByRole("button", { name: "Run comparison" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await canvas.getByRole("button", { name: "Analysis", exact: true }).click();
  for (const [width, height, dark] of [
    [1440, 900, false],
    [1920, 1080, true],
    [375, 812, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      (d) => document.documentElement.classList.toggle("dark", d),
      dark,
    );
    await expect(kpis.getByText("66.2%", { exact: true })).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`axiom-${width}.png`) });
  }
  await page
    .getByRole("button", { name: "Open chat history" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Chats", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /^Memory \(\d+\)$/ }),
  ).toBeInViewport({ ratio: 1 });
  await expect(openInspector).toBeInViewport({ ratio: 1 });
  await openInspector.click();
  await inspector.getByRole("button", { name: /Audit RelayNest/ }).click();
  await expect(inspector.getByText("Source record details")).toBeVisible();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
