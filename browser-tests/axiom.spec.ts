import { expect, test } from "@playwright/test";

test("read-only Axiom opens saved investigations, cited experience and its original source", async ({
  page,
}, info) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/v1/projects")) requests.push(request.method());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/demo?tab=axiom");
  const canvas = page.getByRole("region", { name: "Investigation result" });
  const kpis = canvas.getByRole("region", { name: "Measured AI visibility" });
  await expect(kpis.getByText("66.2%", { exact: true })).toBeVisible();
  await expect(kpis.getByText("Not measured", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New investigation" }),
  ).toHaveCount(0);
  await expect(
    canvas.getByText("Approvals are read-only in preview."),
  ).toBeVisible();
  await expect(
    canvas.getByRole("button", { name: "Approve audit", exact: true }),
  ).toHaveCount(0);

  for (const [width, height, dark] of [
    [1440, 1000, false],
    [1920, 1080, true],
    [390, 844, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      (dark) => document.documentElement.classList.toggle("dark", dark),
      dark,
    );
    await expect(
      canvas.getByRole("heading", { name: "Executive conclusion" }),
    ).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath(`axiom-${width}-${dark ? "dark" : "light"}.png`),
      fullPage: true,
    });
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  const memory = page.getByRole("button", {
    name: /^Hindsight 2 sample experiences/,
  });
  await memory.click();
  const inspector = page.getByRole("dialog", {
    name: "Investigation inspector",
  });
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
  await expect(memory).toBeFocused();

  await page.getByRole("button", { name: "Saved", exact: true }).click();
  const history = page.getByRole("dialog", { name: "Investigation history" });
  await expect(
    history.getByRole("button", { name: "Saved", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await history
    .getByRole("textbox", { name: "Search investigations" })
    .fill("missing investigation");
  await expect(
    history.getByText("No investigations match these filters."),
  ).toBeVisible();
  await history
    .getByRole("textbox", { name: "Search investigations" })
    .fill("citation opportunities");
  await history
    .getByRole("button", {
      name: /RelayNest visibility and citation opportunities/,
    })
    .click();
  await expect(page).toHaveURL(/investigation=relaynest-review/);
  await page.reload();
  await expect(canvas).toBeVisible();

  await page.getByRole("button", { name: "Compare memory off / on" }).click();
  const compare = page.getByRole("dialog", { name: "Compare memory off / on" });
  await expect(
    compare.getByRole("heading", { name: "Rewrite the comparison page title" }),
  ).toBeVisible();
  await expect(
    compare.getByRole("heading", { name: "Retest the comparison table" }),
  ).toBeVisible();
  await expect(
    compare.getByRole("button", { name: "Run comparison" }),
  ).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
