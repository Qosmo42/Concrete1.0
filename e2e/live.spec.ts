import { test, expect } from "@playwright/test";

test("guest chat keeps a single streamed reply, quota and open thread after reload", async ({
  page,
}) => {
  const person = {
    id: "char",
    name: "Test",
    picture: "",
    scene: "/scenes/nyla.webp",
    category: "Test",
    description: "A test",
  };
  const thread = { id: "chat1", person, updated: "2026-02-01" };
  let joined = false,
    exhausted = false;
  const messages: object[] = [];
  function profile() {
    return {
      username: "Tester",
      guest: true,
      canChat: true,
      subscriber: false,
      quota: {
        remaining: exhausted ? 0 : messages.length ? 9 : 10,
        resetsAt: "2030-01-01T00:00:00Z",
      },
    };
  }
  await page.route("**/api/live", async (route) => {
    const action = route.request().postDataJSON()?.action;
    switch (action) {
      case undefined:
        return route.fulfill({
          json: {
            enabled: true,
            guests: true,
            profile: joined ? profile() : undefined,
          },
        });
      case "guest":
        joined = true;
        return route.fulfill({ json: { profile: profile() } });
      case "recents":
        return route.fulfill({ json: messages.length ? [thread] : [] });
      case "sections":
        return route.fulfill({ json: [{ key: "original", items: [person] }] });
      case "directory":
        return route.fulfill({ json: { items: [person] } });
      case "open":
        return route.fulfill({ json: thread });
      case "history":
        return route.fulfill({ json: { messages } });
      case "send": {
        if (exhausted) return route.fulfill({ status: 429 });
        const base = {
          chatId: thread.id,
          isCompleted: true,
          isFailedCompleting: false,
        };
        messages.push(
          { ...base, id: "a", isFromUser: true, text: "A private message" },
          { ...base, id: "b", isFromUser: false, text: "Hello there" },
        );
        return route.fulfill({
          json: { mine: "a", message: "b", quota: profile().quota },
        });
      }
      case "stream":
        return route.fulfill({
          contentType: "application/x-ndjson",
          body: ["Hello", "Hello there"]
            .map((chunk, i) =>
              JSON.stringify({ chunk, isComplete: i === 1, isFailed: false }),
            )
            .join("\n"),
        });
      default:
        return route.fulfill({ status: 400 });
    }
  });
  await page.route("**/api/showcase", (r) =>
    r.fulfill({ json: [{ key: "original", items: [person] }] }),
  );
  await page.goto("/");
  await page.locator(".daily .primary").click();
  await page.locator(".guest-dialog button[type=submit]").click();
  await page.locator(".live textarea").fill("A private message");
  await page.locator(".live .compose button[type=submit]").click();
  await expect(page.locator(".live .bubble.response")).toHaveText(
    "Hello there",
  );
  await expect(page.locator(".live .compose > small")).toContainText(
    "Messages left: 9",
  );
  exhausted = true;
  await page.locator(".live textarea").fill("Keep this draft");
  await page.locator(".live .compose button[type=submit]").click();
  await expect(page.locator(".live .compose > small")).toContainText(
    "Messages left: 0",
  );
  await expect(page.locator(".spent a")).toHaveAttribute(
    "href",
    /play\.google\.com/,
  );
  await expect(page.locator(".live textarea")).toHaveValue("Keep this draft");
  await expect(page.locator(".live .bubble.mine")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".live .bubble.mine")).toHaveText(
    "A private message",
  );
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "A private message",
  );
});
test("returning to tabs and profiles keeps the conversation private and reuses loaded data", async ({
  page,
}) => {
  const person = {
    id: "char",
    name: "Nora",
    code: "games",
    category: "games",
    messages: 54,
    author: { id: "writer", username: "Writer" },
    picture: "",
    scene: "/scenes/nyla.webp",
    description: "A test",
  };
  const profile = {
    guest: true,
    username: "Tester",
    canChat: true,
    subscriber: false,
  };
  const counts: Record<string, number> = {};
  const reports: string[] = [];
  await page.route("**/api/live", async (route) => {
    const d = route.request().postDataJSON() || {};
    const k = d.action || "site";
    counts[k] = (counts[k] || 0) + 1;
    const reply = (json: unknown) => route.fulfill({ json });
    switch (k) {
      case "site":
        return reply({ enabled: true, guests: true, profile });
      case "sections":
        return reply([{ key: "original", items: [person] }]);
      case "directory":
        return reply({ items: [person] });
      case "character":
        return reply(person);
      case "user":
        return reply({
          id: "writer",
          username: "Writer",
          name: "A writer",
          followers: 4,
          characters: [person],
        });
      case "recents":
        return reply([]);
      case "open":
        return reply({ id: "thread", person });
      case "history":
        return reply({
          messages: [
            {
              chatId: "thread",
              id: "msg",
              isCompleted: true,
              isFromUser: false,
              text: "Привет!",
            },
          ],
        });
      case "report":
        reports.push([d.kind, d.id, d.reason].join("/"));
        return reply({ ok: true });
      default:
        return route.fulfill({ status: 400 });
    }
  });
  await page.goto("/");
  await expect(page.locator(".daily")).toBeVisible();
  for (const i of [1, 2, 1]) {
    await page.locator(".tabs button").nth(i).click();
    await expect(page.locator(".people .traffic")).toHaveText("54");
  }
  expect(counts.directory).toBe(2);
  await page.locator(".poster").first().click();
  await expect(page).toHaveTitle("Nora · Lunivo");
  await page.locator(".commands .primary").click();
  await expect(page.locator(".suggestions button")).toHaveCount(3);
  await expect(page.getByText("New reply")).toHaveCount(0);
  await page.locator(".compose textarea").fill("An unsent note");
  async function report() {
    const modal = page.getByRole("dialog");
    await modal.getByRole("radio", { name: "Other" }).check();
    await expect(modal.locator("button[type=submit]")).toBeDisabled();
    await modal.locator("textarea").fill("Test details");
    await modal.locator("button[type=submit]").click();
    await expect(modal).toContainText("Report sent");
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
  }
  await page.locator(".flag").click();
  await report();
  await page.locator(".chat-link").click();
  await page.locator(".commands button").last().click();
  await report();
  await page.locator(".author").click();
  await expect(page.locator(".byline")).toContainText("A writer");
  await page.locator(".byline .quiet").click();
  await report();
  expect(reports).toEqual([
    "message/msg/other",
    "character/char/other",
    "user/writer/other",
  ]);
  await page.goBack();
  await expect(page.locator(".author")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".compose textarea")).toHaveValue("An unsent note");
  await expect(page.locator(".bubble.response")).toHaveText("Привет!");
  expect(counts.history).toBe(1);
  expect(counts.character).toBe(1);
  await page.locator("header select").selectOption("uk");
  await page.reload();
  await expect(page.locator(".live header select")).toHaveValue("uk");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "An unsent note",
  );
});
test("browse before joining, return to sign in and change language", async ({
  page,
}) => {
  const actions: string[] = [];
  await page.route("**/api/live", (r) => {
    if (r.request().method() === "POST")
      actions.push(r.request().postDataJSON().action);
    return r.fulfill({ json: { enabled: true, guests: true } });
  });
  await page.route("**/api/showcase", (r) =>
    r.fulfill({
      json: [
        {
          key: "original",
          items: [{ id: "char", name: "Nora", description: "A test" }],
        },
      ],
    }),
  );
  await page.goto("/");
  await page.locator(".daily .primary").click();
  await expect(page.locator(".guest-dialog")).toContainText("Nora");
  await page.locator(".guest-dialog .switch-mode").click();
  const auth = page.locator("dialog[open]");
  await auth.locator(".switch-mode").click();
  await expect(auth.locator("input[type=password]")).toHaveCount(0);
  await auth.getByRole("button", { name: "Back" }).click();
  await expect(auth.locator("input[type=password]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("header select").selectOption("es");
  await expect(page.locator(".daily")).toContainText("Personajes del día");
  expect(actions).toEqual([]);
});

test("the first guest turn stays in place during delivery, navigation and stream recovery", async ({
  page,
}) => {
  const intro = "Доброе утро!";
  const person = {
    id: "char",
    name: "Nora",
    category: "games",
    description: "A description",
    picture: "",
    scene: "/scenes/nyla.webp",
  };
  const thread = { person, id: "room" };
  const messages: object[] = [];
  let sendCount = 0,
    streamCount = 0;
  let unblock!: () => void;
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route("**/api/live", async (r) => {
    const d = r.request().postDataJSON() || {};
    const reply = (json: unknown) => r.fulfill({ json });
    switch (d.action) {
      case undefined:
        return reply({
          enabled: true,
          guests: true,
          profile: { guest: true, username: "Tester", canChat: true },
        });
      case "recents":
        return reply(messages.length ? [thread] : []);
      case "sections":
        return reply([{ key: "original", items: [person] }]);
      case "history":
        return reply({ messages });
      case "open":
        return reply({ ...thread, person: { ...person, intro } });
      case "character":
        return reply({ ...person, intro });
      case "send": {
        sendCount++;
        await gate;
        const info = {
          chatId: "room",
          isCompleted: true,
          isFailedCompleting: false,
        };
        messages.push(
          { ...info, id: "one", isFromUser: true, text: d.text },
          { ...info, id: "two", isFromUser: false, text: "Полный ответ" },
        );
        return reply({ mine: "one", message: "two" });
      }
      case "stream":
        streamCount++;
        return r.fulfill({
          contentType: "application/x-ndjson",
          body:
            JSON.stringify({
              chunk: "Пол",
              isComplete: false,
              isFailed: false,
            }) + "\n",
        });
      default:
        return r.abort();
    }
  });
  await page.goto("/");
  await page.locator(".daily .primary").click();
  const opening = page.locator(".opening");
  await expect(opening).toContainText(intro);
  const greeting = await opening.elementHandle();
  await page.locator(".compose textarea").fill("Привет");
  await page.locator(".compose textarea").press("Enter");
  await expect(page.locator(".messages .bubble")).toHaveCount(3);
  await expect(page.locator(".mine")).toHaveText("Привет");
  await expect(page.locator(".compose textarea")).toHaveValue("");
  const mine = await page.locator(".mine").elementHandle();
  await page.locator(".chat-link").click();
  await expect(page.locator(".profile-page")).toBeVisible();
  unblock();
  await expect.poll(() => streamCount).toBe(1);
  await page.goBack();
  await expect(page.locator(".messages .bubble")).toHaveText([
    /Доброе утро!/,
    "Привет",
    "Полный ответ",
  ]);
  expect(
    await greeting!.evaluate(
      (node) => node === document.querySelector(".messages .bubble"),
    ),
  ).toBe(true);
  expect(
    await mine!.evaluate((node) => node === document.querySelector(".mine")),
  ).toBe(true);
  await expect(page.locator(".compose textarea")).toHaveValue("");
  await expect(page.locator("[role=alert]")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".messages .bubble")).toHaveText([
    /Доброе утро!/,
    "Привет",
    "Полный ответ",
  ]);
  expect(sendCount).toBe(1);
  expect(streamCount).toBe(1);
});

test("replies show actions and pictures, and a guest can sign in without leaving", async ({
  page,
}) => {
  const picture = "/scenes/nyla.webp",
    slow = "/scenes/zoe.webp";
  await page.route("**" + slow, async (r) => {
    await new Promise((done) => setTimeout(done, 400));
    await r.continue();
  });
  await page.setViewportSize({ width: 375, height: 560 });
  const person = {
    id: "char",
    name: "Nora",
    category: "games",
    description: "A test",
    picture: "",
    scene: picture,
    intro: "*She waves.* Hi!",
  };
  const reply = {
    chatId: "room",
    isFromUser: false,
    isCompleted: true,
    isFailedCompleting: false,
  };
  let failed = false;
  await page.route("**/api/live", (r) => {
    const d = r.request().postDataJSON() || {};
    const json = (json: unknown) => r.fulfill({ json });
    switch (d.action) {
      case undefined:
        return json({
          enabled: true,
          guests: true,
          profile: { guest: true, username: "Tester", canChat: true },
        });
      case "recents":
        return json([{ id: "room", person }]);
      case "sections":
        return json([{ key: "original", items: [person] }]);
      case "open":
        return json({ id: "room", person });
      case "character":
        return json(person);
      case "history":
        return json({
          messages: [
            { ...reply, id: "zero", text: "Hello", isFromUser: true },
            { ...reply, id: "one", text: "*A nod.* Look at this." },
            { ...reply, id: "two", text: "", isImage: true, image: slow },
          ],
        });
      case "forgot":
      case "check":
        return json({ ok: true });
      case "login":
        failed = true;
        return r.fulfill({ status: 401, json: {} });
      case "reset":
        return json({
          profile: { guest: false, username: "Nina", canChat: true },
        });
      default:
        return r.abort();
    }
  });
  await page.goto("/#chat/room");
  await expect(page.locator(".opening em")).toHaveText("She waves.");
  await expect(page.locator(".response")).toHaveText("A nod. Look at this.");
  await expect(page.locator(".picture img")).toHaveAttribute("src", slow);
  // The latest message stays in view once the picture takes its place.
  await expect
    .poll(() =>
      page
        .locator(".picture img")
        .evaluate((e: HTMLImageElement) => e.complete && e.clientHeight),
    )
    .toBeGreaterThan(100);
  await expect
    .poll(() =>
      page
        .locator(".log")
        .evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight),
    )
    .toBeLessThan(3);
  await page.locator("header .icon").first().click();
  await page.locator(".me:visible, header .icon.mobile:visible").click();
  await page.locator(".menu").getByText("Sign in").click();
  const auth = page.locator("dialog[open]");
  await auth.getByLabel("Email").fill("nina@example.com");
  await auth.getByLabel("Password").fill("not-the-one");
  await auth.locator("[type=submit]").click();
  await expect(auth.getByRole("alert")).toBeVisible();
  expect(failed).toBe(true);
  await auth.locator(".forgot").click();
  await auth.locator("[type=submit]").click();
  await auth.locator(".code").fill("123456");
  await auth.locator("[type=submit]").click();
  await auth.getByLabel("New password").fill("a-better-one");
  await auth.locator("[type=submit]").click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.locator(".me:visible, header .icon.mobile:visible").click();
  await expect(page.locator(".menu h2")).toHaveText("Nina");
});
