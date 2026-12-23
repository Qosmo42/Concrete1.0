import { chromium } from "playwright";
import { preview, createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
let browser, prod;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 910 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator("h1").waitFor({ timeout: 5000 });
  await page.evaluate(() => document.fonts.ready);

  page.setDefaultTimeout(4500);
  const act = async (label, action, arg) => {
    const result = await page.evaluate(
      async ({ label, action, arg }) => {
        const controls = window.agent
          .snapshot()
          .filter((c) => !c.offPage && c.component !== "more");
        const item = controls.find((c) => c.label === label);
        if (!item) return { ok: false, labels: controls.map((c) => c.label) };
        return window.agent.act({
          steps: [{ ref: item.label, action, args: [arg] }],
        });
      },
      { label, action, arg },
    );
    assert(result.ok, label + JSON.stringify(result));
  };
  await act("Package manager", "setValue", "pnpm");
  await page.getByRole("button", { name: "Copy pnpm install" }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "pnpm add -D @internet-kid/codeatlas",
  );
  await page
    .getByRole("tab", { name: "pnpm", exact: true })
    .press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Copy yarn install" }).waitFor();
  const task = page.locator(".map-control span");
  const first = await task.innerText();
  await page.getByRole("button", { name: "Next task" }).click();
  assert.notEqual(first, await task.innerText());
  await page.getByRole("button", { name: "Previous task" }).click();
  assert.equal(first, await task.innerText());

  const shell = page.locator(".shell");
  const prompt = shell.getByRole("textbox", { name: "Sample command" });
  const execute = async (cmd) => {
    await prompt.fill(cmd);
    await prompt.press("Enter");
  };
  await page.getByRole("button", { name: "Try terminal" }).click();
  await prompt.waitFor();
  await execute("help");
  await shell.getByText(/Sample commands/).waitFor();
  await execute("2");
  await shell.getByText(/Increase cart quantity limit/).waitFor();
  await execute("dependencies");
  await shell.getByText(/quantity.ts/).waitFor();
  await execute("source");
  await shell
    .getByText(/Cart.tsx/)
    .first()
    .waitFor();
  await execute("map");
  await page
    .locator(".terrain")
    .getByText(/useCart.ts/)
    .waitFor();
  await act("Task preview", "setValue", "terminal");
  await execute("unknown");
  await shell.getByText(/Unknown sample command/).waitFor();
  await execute("1");
  await page
    .getByRole("tab", { name: "Terminal", exact: true })
    .press("ArrowLeft");
  await page.keyboard.press("Enter");
  await page.locator(".terrain").waitFor();
  assert.equal(first, await task.innerText());
  await act("Setup instructions", "setValue", "Agents");
  await page.getByText(/setup --agents all/).waitFor();
  await act("Dark theme", "setPressed", true);
  await page.locator("html[data-theme=dark]").waitFor();
  const visit = async (path) => {
    await page.goto(new URL(path, server.resolvedUrls.local[0]).href);
    await page.locator("h1").waitFor();
  };
  await visit("/docs/cli/");
  await page.locator("html[data-theme=dark]").waitFor();
  await act("CLI examples", "setValue", "Impact");
  await page.getByRole("button", { name: "Copy Impact command" }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "npx codeatlas impact src/hooks/useAuth.ts",
  );
  await visit("/benchmarks/");
  const study = page.locator("#benchmarks");
  await study.getByText("372,037").waitFor();
  await act("Application", "setValue", "Memos");
  await act("Measure", "setValue", "Uncached");
  await study
    .getByRole("tabpanel", { name: "Uncached" })
    .getByText("14,285")
    .waitFor();
  await act("Benchmark study", "setValue", "0.5.0 · Repeat");
  await study.getByText("Jira Clone", { exact: true }).waitFor();
  const link = page.getByRole("link", { name: "Download results" });
  const url = await link.getAttribute("href");
  const results = await (
    await page.request.get(new URL(url, page.url()).href)
  ).json();
  assert.equal(results.length, 12);
  for (const tool of ["codeatlas", "codegraph", "gitnexus"]) {
    const value = results
      .filter((r) => r.tool === tool)
      .reduce((s, r) => s + r.usage.input_tokens + r.usage.output_tokens, 0);
    await page
      .locator("#archive")
      .getByText(value.toLocaleString("en-US"), { exact: true })
      .waitFor();
  }
  const atlas = results.filter((r) => r.tool === "codeatlas");
  assert.equal(atlas.length, 4);
  assert.ok(
    atlas.every(
      (r) =>
        r.lookups[0].channel === "files" && r.lookups[0].transport === "daemon",
    ),
  );
  await act("Benchmark run", "setValue", "Previous run");
  await page.getByText("294,659", { exact: true }).waitFor();
  assert.notEqual(await link.getAttribute("href"), url);
  await act("Benchmark run", "setValue", "Sandbox fix");
  assert.equal(await link.getAttribute("href"), url);
  await act("Benchmark project", "setValue", "Conduit");
  await act("Conduit metric", "setValue", "Edit time");
  const visibleRows = page.locator("#archive .series:visible");
  assert.equal(await visibleRows.count(), 3);
  assert.match(await visibleRows.first().innerText(), /\d+\.\d+ s/);
  await page
    .locator("#archive")
    .getByRole("tab", { name: "Edit time", exact: true })
    .press("ArrowRight");
  await page.keyboard.press("Enter");
  await page
    .locator("#archive")
    .getByRole("tabpanel", { name: "Index time" })
    .getByText(/Fresh index builds/)
    .waitFor();
  await act("Benchmark project", "setValue", "Redux Essentials");
  await page.getByText(/Validate new and edited posts/).waitFor();
  await act("Redux Essentials metric", "setValue", "Tokens");

  await visit("/changelog/");
  const previous = page.getByRole("button", { name: /v0[.]1[.]0/ });
  if (
    (await previous.count()) &&
    (await previous.getAttribute("aria-expanded")) === "false"
  ) {
    await previous.click();
    assert.equal(await previous.getAttribute("aria-expanded"), "true");
  }

  prod = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  const base = prod.resolvedUrls.local[0];
  const urls = Array.from(
    (await (await page.request.get(base + "sitemap.xml")).text()).matchAll(
      /<loc>(.*?)<\/loc>/g,
    ),
    (m) => m[1],
  );
  assert(urls.length >= 20);
  const titles = new Set();
  const links = new Set();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const url of urls) {
    const path = new URL(url).pathname;
    const response = await page.goto(new URL(path, base).href);
    assert.equal(response.status(), 200, path);
    assert.match(await response.text(), /<h1[ >]/);
    assert.equal(await page.locator("h1").count(), 1, path);
    assert.equal(
      await page.locator("link[rel=canonical]").getAttribute("href"),
      url,
    );
    assert.equal(
      await page.locator('meta[property="og:url"]').getAttribute("content"),
      url,
    );
    assert.equal(
      JSON.parse(
        await page.locator('script[type="application/ld+json"]').textContent(),
      ).url,
      url,
    );
    assert.equal(
      await page.locator('script[src*="cloudflareinsights"]').count(),
      0,
    );
    titles.add(await page.title());
    for (const href of await page
      .locator('a[href^="/"]')
      .evaluateAll((nodes) => nodes.map((a) => a.pathname)))
      links.add(href);
    for (const width of [1360, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        path + " at " + width,
      );
    }
    assert.deepEqual(errors, [], path + " " + errors.join(" "));
  }
  assert.equal(titles.size, urls.length);
  for (const path of links) {
    if (path.endsWith("/"))
      assert(
        urls.some((u) => new URL(u).pathname === path),
        path,
      );
    else
      assert.equal(
        (await page.request.get(new URL(path, base).href)).status(),
        200,
        path,
      );
  }
  console.log(urls.length, "static pages verified");

  console.log(
    "Desktop, mobile, keyboard, clipboard, releases and UI SDK actions verified",
  );
} finally {
  await browser?.close();
  await prod?.close();
  await server.close();
}
