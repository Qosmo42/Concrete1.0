import type { Page } from "@playwright/test";
import {
  bearer,
  createEvent,
  expect,
  expectAccessible,
  expectSlot,
  join,
  openAs,
  save,
  test,
  unfold,
  view,
  SAT,
  SUN,
} from "./app.ts";

test("coming back in the same browser remembers you", async ({ page }) => {
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana", { [SAT]: "maybe" });
  await openAs(page, ana);
  await page.goto("/");
  await page.goto(`/e/${host.eventId}`);
  await expect(page.getByLabel("Your name")).toHaveValue("Ana");
  await expectSlot(page, "maybe", SAT);
  await page.getByLabel("Your name").fill("Ana P");
  await save(page);
  const { participants } = await view(page.request, host.eventId);
  expect(participants.map((p) => p.name)).toEqual(["Hana", "Ana P"]);
});

test("a private link moves you to another device and leaves the address bar", async ({
  person,
}) => {
  const phone = await person();
  const host = await createEvent(phone.request);
  const ana = await join(phone.request, host.eventId, "Ana", { [SAT]: "free" });
  await openAs(phone, ana);
  const link = await phone.getByLabel("Private link").inputValue();
  expect(link).toContain(`/e/${host.eventId}#key=${ana.token}`);

  const laptop = await person();
  const sent: string[] = [];
  laptop.on("request", (r) => sent.push(r.url() + (r.headers()["referer"] ?? "")));
  await laptop.goto(link);
  await expect(laptop.getByLabel("Your name")).toHaveValue("Ana");
  await expectSlot(laptop, "free", SAT);
  expect(laptop.url()).not.toContain("key");
  expect(sent.join()).not.toContain(ana.token);
  await laptop.reload();
  await expect(laptop.getByLabel("Your name")).toHaveValue("Ana");
});

test.describe("a friend's private link opened in the host's browser", () => {
  const opened = async (page: Page) => {
    const host = await createEvent(page.request);
    const ana = await join(page.request, host.eventId, "Ana");
    await openAs(page, host);
    await page.goto("/");
    await page.goto(`/e/${ana.eventId}#key=${ana.token}`);
    const question = page.getByRole("dialog", { name: "Who are you here?" });
    await expect(question).toBeVisible();
    expect(page.url()).not.toContain("key");
    return { host, question };
  };
  const isHost = async (page: Page) => {
    await expect(page.getByLabel("Your name")).toHaveValue("Hana");
    await expect(page.getByRole("button", { name: "Edit event" })).toBeVisible();
  };

  test("asks, and Escape keeps the host", async ({ page }) => {
    const { question } = await opened(page);
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await isHost(page);
    await page.reload();
    await isHost(page);
    await expect(question).toBeHidden();
  });

  test("asks again after a reload, and Continue keeps the host", async ({ page }) => {
    const { question } = await opened(page);
    await page.reload();
    await question.getByRole("button", { name: "Continue as Hana" }).click();
    await isHost(page);
  });

  test("offers the host's own link before switching", async ({ page }) => {
    const { host, question } = await opened(page);
    const link = await question.getByLabel("Hana's private link").inputValue();
    expect(link).toContain(`#key=${host.token}`);
    await question.getByRole("button", { name: "Switch to Ana" }).click();
    await expect(page.getByLabel("Your name")).toHaveValue("Ana");
    await expect(page.getByRole("button", { name: "Edit event" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel("Your name")).toHaveValue("Ana");
  });
});

test("a rejected key is dropped and the visitor can join", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, { ...host, token: "not-a-real-key" });
  expect(page.url()).not.toContain("key");
  await page.getByLabel("Your name").fill("Cara");
  await save(page);
  const { participants } = await view(page.request, host.eventId);
  expect(participants.map((p) => p.name)).toEqual(["Hana", "Cara"]);
});

test("with storage blocked the page works and says how to get back", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ana");
  await save(page);
  await expect(page.getByText(/private link.*only way back/i).first()).toBeVisible();
});

test("an unknown event says so", async ({ page }) => {
  await page.goto("/e/doesnotexist");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This event is not here");
  await expect(page.getByLabel("Your name")).toBeHidden();
  await expect(page.getByRole("link").first()).toBeVisible();
});

test("a friend has no host controls, on the page or through the API", async ({ page }) => {
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana", { [SAT]: "free" });
  const ben = await join(page.request, host.eventId, "Ben");
  const stranger = await createEvent(page.request, { title: "Another event" });
  await openAs(page, ana);
  await unfold(page, "Who is in");
  await expect(page.getByRole("button", { name: "Leave event" })).toBeVisible();
  const controls = /edit event|make final|reopen|delete event|^remove /i;
  await expect(page.getByRole("button", { name: controls })).toHaveCount(0);

  const url = `/api/events/${host.eventId}`;
  const attempts = [
    ["PATCH", url, { title: "Mine now" }],
    ["PUT", `${url}/final`, { slot: SAT }],
    ["DELETE", url, undefined],
    ["DELETE", `${url}/participants/${ben.participantId}`, undefined],
    ["DELETE", `${url}/participants/${host.participantId}`, undefined],
  ] as const;
  for (const [method, path, data] of attempts) {
    const as = async (headers: Record<string, string>) =>
      (await page.request.fetch(path, { method, headers, ...(data && { data }) })).status();
    expect(await as(bearer(ana.token)), `friend: ${method} ${path}`).toBe(403);
    expect(await as(bearer(stranger.token)), `other host: ${method} ${path}`).toBe(401);
    expect(await as({}), `no token: ${method} ${path}`).toBe(401);
  }
  const after = await view(page.request, host.eventId);
  expect(after.event).toMatchObject({ title: "Board games", finalSlot: null });
  expect(after.participants.map((p) => p.name)).toEqual(["Hana", "Ana", "Ben"]);
});

test("nobody's key or hash is ever in what the API shows", async ({ page }) => {
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana", { [SUN]: "free" });
  const response = await page.request.get(`/api/events/${host.eventId}`, {
    headers: bearer(host.token),
  });
  const body = await response.text();
  expect(body).not.toContain(host.token);
  expect(body).not.toContain(ana.token);
  expect(body).not.toMatch(/token|hash/i);
  expect(response.headers()["cache-control"]).toBe("no-store");
});

test("the link in the header is the group link, never the private one", async ({ page }) => {
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana");
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.assign(window, { copied });
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void copied.push(text) },
    });
  });
  await openAs(page, ana);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeAttached();
  const copied = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
  expect(copied).toEqual([new URL(`/e/${host.eventId}`, page.url()).href]);
});

test("when copying is blocked the group link is shown to copy by hand", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("Blocked")) },
    });
  });
  await page.goto(`/e/${host.eventId}`);
  await page.getByRole("button", { name: "Copy link" }).click();
  const dialog = page.getByRole("dialog", { name: "Copy this link" });
  await expect(dialog.getByLabel("Group link")).toHaveValue(new RegExp(`/e/${host.eventId}$`));
  await expectAccessible(page);
});
