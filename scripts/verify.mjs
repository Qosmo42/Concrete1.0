import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium, devices } from "playwright";
import { preview } from "vite";

const require = createRequire(import.meta.url);
const axe = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");
const screenshots = process.env.GTGTA_SCREENSHOTS;
const temporaryData = await mkdtemp(resolve(tmpdir(), "gtgta-tests-"));
process.env.GTGTA_DATA_DIR = temporaryData;

const server = await preview({
  preview: { host: "127.0.0.1", port: 0, strictPort: true },
  logLevel: "error",
});
const local = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({
  channel: process.env.GTGTA_CHROME_CHANNEL ?? "chrome",
});
if (screenshots) await mkdir(screenshots, { recursive: true });
const outcomes = [];
const audits = [];

async function check(name, options, body) {
  const context = await browser.newContext(options);
  await context.addInitScript({ content: axe });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") errors.push(entry.text());
  });
  try {
    await page.clock.install();
    await page.goto(local);
    await page.evaluate(() => document.fonts.ready);
    await body(page);
    assert.deepEqual(errors, [], "Browser errors");
    outcomes.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    outcomes.push({ name, passed: false });
    if (screenshots) await capture(page, name + "-failure").catch(() => {});
    console.error(`FAIL ${name}\n${error.stack}`);
    const media = await page
      .locator("video")
      .evaluateAll((videos) =>
        videos.map((video) => ({
          id: video.id,
          file: video.currentSrc.split("/").at(-1),
          time: video.currentTime,
          state: video.readyState,
          error: video.error?.message,
        })),
      )
      .catch(() => []);
    console.error(JSON.stringify({ media, errors }));
  } finally {
    await context.close();
  }
}

async function capture(page, state, settle = 0) {
  if (!screenshots) return;
  if (settle) await page.waitForTimeout(settle);
  await page.screenshot({
    path: resolve(screenshots, state + ".jpg"),
    quality: 85,
  });
}

async function audit(page, name) {
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    return result.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.length,
    }));
  });
  audits.push({ name, violations });
  // The exact source theme uses outlines and dark color treatments also flagged on the live site.
  assert.deepEqual(
    violations.filter(({ id }) => id !== "color-contrast"),
    [],
    name,
  );
}

async function assertNoOverflow(page) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
}

const visiblePage = (page, state) =>
  page.locator(`#menu[data-page="${state}"]`).waitFor();
const menuAction = (page, action) =>
  page.locator(`#menu .game-actions [data-action="${action}"]`);
const nextPage = async (page, state) => {
  await menuAction(page, "continue").click();
  await visiblePage(page, state);
};
const film = (page) => page.locator("#film");

async function loadingToCover(page) {
  const progress = page.getByRole("progressbar");
  await progress.waitFor();
  assert.equal(await page.locator(".download-start").isHidden(), true);
  await page.clock.fastForward(30_000);
  await page.locator(".download-start").click();
  await page.getByRole("button", { name: "Play GTA VI" }).waitFor();
  await page.locator(".key-art").evaluate((img) => img.decode());
}

async function startSetup(page, clipEnd = false) {
  await page.getByRole("button", { name: "Play GTA VI" }).click();
  await page.waitForFunction(
    () => {
      const video = document.getElementById("film");
      return !video.hidden && !video.paused && video.currentTime > 0;
    },
    undefined,
    { timeout: 30000 },
  );
  if (clipEnd) {
    await film(page).evaluate((video) => {
      video.currentTime = video.duration - 0.2;
    });
  }
  await page
    .getByRole("heading", { name: "Navigation Experience" })
    .waitFor({ timeout: 50000 });
}

async function settingsTabs(page) {
  await menuAction(page, "settings").click();
  await visiblePage(page, "settings");
  const categories = [
    ["Control Scheme", 8],
    ["Controller", 19],
    ["Gameplay", 25],
    ["Display", 12],
    ["UI", 70],
    ["Camera", 24],
    ["Audio", 14],
  ];
  for (const [name, count] of categories) {
    const tab = page.getByRole("button", { name, exact: true });
    await tab.click();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
    assert.equal(
      await page.locator(".settings-list [data-setting]").count(),
      count,
      name,
    );
    await capture(
      page,
      "desktop-settings-" + name.toLowerCase().replaceAll(" ", "-"),
    );
  }
}

