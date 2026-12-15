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
