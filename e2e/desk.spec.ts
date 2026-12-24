import { expect, test, type Page } from "@playwright/test";

interface PageWatch {
  consoleErrors: string[];
  pageErrors: string[];
  notFound: string[];
}

function watchPage(page: Page): PageWatch {
  const watch: PageWatch = { consoleErrors: [], pageErrors: [], notFound: [] };
  page.on("console", (message) => {
    if (message.type() === "error") watch.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    watch.pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.status() === 404) watch.notFound.push(response.url());
  });
  return watch;
}

async function openDesk(page: Page): Promise<PageWatch> {
  const watch = watchPage(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Rubric Room" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Grade my essay" })).toBeEnabled();
  return watch;
}

async function expectClean(page: Page, watch: PageWatch): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(watch.consoleErrors, watch.consoleErrors.join("\n")).toEqual([]);
  expect(watch.pageErrors, watch.pageErrors.join("\n")).toEqual([]);
  expect(watch.notFound, watch.notFound.join("\n")).toEqual([]);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function grade(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Grade my essay" }).click();
  await expect(page.locator(".score-total")).toBeVisible();
  await expect(page.getByText("The coach is marking the draft…")).toHaveCount(0);
}

async function expectCoachAnswer(page: Page, useful: RegExp): Promise<void> {
  const bubble = page.locator(".bubble:not(.user)").last();
  await expect(bubble).toBeVisible();
  const text = (await bubble.innerText()).replace(/^Coach\s*/i, "").trim();
  expect(text.length).toBeGreaterThan(24);
  expect(text).toMatch(useful);
  expect(text.toLowerCase()).not.toMatch(/revision hash|submission id|submissionid|draft id/);
  expect(text).not.toContain("**");
}

test("switches essays and rubrics, including a custom paste", async ({ page }) => {
  const watch = await openDesk(page);

  await page.getByRole("button", { name: "Draft v2", exact: true }).click();
  await expect(page.locator(".essay")).toContainText("High schools should start no earlier than 8:30");

  await page.getByRole("button", { name: "Draft v1", exact: true }).click();
  await expect(page.locator(".essay")).toContainText("Later start times would help high school students learn more.");

  const rubric = page.getByLabel("Rubric", { exact: true });
  await rubric.selectOption("ap-literature-strict");
  await expect(page.locator(".pane-body .meta").last()).toContainText("literary");

  await rubric.selectOption("technical-writing");
  await expect(rubric).toHaveValue("technical-writing");

  await rubric.selectOption("argumentative-standard");
  await expect(rubric).toHaveValue("argumentative-standard");

  await page.getByRole("button", { name: "Custom paste" }).click();
  const pasted = "School should start later because teenagers need more sleep before first period.";
  await page.getByPlaceholder("Paste the student essay here.").fill(pasted);
  await grade(page);
  await expect(page.locator(".criteria")).toContainText("teenagers need more sleep");

  await expectClean(page, watch);
});

test("answers an evidence question before the first grade", async ({ page }) => {
  const watch = await openDesk(page);
  await page.getByRole("button", { name: "Why did I lose points on Evidence?" }).click();
  await expect(page.locator(".bubble:not(.user)").last()).toContainText(/Evidence is \d+\/\d+/);
  await expectCoachAnswer(page, /Evidence is \d+\/\d+/);
  const reply = await page.locator(".bubble:not(.user)").last().innerText();
  expect(reply.toLowerCase()).toContain("sleep");
  expect(reply.toLowerCase()).not.toMatch(/copy-paste|paste the|paste your|quote your/);
  await expect(page.locator(".score-total")).toBeVisible();
  await expectClean(page, watch);
});

test("highlights essay evidence when a criterion is selected", async ({ page }) => {
  const watch = await openDesk(page);
  await grade(page);

  await page.locator("button.criterion", { hasText: "Evidence" }).click();
  const quoted = page.locator(".essay p.quoted");
  await expect(quoted).toHaveCount(1);
  await expect(quoted).toContainText("Sleep matters for memory");
  await expect(page.locator(".essay p.quoted")).not.toContainText("Some parents say");

  await expectClean(page, watch);
});

