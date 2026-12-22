import { expect, test } from "@playwright/test";

test("the page loads and renders with no console errors or warnings", async ({ page }) => {
  const problems = [];
  page.on("console", (m) => {
    // Headless Chromium's software GPU prints "GL Driver Message ... GPU stall" notices.
    // They come from the test browser's driver, not from the game, so they are ignored.
    if (/^\[\.WebGL-[^\]]*\]GL Driver Message/.test(m.text())) return;
    if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(page.locator("#game")).toBeVisible();
  expect(problems).toEqual([]);
});
