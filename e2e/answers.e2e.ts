import type { Locator } from "@playwright/test";
import {
  alert,
  bestDates,
  createEvent,
  dayName,
  drag,
  expect,
  expectSlot,
  join,
  mark,
  markAll,
  openAs,
  save,
  slot,
  test,
  view,
  MON,
  NEXT_SAT,
  NEXT_SUN,
  SAT,
  SUN,
} from "./app.ts";

const FIVE = [SAT, SUN, MON, NEXT_SAT, NEXT_SUN];

test("each tap moves a day on: free, maybe, busy, then not answered", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  for (const state of ["free", "maybe", "busy", "unanswered", "free"] as const) {
    await slot(page, SAT).click();
    await expectSlot(page, state, SAT);
  }
  await expectSlot(page, "unanswered", SUN);
});

test("a day whose parts differ starts again from free", async ({ page }) => {
  const host = await createEvent(page.request, { granularity: "parts", dates: [SAT] });
  await openAs(page, host);
  const allDay = page.getByRole("button", { name: "Sat 9 Jan, all day" });
  await mark(page, "busy", SAT, "evening");
  for (const state of ["free", "maybe", "busy", "unanswered"] as const) {
    await allDay.click();
    for (const part of ["morning", "afternoon", "evening"] as const) {
      await expectSlot(page, state, SAT, part);
    }
  }
});

test("day parts: one tap on the day sets all three, then one part is changed", async ({ page }) => {
  const host = await createEvent(page.request, { granularity: "parts", dates: [SAT, SUN] });
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Sat 9 Jan, all day" }).click();
  await mark(page, "busy", SAT, "afternoon");
  await expectSlot(page, "free", SAT, "morning");
  await expectSlot(page, "busy", SAT, "afternoon");
  await expectSlot(page, "free", SAT, "evening");
  await expectSlot(page, "unanswered", SUN, "morning");
  await save(page);
  const { participants } = await view(page.request, host.eventId);
  expect(participants.find((p) => p.name === "Ana")?.answers).toEqual({
    [`${SAT}/morning`]: "free",
    [`${SAT}/afternoon`]: "busy",
    [`${SAT}/evening`]: "free",
  });
});

test("a two-day event ranks runs of two days and treats a gap as no window", async ({ page }) => {
  const host = await createEvent(page.request, {
    duration: { unit: "days", value: 2 },
    dates: FIVE,
  });
  const all = (dates: string[]) => Object.fromEntries(dates.map((d) => [d, "free" as const]));
  await join(page.request, host.eventId, "Ana", { ...all(FIVE), [SAT]: "busy" });
  await join(page.request, host.eventId, "Ben", { ...all(FIVE), [MON]: "maybe" });
  await openAs(page, host);
  // Hana has not answered. Ana rules out the first pair; Ben is only a maybe for the second.
  await expect(bestDates(page)).toHaveCount(3);
  await expect(bestDates(page).nth(0)).toContainText("16");
  await expect(bestDates(page).nth(1)).toContainText("11");
  await expect(bestDates(page).nth(2)).toContainText("9");
});

test("no date suits everyone: the page says so and names who is missing", async ({ page }) => {
  const host = await createEvent(page.request, { dates: [SAT, SUN] });
  await join(page.request, host.eventId, "Ana", { [SAT]: "free", [SUN]: "busy" });
  await join(page.request, host.eventId, "Ben", { [SAT]: "free", [SUN]: "free" });
  await page.goto(`/e/${host.eventId}`);
  await expect(page.getByText(/no (date|day|time).*everyone/i).first()).toBeVisible();
  await expect(bestDates(page).first()).toContainText(dayName(SAT));
  await expect(bestDates(page).first()).toContainText("Hana");
});

test("dragging gives every day it crosses the first one's next answer", async ({
  page,
  hasTouch,
}) => {
  const dates = ["2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"];
  const host = await createEvent(page.request, { dates });
  await openAs(page, host);
  await mark(page, "free", "2027-01-12");
  await mark(page, "busy", "2027-01-13");
  await drag(page, "2027-01-12", "2027-01-14", slot, hasTouch);
  for (const date of dates.slice(0, 3)) await expectSlot(page, "maybe", date);
  await expectSlot(page, "unanswered", "2027-01-15");
});

test("mark all, then clear one answer", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  await markAll(page, "Free");
  await mark(page, "unanswered", SUN);
  await save(page);
  const { participants } = await view(page.request, host.eventId);
  expect(participants[0]?.answers).toEqual({ [SAT]: "free", [NEXT_SAT]: "free" });
});

test("mark all works for every answer, and Clear takes them all away", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  await mark(page, "busy", SUN);
  for (const [choice, state] of [
    ["Maybe", "maybe"],
    ["Busy", "busy"],
    ["Clear", "unanswered"],
  ] as const) {
    await markAll(page, choice);
    for (const date of [SAT, SUN, NEXT_SAT]) await expectSlot(page, state, date);
  }
});

