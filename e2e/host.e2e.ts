import {
  bestDates,
  createEvent,
  dayName,
  expect,
  join,
  openAs,
  slot,
  test,
  unfold,
  view,
  NEXT_SAT,
  SAT,
  SUN,
} from "./app.ts";

const ANSWERS = { [SAT]: "free", [SUN]: "free", [NEXT_SAT]: "busy" } as const;

test("editing details and removing a date, then putting it back", async ({ person }) => {
  const page = await person();
  const host = await createEvent(page.request);
  await join(page.request, host.eventId, "Ana", ANSWERS);
  await openAs(page, host);

  const toggleSunday = async () => {
    await page.getByRole("button", { name: "Edit event" }).click();
    const form = page
      .getByRole("dialog")
      .or(page.getByRole("form", { name: /edit/i }))
      .first();
    await form
      .getByRole("grid")
      .getByRole("button", { name: dayName(SUN) })
      .click();
    await form.getByLabel("Event name").fill("Board games, round two");
    await form.getByRole("button", { name: /save/i }).click();
    await expect(form).toBeHidden();
  };
  await toggleSunday();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Board games, round two");
  await expect(slot(page, SUN)).toHaveCount(0);
  await expect(bestDates(page)).toHaveCount(2);
  expect((await view(page.request, host.eventId)).participants[1]?.answers).toEqual({
    [SAT]: "free",
    [NEXT_SAT]: "busy",
  });

  await toggleSunday();
  await expect(slot(page, SUN)).toBeVisible();
  expect((await view(page.request, host.eventId)).participants[1]?.answers).toEqual(ANSWERS);
});

test("removing a person asks first, and they can join again", async ({ person }) => {
  const page = await person();
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana", ANSWERS);
  await openAs(page, host);
  await unfold(page, "Who is in");
  const remove = page.getByRole("button", { name: "Remove Ana" });
  await remove.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /cancel|keep/i })
    .click();
  expect((await view(page.request, host.eventId)).participants).toHaveLength(2);
  await expect(remove).toBeFocused();
  await remove.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /remove/i })
    .click();
  await expect(remove).toHaveCount(0);

  const friend = await person();
  await openAs(friend, ana);
  await expect(friend.getByLabel("Your name")).toHaveValue("");
});

test("a friend can leave", async ({ page }) => {
  const host = await createEvent(page.request);
  const ana = await join(page.request, host.eventId, "Ana", ANSWERS);
  await openAs(page, ana);
  await unfold(page, "Who is in");
  await page.getByRole("button", { name: "Leave event" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /leave/i }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("");
  expect((await view(page.request, host.eventId)).participants.map((p) => p.name)).toEqual([
    "Hana",
  ]);
});

test("deleting asks first, then the link is dead for everyone", async ({ person }) => {
  const page = await person();
  const host = await createEvent(page.request);
  await openAs(page, host);
  await page.getByRole("button", { name: "Edit event" }).click();
  await page.getByRole("button", { name: "Delete event" }).click();
  await page
    .getByRole("dialog", { name: "Delete this event?" })
    .getByRole("button", { name: /delete/i })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Event deleted");
  expect((await page.request.get(`/api/events/${host.eventId}`)).status()).toBe(404);
  const friend = await person();
  await friend.goto(`/e/${host.eventId}`);
  await expect(friend.getByLabel("Your name")).toBeHidden();
});

test("the host can settle on a date before anyone has answered", async ({ page }) => {
  await openAs(page, await createEvent(page.request));
  await expect(bestDates(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Show all 3 dates" }).click();
  await unfold(page, dayName(SUN));
  await page.getByRole("button", { name: new RegExp(`Make final.*${dayName(SUN)}`) }).click();
  await expect(page.getByRole("region", { name: "Final date" })).toContainText(dayName(SUN));
});
