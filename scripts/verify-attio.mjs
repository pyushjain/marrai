import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

// Run against the configured development frontend/API, using a fresh browser session.
const origin = process.env.CRM_WEB_ORIGIN || "http://localhost:3000";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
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
  await expect(
    page.getByRole("button", { name: "Compare memory off / on" }),
  ).toBeVisible();
  const investigations = page.getByRole("complementary", {
    name: "Investigations",
    exact: true,
  });
  await investigations
    .getByRole("button", {
      name: /Why do AI engines recommend Attio without citing its website/i,
    })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Investigation details" }),
  ).toContainText("Generated and validated action plan");
  await expect(
    page.getByRole("button", { name: "Propose experiment" }),
  ).toBeVisible();
  console.log(
    "Verified signed-in Overview, Competitors, AI Visibility filters, answer drawer and Axiom. Screenshots: test-results/attio-*.png",
  );
} finally {
  await browser.close();
}