async function reviewNotices(page, record = false) {
  await nextPage(page, "legal");
  const next = page.getByRole("button", { name: "Next", exact: true });
  assert.equal(await next.isDisabled(), true);
  if (record) await capture(page, "desktop-legal", 700);
  await menuAction(page, "continue").click();
  await page.getByRole("timer").waitFor();
  assert.equal(await next.isDisabled(), true);
  await page.clock.fastForward(5150);
  await next.click();
  await visiblePage(page, "terms");
  await page.locator(".notice-transition").waitFor({ state: "detached" });
  const confirm = page.getByRole("button", { name: "Confirm", exact: true });
  assert.equal(await confirm.isDisabled(), true);
  if (record) await capture(page, "desktop-terms");
  await page.locator('button[data-row="0"]').click();
  assert.equal(await confirm.isDisabled(), true);
  await page.locator('button[data-row="1"]').click();
  assert.equal(await confirm.isEnabled(), true);
  await confirm.click();
  await page.locator("video.opening-film").waitFor();
}

async function desktop(page) {
  await page.getByRole("progressbar").waitFor();
  await capture(page, "desktop-loading");
  await loadingToCover(page);
  await capture(page, "desktop-cover");
  await audit(page, "desktop cover");
  await startSetup(page);
  await assertNoOverflow(page);
  await capture(page, "desktop-navigation");
  await audit(page, "desktop navigation");
  await page.getByRole("button", { name: "Next option" }).click();
  assert.equal(
    await page.locator(".choice-value").textContent(),
    "Minimap & Compass (Dynamic)",
  );
  await capture(page, "desktop-compass");
  await nextPage(page, "type");
  await capture(page, "desktop-type");
  await nextPage(page, "subtitles");
  await capture(page, "desktop-subtitles");
  await nextPage(page, "brightness");
  await page.locator(".calibration").evaluate((img) => img.decode());
  await capture(page, "desktop-brightness");
  await page.getByRole("slider").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("slider").inputValue(), "16");
  await menuAction(page, "reset").click();
  await page.waitForFunction(
    () => document.getElementById("brightness").value === "15",
  );
  await nextPage(page, "finish");
  await capture(page, "desktop-finish");
  await settingsTabs(page);
  await page
    .getByRole("button", { name: "Control Scheme", exact: true })
    .click();
  await audit(page, "advanced settings");
  await page.locator(".setting-name", { hasText: "Menu controls" }).click();
  const selectKey = page.locator('[data-binding="continue"]');
  await selectKey.click();
  await page.locator("#binding-dialog").waitFor();
  await page.keyboard.press("j");
  await page.locator("#binding-dialog").waitFor({ state: "hidden" });
  await selectKey.filter({ hasText: "J" }).waitFor();
  await selectKey.click();
  await page
    .getByRole("button", { name: "Restore default", exact: true })
    .last()
    .click();
  await selectKey.filter({ hasText: "Enter" }).waitFor();
  await page.keyboard.press("Escape");
  await visiblePage(page, "finish");

  await reviewNotices(page, true);
  await page.waitForFunction(
    () => document.getElementById("film").currentTime >= 1.25,
  );
  await capture(page, "desktop-opening");
  await film(page).evaluate((video) => {
    video.currentTime = 37.4;
  });
  await page.locator("#visitor-count").waitFor();
  assert.equal(await page.locator("#visitor-total").textContent(), "1");
  assert.match(
    await page.locator("#x-share-link").getAttribute("href"),
    /x\.com\/intent\/tweet/,
  );
  assert.equal(
    await page.locator("#x-follow-link").getAttribute("href"),
    "https://x.com/bakdotdev",
  );
  await capture(page, "desktop-reveal");
  await film(page).evaluate((video) => {
    video.currentTime = video.duration - 0.2;
  });
  await page.locator("video.ending").waitFor();
  await page.waitForFunction(
    () => document.getElementById("film").currentTime > 1.8,
  );
  await capture(page, "desktop-ending");
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("grand-theft-gta.settings.v1")),
  );
  assert.equal(stored.navigation, 1);
  const id = await page.evaluate(() =>
    localStorage.getItem("grand-theft-gta.local-browser.v1"),
  );
  const endpoint = local + "api/reveal";
  const repeats = await Promise.all(
    Array.from({ length: 3 }, () =>
      page.request.post(endpoint, { data: { visitorId: id } }),
    ),
  );
  for (const response of repeats)
    assert.deepEqual(await response.json(), { total: 1 });
  const crossOrigin = await page.request.post(endpoint, {
    headers: { Origin: "https://example.com" },
    data: { visitorId: id },
  });
  assert.equal(crossOrigin.status(), 403);
}

