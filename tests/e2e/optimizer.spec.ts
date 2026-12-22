import { test, expect } from "@playwright/test";
import { mkdirSync } from "fs";
import path from "path";

const SCREENSHOT_DIR = path.join(process.cwd(), "docs", "screenshots");

test("end-to-end cost audit, persistence, AI manual fallback, and zero-PII public report", async ({
  page,
  request,
}) => {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  // 1. Verify hero & initial state
  await expect(
    page.getByRole("heading", { name: /Stop overpaying 40–80%/i })
  ).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "01-landing-intake.png"),
    fullPage: false,
  });

  // 2. Verify AI intake graceful manual fallback when no key is configured
  await page.getByRole("button", { name: /Support bot \+ nightly tagger/i }).click();
  await page.getByRole("button", { name: /Parse into Workload Table/i }).click();
  await expect(page.getByText(/Manual fallback active/i)).toBeVisible({
    timeout: 10_000,
  });

  // 3. Add a workload line, verify persistence across reload, and calculate
  await page.getByRole("button", { name: /Add Workload/i }).click();
  await expect(page.getByTestId("workload-row-2")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("workload-row-2")).toBeVisible();

  await page.getByRole("button", { name: /Calculate LLM Savings/i }).click();
  await expect(page.getByTestId("kpi-current-spend")).toBeVisible();
  await expect(page.getByTestId("kpi-annual-savings")).toBeVisible();

  await page.getByTestId("kpi-current-spend").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "02-calculator-dashboard.png"),
    fullPage: false,
  });

  // 4. Generate public shareable report URL & verify OG PNG + zero PII
  await page.getByRole("button", { name: /Generate Public Report URL/i }).click();
  const reportLink = page.getByRole("link", { name: /Open public report/i });
  await expect(reportLink).toBeVisible({ timeout: 10_000 });

  const href = await reportLink.getAttribute("href");
  expect(href).toMatch(/\/report\/[A-Za-z0-9_-]+/);
  const reportPath = new URL(href!, "http://127.0.0.1:3105").pathname;

  await page.goto(reportPath);
  await expect(page.getByText(/Public Audit Report/i)).toBeVisible();
  await expect(page.getByText(/Zero PII/i)).toBeVisible();
  await expect(page.getByTestId("kpi-monthly-savings")).toBeVisible();

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "03-public-report.png"),
    fullPage: false,
  });

  // 5. Verify dynamic Open Graph image renders a valid PNG
  const ogRes = await request.get(`${reportPath}/opengraph-image`);
  expect(ogRes.status()).toBe(200);
  expect(ogRes.headers()["content-type"]).toContain("image/png");
});
