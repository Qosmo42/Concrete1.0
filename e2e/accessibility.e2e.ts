import type { Page } from "@playwright/test";
import {
  bearer,
  createEvent,
  expect,
  expectAccessible,
  join,
  openAs,
  test,
  unfold,
  NEXT_SAT,
  SAT,
  SUN,
} from "./app.ts";

async function busyEvent(page: Page, granularity: "day" | "parts") {
  const host = await createEvent(page.request, {
    granularity,
    description: "Bring a game.",
    location: "Flat 3",
  });
  const at = (date: string) => (granularity === "day" ? date : `${date}/evening`);
  await join(page.request, host.eventId, "Ana", {
    [at(SAT)]: "free",
    [at(SUN)]: "maybe",
    [at(NEXT_SAT)]: "busy",
  });
  return host;
}

async function expectNoSidewaysScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
}

for (const [name, path] of [
  ["home", "/"],
  ["new event", "/new"],
  ["page not found", "/nothing/here"],
  ["event not found", "/e/doesnotexist"],
] as const) {
  test(`${name} passes axe`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });
}

test("the setup form passes axe while showing errors", async ({ page }) => {
  await page.goto("/new");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.locator("[aria-invalid=true]").first()).toBeVisible();
  await expectAccessible(page);
});

for (const granularity of ["day", "parts"] as const) {
  test(`the event page passes axe for a visitor and the host (${granularity})`, async ({
    page,
  }) => {
    const host = await busyEvent(page, granularity);
    await page.goto(`/e/${host.eventId}`);
    await expect(page.getByLabel("Your name")).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await openAs(page, host);
    await expect(page.getByRole("button", { name: "Edit event" })).toBeVisible();
    for (const line of ["Who is in", "Use another device"]) await unfold(page, line);
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });
}

test("host dialogs pass axe", async ({ page }) => {
  await openAs(page, await busyEvent(page, "day"));
  await unfold(page, "Who is in");
  for (const name of ["Edit event", "Remove Ana", "Delete event"]) {
    if (name === "Delete event") await page.getByRole("button", { name: "Edit event" }).click();
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});

test("a final date passes axe", async ({ page }) => {
  const host = await busyEvent(page, "day");
  await page.request.put(`/api/events/${host.eventId}/final`, {
    headers: bearer(host.token),
    data: { slot: SAT },
  });
  await page.goto(`/e/${host.eventId}`);
  await expect(page.getByRole("region", { name: "Final date" })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});