test("joining, painting and saving works with the keyboard alone", async ({
  page,
  browserName,
}) => {
  // Safari only tabs to buttons with Option held, unless a system setting is on.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  const focused = () => page.locator(":focus");
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 60; i += 1) {
      if ((await focused().and(target).count()) === 1) return;
      await page.keyboard.press(tab);
    }
    throw new Error(`Tab never reached ${target}`);
  };
  await page.getByLabel("Your name").waitFor();
  await tabTo(page.getByLabel("Your name"));
  await page.keyboard.type("Ana");
  await tabTo(slot(page, SAT));
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expectSlot(page, "maybe", SAT);
  // Shift with an arrow does what a drag does.
  await page.keyboard.press("Shift+ArrowRight");
  await expectSlot(page, "busy", SAT);
  await expectSlot(page, "busy", SUN);
  await tabTo(page.getByRole("button", { name: "Save" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /^Saved\./ })).toBeVisible();
  const { participants } = await view(page.request, host.eventId);
  expect(participants[1]).toMatchObject({
    name: "Ana",
    answers: { [SAT]: "busy", [SUN]: "busy" },
  });
});

test("Enter after the name moves on to the dates instead of joining empty", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.keyboard.press("Enter");
  await expect(slot(page, SAT)).toBeFocused();
  expect((await view(page.request, host.eventId)).participants).toHaveLength(1);
});

test("a taken name is refused and nothing painted is lost", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("  hANA ");
  await slot(page, SAT).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/(taken|already)/i).first()).toBeVisible();
  await expectSlot(page, "free", SAT);
  await page.getByLabel("Your name").fill("Hana B");
  await save(page);
});

test("a failed save keeps the work, says it is unsaved and can be retried", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  await slot(page, SAT).click();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(alert(page)).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await expectSlot(page, "free", SAT);
  await page.context().setOffline(false);
  await save(page);
});

test("a refresh on focus brings in others without losing unsaved changes", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  await slot(page, SAT).click();
  await join(page.request, host.eventId, "Ana", { [SAT]: "busy" });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Ana").first()).toBeVisible();
  await expectSlot(page, "free", SAT);
  await expect(page.getByText("Unsaved changes")).toBeVisible();
});

test("a save still works when the host has just removed one of the dates", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ana");
  await markAll(page, "Free");
  const patch = await page.request.patch(`/api/events/${host.eventId}`, {
    headers: { Authorization: `Bearer ${host.token}` },
    data: { dates: [SAT, SUN] },
  });
  expect(patch.status()).toBe(200);
  await save(page);
  await expect(slot(page, NEXT_SAT)).toHaveCount(0);
  await expect(page.getByText(/taken away Sat 16 Jan/)).toBeVisible();
});

test("joining shows who else joined since the page was opened", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ben");
  await join(page.request, host.eventId, "Ana", { [SAT]: "free" });
  await slot(page, SAT).click();
  await save(page);
  await expect(bestDates(page).first()).toContainText("2 of 3 can come");
});

test("a date made final mid-edit stops the save and explains why", async ({ page }) => {
  const host = await createEvent(page.request);
  await page.goto(`/e/${host.eventId}`);
  await page.getByLabel("Your name").fill("Ana");
  await slot(page, SAT).click();
  await page.request.put(`/api/events/${host.eventId}/final`, {
    headers: { Authorization: `Bearer ${host.token}` },
    data: { slot: SAT },
  });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("region", { name: "Final date" })).toContainText(dayName(SAT));
});

test("dates in several months are one calendar, cut to the weeks that matter", async ({ page }) => {
  const host = await createEvent(page.request, { dates: [SAT, "2027-01-30", "2027-04-14"] });
  await openAs(page, host);
  await expect(page.getByRole("grid")).toHaveCount(1);
  for (const month of ["January 2027", "April 2027"]) {
    await expect(page.getByRole("grid").getByText(month)).toBeVisible();
  }
  await expect(page.getByRole("button", { name: dayName("2027-01-20") })).toBeVisible();
  for (const unused of ["2027-01-01", "2027-02-10", "2027-04-01", "2027-04-25"]) {
    await expect(page.getByRole("button", { name: dayName(unused) })).toHaveCount(0);
  }
  // The arrows carry on over the months in between, and Page Up comes back.
  await slot(page, "2027-01-30").focus();
  await page.keyboard.press("ArrowRight");
  await expect(slot(page, "2027-04-14")).toBeFocused();
  await page.keyboard.press("PageUp");
  await expect(slot(page, SAT)).toBeFocused();
});

test("Save shows only while there is something to save, and keeps the focus", async ({ page }) => {
  const host = await createEvent(page.request);
  await openAs(page, host);
  const button = page.getByRole("button", { name: "Save" });
  await expect(button).toHaveCount(0);
  await slot(page, SAT).click();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your answers" })).toBeFocused();
});
