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
  await page.goto(new URL("/sign-in", origin).href);
  await page
    .locator("input[name=identifier]")
    .fill(process.env.CRM_JUDGE_EMAIL);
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
  const filter = page.getByLabel('Data origin');
  const combined = await filter.inputValue() === 'combined';
  if (combined) {
    await expect(page.getByText('166 of 1776 answers mention your brand')).toBeVisible();
    await expect(page.getByText('Includes simulated answers')).toBeVisible();
    const mix = page.locator('section.analytics-card').filter({has:page.getByRole('heading',{name:'Sources by type'})});
    for(const name of ['Your website','Competitors','Community','Reference','Other websites']) await expect(mix.getByText(name,{exact:true})).toBeVisible();
    await filter.selectOption('synthetic');
    await expect(page.getByText('126 of 1417 answers mention your brand')).toBeVisible({timeout:20000});
    await filter.selectOption('imported');
  }
  await expect(
    page.getByText("40 of 359 answers mention your brand"),
  ).toBeVisible({timeout:20000});
  await expect(
    page.getByText("14 of 359 citation-eligible answers"),
  ).toBeVisible();
  await expect(page.getByLabel("Data origin")).toHaveValue("imported");
  await expect(page.locator("body")).not.toContainText(
    /CRM Market Study|AI Visibility Ladder Study|How AI answers present Attio/i,
  );
  await mkdir("test-results", { recursive: true });
  if(combined){
    await filter.selectOption('combined');
    await expect(page.getByText('Includes simulated answers')).toBeVisible({timeout:20000});
  }
  await page.screenshot({
    path: "test-results/attio-overview.png",
    fullPage: true,
  });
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
  await nav.getByRole("button", { name: "Visibility", exact: true }).click();
  if(combined) await page.getByLabel('Data origin').selectOption('imported');
  await page.getByLabel("Filter by platform").selectOption("gemini");
  await expect(
    page.getByText("10 of 60 answers mention your brand"),
  ).toBeVisible({ timeout: 20000 });
  await page
    .getByLabel("Filter by prompt")
    .selectOption({ label: "Which CRM platforms are actually worth it?" });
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
  await nav.getByRole("button", { name: "Strategist", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Compare memory off / on" }),
  ).toBeVisible();
  console.log(
    "Verified the standard signed-in Overview, Competitors, Visibility filters, answer drawer and Strategist. Screenshots: test-results/attio-*.png",
  );
} finally {
  await browser.close();
}
