import { expect, test } from "@playwright/test";

test("Axiom preview shows measured visibility and keeps chat read-only", async ({
  page,
}, info) => {
  const projectRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/v1/projects")) {
      projectRequests.push(request.method());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo?tab=axiom");

  const snapshot = page.getByLabel("Current workspace snapshot");
  const visibility = snapshot.getByText("66.2%", { exact: true });
  await expect(visibility).toBeVisible();
  await expect(snapshot.getByText("450", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Read-only preview", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open your workspace" }),
  ).toHaveAttribute("href", "/onboarding");
  await expect(
    page.getByRole("button", { name: "New chat", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Message Axiom" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send message" })).toHaveCount(
    0,
  );

  const history = page.getByRole("complementary", { name: "Chat history" });
  const search = history.getByRole("textbox", { name: "Search chats" });
  await search.fill("unmatched conversation");
  await expect(history.getByText("No chats match this search.")).toBeVisible();
  await search.clear();

  for (const [width, height, dark] of [
    [1440, 900, false],
    [1920, 1080, true],
    [375, 812, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      (enabled) => document.documentElement.classList.toggle("dark", enabled),
      dark,
    );
    await expect(visibility).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`axiom-${width}.png`) });
  }

  const openHistory = page.getByRole("button", { name: "Open chat history" });
  await openHistory.click();
  const chats = page.getByRole("dialog", { name: "Chats", exact: true });
  await expect(
    chats.getByRole("textbox", { name: "Search chats" }),
  ).toBeVisible();
  await expect(
    chats.getByRole("button", { name: "New chat", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(chats).toHaveCount(0);
  await expect(openHistory).toBeFocused();
  expect(projectRequests).toEqual([]);
  expect(errors).toEqual([]);
});
