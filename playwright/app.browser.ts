import { test, expect } from "@playwright/test";

test.describe("LingkarKarya Club Browser E2E", () => {
  test("homepage renders main heading, navigation links, and health endpoint", async ({
    page,
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);
    const healthJson = await healthRes.json();
    expect(["ok", "degraded"]).toContain(healthJson.status);

    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Konten/i }).first()
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Forum/i }).first()
    ).toBeVisible();
  });

  test("404 fallback page renders cleanly for unknown routes", async ({
    page,
  }) => {
    const response = await page.goto("/route-does-not-exist-404");
    expect(response?.status()).toBe(404);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('a[href="/"]')).toBeVisible();
  });

  test("pricing page toggles monthly and annual billing cleanly", async ({
    page,
  }) => {
    await page.goto("/langganan");
    await expect(page.locator("h1")).toBeVisible();
    await page.getByRole("button", { name: /Tahunan/i }).click();
    await expect(page.getByText(/Hemat 20%/i).first()).toBeVisible();
  });
});
