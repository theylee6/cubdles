import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES: [string, RegExp][] = [
  ["/", /held than swiped/i],
  ["/how-it-works", /unhurried by design/i],
  ["/about", /affection deserves a place/i],
  ["/pricing", /free to fall for someone/i],
  ["/safety", /warm doesn't mean careless/i],
  ["/faq", /questions, answered/i],
  ["/contact", /love to hear from you/i],
  ["/guidelines", /be kind, be real, ask first/i],
  ["/terms", /terms and conditions/i],
  ["/refunds", /refunds and cancellation/i],
  ["/privacy", /privacy policy/i],
  ["/join", /come on in/i],
  ["/login", /welcome back/i],
];

for (const [path, heading] of PAGES) {
  test(`${path} renders, has one h1 and no accessibility violations`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("legal pages are clearly marked as drafts", async ({ page }) => {
  for (const path of ["/terms", "/privacy", "/guidelines"]) {
    await page.goto(path);
    await expect(page.getByText("Draft — pending legal review")).toBeVisible();
  }
});

test("header navigation works on every viewport", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: isMobile ? "Main mobile" : "Main" }).getByRole("link", { name: "Safety" }).click();
  await expect(page).toHaveURL(/\/safety$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/careless/i);
});

test("unknown pages return a friendly 404", async ({ page }) => {
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /wandered off/i })).toBeVisible();
});

test("sign-up validates input on the server and explains each problem", async ({ page }) => {
  await page.goto("/join");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(page.getByText("You must be 18 or older to join Cubdles.")).toBeVisible();
  await expect(page.getByText("Please accept the Terms and Privacy Policy.")).toBeVisible();
});

test("protected member area redirects or explains when signed out", async ({ page }) => {
  await page.goto("/app");
  // With Supabase configured the proxy redirects to /login; without it, the page says accounts aren't connected.
  await expect(page.getByText(/welcome back|accounts aren't connected yet/i).first()).toBeVisible();
});

test("pricing never shows hardcoded prices when no plans are configured", async ({ page }) => {
  await page.goto("/pricing");
  const notice = page.getByText("Membership prices aren't published yet");
  const plans = page.getByRole("list", { name: /prices$/ });
  await expect(notice.or(plans.first())).toBeVisible();
});

test("profile set-up requires signing in", async ({ page }) => {
  for (const path of ["/onboarding", "/onboarding/photos"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?next=%2Fonboarding/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/welcome back/i);
  }
});

test("unknown onboarding steps are 404s", async ({ page }) => {
  const res = await page.goto("/onboarding/not-a-step");
  expect(res?.status()).toBe(404);
});

test("member pages require signing in", async ({ page }) => {
  for (const path of ["/app/discover", "/app/likes", "/app/matches", "/app/me", "/app/me/edit/photos", "/app/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?next=/);
  }
});

test("unknown edit sections are 404s", async ({ page }) => {
  const res = await page.goto("/app/me/edit/birthday");
  expect(res?.status()).toBe(404);
});

test("the purge job refuses requests without the cron secret", async ({ request }) => {
  const res = await request.get("/api/cron/purge-accounts");
  expect(res.status()).toBe(401);
});

test("safety page explains country advisories and background checks", async ({ page }) => {
  await page.goto("/safety");
  await expect(page.locator("#travel-and-local-laws")).toBeVisible();
  await expect(page.locator("#background-checks")).toBeVisible();
});

test("email links without a valid code or token land on login with a clear message", async ({ page }) => {
  await page.goto("/auth/confirm?next=/app");
  await expect(page).toHaveURL(/\/login\?error=link/);
  await expect(page.getByText(/expired or was already used/i)).toBeVisible();
});

test("chat links are protected: malformed ids 404, real ones need a login", async ({ page }) => {
  const bad = await page.goto("/app/matches/not-a-real-id");
  expect(bad?.status()).toBe(404);
  await page.goto("/app/matches/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText(/welcome back|accounts aren't connected yet/i).first()).toBeVisible();
});

test("the admin area needs a login and malformed report ids 404", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText(/welcome back|accounts aren't connected yet/i).first()).toBeVisible();
  const bad = await page.goto("/admin/reports/not-an-id");
  expect(bad?.status()).toBe(404);
});

test("server endpoints reject forged calls", async ({ request }) => {
  const webhook = await request.post("/api/webhooks/razorpay", { data: { event: "subscription.activated" }, headers: { "x-razorpay-signature": "forged" } });
  expect(webhook.status()).toBe(401);
  const dispatch = await request.post("/api/notifications/dispatch", { headers: { authorization: "Bearer wrong" } });
  expect(dispatch.status()).toBe(401);
  const unsub = await request.post("/api/unsubscribe?u=00000000-0000-0000-0000-000000000000&k=messages&t=forged");
  expect(unsub.status()).toBe(400);
  const exportData = await request.get("/api/me/export");
  expect(exportData.status()).toBe(401);
});

test("shared-date links: malformed ones 404, unknown or expired ones explain themselves", async ({ page }) => {
  const bad = await page.goto("/d/short");
  expect(bad?.status()).toBe(404);
  await page.goto("/d/" + "a".repeat(32));
  await expect(page.getByRole("heading", { name: /isn.t active/i })).toBeVisible();
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toMatch(/noindex/);
});

test("GIF search is for signed-in members only", async ({ request }) => {
  const res = await request.get("/api/gifs?q=hug");
  expect(res.status()).toBe(401);
});

test("the microphone is allowed for voice notes and GIPHY images are permitted", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["permissions-policy"]).toContain("microphone=(self)");
  expect(res.headers()["content-security-policy"]).toContain("https://*.giphy.com");
});
