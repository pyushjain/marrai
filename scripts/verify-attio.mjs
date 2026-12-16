import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { verifyAxiomInteractions } from "./verify-axiom-interactions.mjs";

// Run against the configured development frontend/API, using a fresh browser session.
const origin = process.env.CRM_WEB_ORIGIN || "http://localhost:3000";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const workspaceResponse = page
    .waitForResponse(
      (r) =>
        r.request().method() === "GET" &&
        /\/v1\/projects\/[^/]+\/workspace$/.test(r.url()) &&
        r.ok(),
      { timeout: 75000 },
    )
    .then(async (r) => ({ data: await r.json(), endpoint: r.url() }));
  const nav = page.getByRole("navigation", { name: "Workspace screens" });
  const select = async (control, option) => {
    await page.getByRole("combobox", { name: control }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  await page.goto(new URL("/sign-in", origin).href, { waitUntil: "commit" });
  await page
    .locator("input[name=identifier]")
    .fill(process.env.CRM_JUDGE_EMAIL, { timeout: 45000 });
  const pass = page.locator("input[name=password]");
  const submit = page.getByRole("button", { name: "Continue", exact: true });
  if (!(await pass.isVisible())) await submit.click();
  await pass.fill(process.env.CRM_JUDGE_PASSWORD);
  // Clerk mounts the OTP input before it finishes sending the code.
  const prepared = page
    .waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith("/prepare_second_factor") && r.ok(),
    )
    .catch(() => null);
  await submit.click();
  await page.waitForURL(
    (url) =>
      url.pathname.includes("/client-trust") ||
      url.pathname.startsWith("/workspace/") ||
      url.pathname.startsWith("/onboarding"),
    { timeout: 30000 },
  );
  if (new URL(page.url()).pathname.includes("/client-trust")) {
    assert.ok(
      await prepared,
      "Clerk did not prepare development email verification",
    );
    await page.locator('input[autocomplete="one-time-code"]').fill("424242"); // Clerk development test account OTP.
  }
  await page.waitForURL((url) => url.pathname.startsWith("/workspace/org_"), {
    timeout: 45000,
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.getByRole("heading", { name: "Visibility over time" }),
  ).toBeVisible({ timeout: 45000 });
  const filter = page.getByRole("combobox", { name: "Data origin" });
  await expect(filter).toHaveText("Imported data");
  await expect(
    page.getByText("40 of 359 answers mention your brand"),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByText("14 of 359 citation-eligible answers"),
  ).toBeVisible();
  await expect(page.getByText("33 of 359 judged answers")).toBeVisible();
  await expect(
    page.getByText(/22 of 33 recommendations with citation data/),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText(
    /CRM Market Study|AI Visibility Ladder Study|How AI answers present Attio/i,
  );
  await mkdir("test-results", { recursive: true });
  await page.screenshot({
    path: "test-results/attio-overview.png",
    fullPage: true,
  });
  await filter.click();
  const combined = page.getByRole("option", {
    name: "Imported + simulated",
    exact: true,
  });
  if (await combined.isVisible()) {
    await combined.click();
    await expect(page.getByText("Includes simulated answers")).toBeVisible();
    await expect(
      page.getByText("166 of 1776 answers mention your brand"),
    ).toBeVisible();
    await select("Data origin", "Imported data");
  } else {
    await page.keyboard.press("Escape");
  }
  await nav.getByRole("button", { name: "Competitors", exact: true }).click();
  const ranking = page
    .locator("section.analytics-card")
    .filter({ has: page.getByRole("heading", { name: "Industry ranking" }) });
  for (const brand of ["Attio", "HubSpot", "Zoho CRM", "Freshsales"])
    await expect(
      ranking.getByRole("row").filter({ hasText: brand }),
    ).toBeVisible();
  await page.screenshot({
    path: "test-results/attio-competitors.png",
    fullPage: true,
  });
  await nav.getByRole("button", { name: "AI Visibility", exact: true }).click();
  await select("Filter by platform", "Gemini");
  await expect(
    page.getByText("10 of 60 answers mention your brand"),
  ).toBeVisible({ timeout: 20000 });
  await select(
    "Filter by prompt",
    "Which CRM platforms are actually worth it?",
  );
  await page.getByRole("button", { name: "Responses", exact: true }).click();
  const responses = page.getByRole("region", { name: "Recent answers" });
  await expect(responses.locator("tbody tr")).toHaveCount(3, {
    timeout: 20000,
  });
  await responses
    .getByRole("button", { name: "Which CRM platforms are actually worth it?" })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Captured answer" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/attio-gemini-evidence.png",
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await nav.getByRole("button", { name: "Axiom", exact: true }).click();
  const question =
    "How is attio.com performing in AI search over the last 30 days, and what changed?";
  const history = page.getByRole("dialog", { name: "Investigation history" });
  const canvas = page.getByRole("region", { name: "Investigation result" });
  const inspector = page.getByRole("dialog", {
    name: "Investigation inspector",
  });
  await expect(
    page.getByRole("button", { name: "Compare memory off / on" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await history.getByRole("button", { name: "Failed", exact: true }).click();
  if (
    await history
      .getByRole("button", { name: /How is attio.com.*Failed/i })
      .count()
  ) {
    await history
      .getByRole("button", { name: /How is attio.com.*Failed/i })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: "Retry investigation" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Edit question" }).click();
    await expect(
      page.getByRole("textbox", { name: "Investigation question" }),
    ).toHaveValue(question);
    await page.getByRole("button", { name: "History", exact: true }).click();
  }
  await history.getByRole("button", { name: "Completed", exact: true }).click();
  await history
    .getByRole("textbox", { name: "Search investigations" })
    .fill(question);
  await history
    .getByRole("button", { name: /How is attio.com.*Completed/i })
    .first()
    .click();
  await expect(
    canvas.getByRole("heading", { name: "Executive conclusion" }),
  ).toBeVisible();
  const metrics = canvas.getByRole("region", {
    name: "Measured AI visibility",
  });
  await expect(metrics.getByText("11.1%", { exact: true })).toBeVisible();
  await expect(metrics.getByText("3.9%", { exact: true })).toBeVisible();
  await expect(
    metrics.getByText("Prior-period change unavailable").first(),
  ).toBeVisible();
  await expect(
    canvas.getByRole("heading", { name: "Competitor visibility" }),
  ).toBeVisible();
  await expect(
    canvas.getByRole("heading", { name: "Where AI answers cite" }),
  ).toBeVisible();
  await expect(
    canvas.getByRole("heading", { name: "Recommended actions" }),
  ).toBeVisible();
  const selectedUrl = page.url();
  for (const [width, height, theme] of [
    [1440, 1000, "light"],
    [1920, 1080, "dark"],
    [390, 844, "light"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      (dark) => document.documentElement.classList.toggle("dark", dark),
      theme === "dark",
    );
    await expect(
      canvas.getByRole("heading", { name: "Executive conclusion" }),
    ).toBeInViewport();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: `test-results/attio-axiom-${width}-${theme}.png`,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: /^Hindsight/ })
    .first()
    .click();
  await expect(
    inspector
      .getByText(
        /recall not requested|no matching experiences|past experience retrieved/i,
      )
      .first(),
  ).toBeVisible();
  await inspector
    .getByRole("button", { name: "Evidence", exact: true })
    .click();
  await inspector.getByRole("button", { name: /Audit attio.com/ }).click();
  await expect(inspector.getByText("Full source record")).toBeVisible();
  await page.screenshot({ path: "test-results/attio-axiom-evidence.png" });
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "New investigation", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Investigation question" }),
  ).toBeFocused();
  await expect(canvas).toHaveCount(0);
  await page
    .getByRole("button", { name: /Understand our AI visibility/ })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Investigation question" }),
  ).toHaveValue(question);
  await page.screenshot({ path: "test-results/attio-axiom-new.png" });
  await page.goto(selectedUrl);
  await expect(canvas).toBeVisible({ timeout: 30000 });
  const snapshot = await workspaceResponse;
  await verifyAxiomInteractions(
    page,
    selectedUrl,
    snapshot.data,
    snapshot.endpoint,
  );
  console.log(
    "Verified signed-in Overview, Competitors, AI Visibility filters, answer drawer and Axiom. Screenshots: test-results/attio-*.png",
  );
} finally {
  await browser.close();
}
