import { expect, test } from "@playwright/test";

// Headless Chromium's software GPU prints "GL Driver Message" notices; they are not from the game.
function watch(page) {
  const problems = [];
  page.on("console", (m) => {
    if (/GL Driver Message/.test(m.text())) return;
    if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  return problems;
}

for (const id of [1, 2, 3]) {
  test(`level ${id} plays 10 s of scripted input with no console errors`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(`/?debug&seed=3&level=${id}`);
    await page.waitForFunction(() => window.__rttc && window.__rttc.state && window.__rttc.state.time > 0.2);
    const start = await page.evaluate(() => window.__rttc.state.human);
    // Run forward, sprint, curve-shoot, pass, switch camera.
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForTimeout(1500);
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyQ");
    await page.waitForTimeout(400);
    await page.keyboard.up("KeyQ");
    await page.keyboard.up("Space");
    await page.keyboard.down("KeyD");
    await page.waitForTimeout(1500);
    await page.keyboard.press("KeyE");
    await page.keyboard.press("KeyV");
    await page.waitForTimeout(1500);
    await page.keyboard.up("KeyD");
    await page.keyboard.press("KeyV");
    await page.keyboard.down("KeyA");
    await page.waitForTimeout(5000);
    await page.keyboard.up("KeyA");
    await page.keyboard.up("KeyW");
    const st = await page.evaluate(() => window.__rttc.state);
    expect(st.time).toBeGreaterThan(9);
    expect(Math.hypot(st.human.x - start.x, st.human.z - start.z)).toBeGreaterThan(1);
    expect(problems).toEqual([]);
  });
}

test("menu to level, pause freezes time, result screen appears", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/?debug&seed=4");
  await page.getByRole("button", { name: /Street Start/ }).click();
  await page.waitForFunction(() => window.__rttc.state && window.__rttc.state.time > 0.3);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  const t1 = await page.evaluate(() => window.__rttc.state.time);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__rttc.state.time)).toBe(t1);
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__rttc.state.time)).toBeGreaterThan(t1);
  // Let the 60 s clock run out fast: jump the level timer.
  await page.evaluate(() => {
    window.__rttc.ctx.level.s.left = 0.1;
  });
  await expect(page.getByRole("heading", { name: "Not this time" })).toBeVisible({ timeout: 5000 });
  await page.getByRole("button", { name: "Levels" }).click();
  await expect(page.getByRole("button", { name: /Cone Slalom/ })).toBeVisible();
  expect(problems).toEqual([]);
});
