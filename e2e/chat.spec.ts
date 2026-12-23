import { test, expect } from "@playwright/test";
test("search, cancel, retry, switch, restore and clear", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const first = page.locator(".poster").first();
  await page.getByText("Most popular").click();
  await expect(first).toContainText("Selene");
  await page.getByRole("searchbox").fill("Nyla");
  await first.click();
  await page.getByText("Open the ledger").click();
  const reply = page.locator(".response").last();
  await expect(reply).toContainText("ink");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("Reply stopped")).toBeVisible();
  await page.locator(".retry").click();
  await expect(reply).toContainText("still");
  await page.locator("textarea").fill("a draft");
  await page.locator("header button").first().click();
  await page.getByRole("searchbox").fill("Dante");
  await first.click();
  await page.locator("textarea").fill("Hello");
  await page.locator("textarea").press("Enter");
  await expect(reply).toContainText("Salt");
  await expect(page.locator(".log")).not.toContainText("ledger");
  await page.goBack();
  await page
    .locator(".recents:visible button, .quick:visible button")
    .filter({ hasText: "Nyla" })
    .click();
  await expect(reply).toContainText("last page", { timeout: 8000 });
  await expect(page.locator(".response").last()).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 8000 },
  );
  await expect(page.locator(".retry")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("textarea")).toHaveValue("a draft");
  await expect(reply).toContainText("last page");
  await page.route("**/api/chat", (route) => route.abort());
  await page.locator("textarea").press("Enter");
  await expect(page.getByText("Reply failed")).toBeVisible();
  const clear = page.getByRole("button", { name: "Clear history" }).first();
  // Phones offer it in the catalogue, not inside a story.
  if (!(await clear.isVisible()))
    await page.locator("header button").first().click();
  await clear.click();
  await page.locator("dialog[open] .danger").click();
  await expect(first).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("lunivo.stories.v1")),
  ).toBeNull();
  expect(errors).toEqual([]);
});
test("restores a reading position and keeps it during streaming", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.length)
      localStorage.setItem(
        "lunivo.stories.v1",
        JSON.stringify({
          nyla: {
            draft: "",
            top: 140,
            updated: 1,
            turns: Array.from({ length: 10 }, () => ({
              text: "hello",
              reply: "A long story ".repeat(20),
              status: "done",
            })),
          },
        }),
      );
  });
  await page.goto("/#nyla");
  const log = page.locator(".log");
  await expect.poll(() => log.evaluate((e) => e.scrollTop)).toBe(140);
  await page.locator("textarea").fill("Hello");
  await page.locator("textarea").press("Enter");
  await expect(page.locator(".response").last()).toContainText("Hey");
  await log.evaluate((e) => (e.scrollTop = 235));
  await expect(page.locator(".response").last()).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 8000 },
  );
  await expect(page.locator(".retry")).toHaveCount(0);
  expect(await log.evaluate((e) => e.scrollTop)).toBe(235);
  await page.reload();
  await expect.poll(() => log.evaluate((e) => e.scrollTop)).toBe(235);
});
test("localized controls and narrow screens", async ({ page }) => {
  await page.goto("/");
  await page.setViewportSize({ width: 320, height: 698 });
  for (const lang of ["de", "ru"]) {
    await page.locator("select").selectOption(lang);
    await page.getByRole("searchbox").fill("zzzz123");
    await expect(page.locator(".none")).toBeVisible();
    await page.locator(".none button").click();
    await page.locator(".poster").first().click();
    await expect(page.locator("textarea")).toBeInViewport();
    expect(
      await page
        .locator("main")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThan(2);
    await page.locator("header button").first().click();
  }
});
test("spotlight, draft persistence and restarting only the active conversation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".wordmark:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "Next character" }).click();
  const hero = page.locator(".hero");
  await expect(hero).toContainText("Dante");
  await hero.press("ArrowRight");
  await expect(hero).toContainText("Zoe");
  await hero.click();
  await expect(page.locator(".scene")).toHaveCSS(
    "background-image",
    /zoe\.webp/,
  );
  await page.locator("textarea").fill("remember this");
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("lunivo.stories.v1")!).zoe.draft,
      ),
    )
    .toEqual("remember this");
  await page.locator("header button").first().click();
  await page.locator(".poster").first().click();
  await page.locator(".suggestions button").last().click();
  await expect(page.locator(".response")).toContainText("Careful");
  await page.getByRole("button", { name: /restart|start over/i }).click();
  await page.locator("dialog[open] .switch-mode").click();
  await expect(page.locator(".bubble")).not.toHaveCount(1);
  await page.getByRole("button", { name: /restart|start over/i }).click();
  await page.locator("dialog[open] .danger").click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  await expect(page.locator(".suggestions button")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".suggestions button")).toHaveCount(2);
  await page.locator("header button").first().click();
  await page
    .locator(".recents:visible button, .quick:visible button")
    .filter({ hasText: "Zoe" })
    .click();
  await expect(page.locator("textarea")).toHaveValue("remember this");
});

test("demo keeps its opening and stable turns through two replies and a keyboard resize", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/#nyla");
  await page.locator("header select").selectOption("ru");
  const log = page.locator(".log");
  const welcome = log.locator(".opening");
  await expect(welcome).toBeVisible();
  const greeting = await welcome.innerText();
  const first = await welcome.elementHandle();
  await page.locator(".suggestions button").first().click();
  await expect(log.locator(".bubble")).toHaveCount(3);
  await expect(log.locator(".response").last()).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 10000 },
  );
  await page.locator("textarea").fill("Привет");
  await page.locator("textarea").press("Enter");
  await expect(log.locator(".response").last()).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 10000 },
  );
  await expect(welcome).toHaveText(greeting);
  expect(
    await first!.evaluate(
      (n) => n === document.querySelector(".messages .bubble"),
    ),
  ).toBe(true);
  expect(
    await log
      .locator(".bubble")
      .evaluateAll((items) => items.map((n) => n.className)),
  ).toEqual([
    "bubble opening",
    "bubble mine",
    "bubble response",
    "bubble mine",
    "bubble response",
  ]);
  expect(
    await log
      .locator(".bubble")
      .evaluateAll((items) =>
        items.every((n) => getComputedStyle(n).animationName === "none"),
      ),
  ).toBe(true);
  await expect(page.locator(".retry")).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 425 });
  const gap = () =>
    log.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
  await expect.poll(gap).toBeLessThan(3);
  await page.reload();
  await expect(log.locator(".bubble")).toHaveCount(5);
  await expect(welcome).toHaveText(greeting);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(gap).toBeLessThan(3);
});