async function touchController(page) {
  const [stick, client] = await Promise.all([
    page.getByRole("button", { name: "Left stick", exact: true }).boundingBox(),
    page.context().newCDPSession(page),
  ]);
  assert.ok(stick, "Virtual controller stick is visible");
  const x = stick.x + stick.width / 2;
  const y = stick.y + stick.height / 2;
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  await page.locator(".left-stick[data-pressed]").waitFor();
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x + 8, y }],
  });
  assert.match(
    await page.locator(".left-stick").getAttribute("style"),
    /--dx: [1-9]/,
  );
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page
    .locator(".left-stick[data-pressed]")
    .waitFor({ state: "detached" });
  await client.detach();
}

async function mobile(page) {
  await page.getByRole("heading", { name: "Rotate to landscape" }).waitFor();
  await capture(page, "portrait-rotate");
  await assertNoOverflow(page);
  await audit(page, "mobile orientation gate");
  assert.equal(await page.locator("#loading-percent").textContent(), "(0%)");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("heading", { name: "Rotate to landscape" }).waitFor();
  await assertNoOverflow(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#rotate-screen").waitFor({ state: "hidden" });
  await page.getByRole("progressbar").waitFor();
  await capture(page, "portrait-landscape-loading");
  await loadingToCover(page);
  await capture(page, "portrait-landscape-cover");
  await startSetup(page, true);
  await assertNoOverflow(page);
  await capture(page, "portrait-landscape-navigation");
  await page.getByRole("button", { name: "Minimap Always On" }).tap();
  assert.equal(
    await page.locator(".choice-value").textContent(),
    "Minimap Always On",
  );
  await nextPage(page, "type");
  await nextPage(page, "subtitles");
  await nextPage(page, "brightness");
  await nextPage(page, "finish");
  await menuAction(page, "settings").tap();
  await visiblePage(page, "settings");
  await page.getByRole("button", { name: "Gameplay", exact: true }).tap();
  assert.equal(await page.locator(".settings-list [data-setting]").count(), 25);
  await capture(page, "landscape-settings-gameplay");
  await menuAction(page, "back").tap();
  await visiblePage(page, "finish");
  await reviewNotices(page);
  await page.locator("#touch-pad").waitFor({ timeout: 30000 });
  await capture(page, "landscape-touch-controller");
  await touchController(page);
}

async function wide(page) {
  await page.getByRole("progressbar").waitFor();
  await page.waitForFunction(
    () => document.getElementById("download-art").currentTime > 0,
    undefined,
    { timeout: 30000 },
  );
  await assertNoOverflow(page);
  await capture(page, "wide-loading-motion");
  await page.clock.fastForward(61000);
  await page.getByRole("button", { name: "Play GTA VI" }).waitFor();
  await page.waitForFunction(
    () => document.getElementById("title-motion").currentTime > 0,
    undefined,
    { timeout: 30000 },
  );
  await capture(page, "wide-title-motion");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#title-motion").waitFor({ state: "hidden" });
  await assertNoOverflow(page);
}

try {
  const cases = [
    [
      "desktop full launch, seven settings tabs, binding, reveal and ending",
      {
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      },
      desktop,
    ],
    [
      "mobile rotation, touch selection and settings",
      {
        ...devices["iPhone 13"],
        reducedMotion: "reduce",
      },
      mobile,
    ],
    [
      "ultrawide loading and title motion, then reduced motion",
      {
        viewport: { width: 2560, height: 1080 },
        reducedMotion: "no-preference",
      },
      wide,
    ],
  ];
  for (const [name, options, run] of cases) await check(name, options, run);
  for (const { name, violations } of audits) {
    const summary = violations
      .map(({ id, nodes }) => `${id} (${nodes} nodes)`)
      .join(", ");
    console.log(`AXE ${name}: ${summary || "no violations"}`);
  }
  const passed = outcomes.filter(({ passed }) => passed).length;
  console.log(`${passed}/${outcomes.length} browser journeys passed.`);
  if (passed !== outcomes.length) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
  await rm(temporaryData, { recursive: true, force: true });
}