test("keeps the fixed engine on the requested rubric across three coaching turns", async ({ page }) => {
  const watch = await openDesk(page);
  await expect(page.getByRole("button", { name: "v2 Fixed" })).toHaveAttribute("aria-pressed", "true");

  await grade(page);
  await expect(page.getByText("Marked with Argumentative Essay Standard")).toBeVisible();
  await expectCoachAnswer(page, /graded the draft/i);

  await page.getByRole("button", { name: "Why did I lose points on Evidence?" }).click();
  await expect(page.locator(".bubble:not(.user)").last()).toContainText(/Evidence is \d+\/\d+/);
  await expectCoachAnswer(page, /Evidence is \d+\/\d+/);

  await page.getByRole("button", { name: "Regrade with the stricter AP rubric" }).click();
  await expect(page.getByText("Marked with AP Literature Strict")).toBeVisible();
  await expect(page.locator(".score-total")).toContainText("/100");
  await expectCoachAnswer(page, /regraded the draft with AP Literature Strict/i);

  await page.getByRole("button", { name: "Draft v2", exact: true }).click();
  await expect(page.locator(".essay")).toContainText("High schools should start no earlier than 8:30");
  await page.getByRole("button", { name: "Compare Draft v1 vs v2" }).click();
  await expect(page.locator(".bubble:not(.user)").last()).toContainText(/Draft v2 scores \d+ points/);
  await expectCoachAnswer(page, /Draft v2 scores \d+ points/);
  const compareBubble = page.locator(".bubble:not(.user)").last();
  await expect(compareBubble.locator("table")).toBeVisible();
  await expect(compareBubble.locator("em")).toBeVisible();
  const compareText = await compareBubble.innerText();
  expect(compareText).not.toContain("|---|");
  expect(compareText).not.toContain("*");

  await page.getByRole("tab", { name: "Trace inspector" }).click();
  await expect(page.locator(".pill")).toHaveText(/Sentry|Local traces only|Live Sentry ingestion/);
  await expect(page.locator(".waterfall")).toContainText("invoke_agent");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.chat");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.execute_tool");
  await expect(page.locator(".mismatch")).toHaveCount(0);

  await expectClean(page, watch);
});

test("shows the buggy rubric bleed behind successful tool spans", async ({ page }) => {
  const watch = await openDesk(page);
  await page.getByRole("button", { name: "v1 Buggy" }).click();

  await grade(page);
  await page.getByRole("button", { name: "Regrade with the stricter AP rubric" }).click();
  await expect(page.locator(".thread")).toContainText("AP Literature Strict");
  await expect(page.getByText("Marked with Argumentative Essay Standard")).toBeVisible();

  await page.getByRole("tab", { name: "Trace inspector" }).click();
  await expect(page.locator(".mismatch")).toBeVisible();
  await expect(page.locator(".metrics")).toContainText("asked ap-literature-strict");
  await expect(page.locator(".metrics")).toContainText("scored argumentative-standard");
  await expect(page.locator(".waterfall")).toContainText("result rubric argumentative-standard");
  await expect(page.locator(".verdict").first()).toContainText("requested rubric was not used");
  await expect(page.locator(".waterfall")).toContainText("invoke_agent");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.execute_tool");

  await page.getByRole("tab", { name: "Coach and scorecard" }).click();
  await page.getByRole("button", { name: "Compare Draft v1 vs v2" }).click();
  await expect(page.locator(".thread")).toContainText(/even|68/);
  await expectCoachAnswer(page, /even|68/);

  await expectClean(page, watch);
});

test("runs the before and after experiment and fills both trace views", async ({ page }) => {
  const watch = await openDesk(page);
  await grade(page);

  await page.getByRole("tab", { name: "Trace inspector" }).click();
  await expect(page.locator(".waterfall")).toContainText("invoke_agent");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.chat");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.execute_tool");

  await page.getByRole("button", { name: "Run Before / After Experiment" }).click();
  await expect(page.getByRole("heading", { name: "Before vs after" })).toBeVisible();
  await expect(page.locator(".compare-card.bad")).toContainText("v1 Buggy");
  await expect(page.locator(".compare-card.good")).toContainText("v2 Fixed");
  await expect(page.locator(".compare-card.bad")).toContainText("1/3");
  await expect(page.locator(".compare-card.good")).toContainText("3/3");
  await expect(page.locator(".compare-card.bad .waterfall").first()).toContainText("gen_ai.invoke_agent");
  await expect(page.locator(".compare-card.good .waterfall").first()).toContainText("gen_ai.execute_tool");
  await expect(page.locator(".banner.alert")).toHaveCount(0);
  await expect(page.getByText(/Unexpected token|<!doctype/i)).toHaveCount(0);

  await page.getByRole("tab", { name: "Trace inspector" }).click();
  await expect(page.locator(".waterfall")).toContainText("invoke_agent");
  await expect(page.locator(".waterfall")).toContainText("gen_ai.execute_tool");

  await expectClean(page, watch);
});

test("shows a readable error when an API response is an HTML page", async ({ page }) => {
  const watch = await openDesk(page);
  await page.route("**/api/experiment**", async (route) => {
    await route.fulfill({
      status: 504,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html><body>Gateway Timeout</body></html>",
    });
  });

  await page.getByRole("button", { name: "Run Before / After Experiment" }).click();
  const banner = page.locator(".banner.alert");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/reload the page/i);
  await expect(banner).not.toContainText(/Unexpected token|<!doctype/i);
  await expect(page.locator(".compare-card")).toHaveCount(0);

  watch.consoleErrors = watch.consoleErrors.filter((message) => !/504|Failed to load resource/i.test(message));
  await expectClean(page, watch);
});
