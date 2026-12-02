import { expect, test } from "@playwright/test";

test("pricing says Cubdles is free and offers no checkout", async ({
  page,
}) => {
  await page.goto("/pricing");
  await expect(
    page.getByRole("link", { name: /join free/i }).first(),
  ).toBeVisible();
  await expect(page.getByText(/₹|\/month|upgrade/i)).toHaveCount(0);
});

test("the upgrade page is not reachable", async ({ page }) => {
  await page.goto("/app/upgrade");
  await expect(page).not.toHaveURL(/\/app\/upgrade/);
});

test("refunds is not in the sitemap while payments are off", async ({
  request,
}) => {
  const body = await (await request.get("/sitemap.xml")).text();
  expect(body).toContain("/pricing");
  expect(body).not.toContain("/refunds");
});

for (const path of [
  "/admin/members",
  "/admin/watchlist",
  "/admin/support",
  "/admin/members/00000000-0000-0000-0000-000000000001",
]) {
  test(`${path} needs a signed-in staff member`, async ({ page }) => {
    const res = await page.goto(path);
    const url = page.url();
    expect(url.includes("/login") || res?.status() === 404).toBe(true);
  });
}

test("a malformed member id is a 404", async ({ page }) => {
  const res = await page.goto("/admin/members/not-a-uuid");
  expect(res?.status()).toBe(404);
});
