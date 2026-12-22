import { alert, dayName, drag, expect, test, unfold, MON, NEXT_SAT, SAT, SUN } from "./app.ts";
import type { Page } from "@playwright/test";

const pick = (page: Page, date: string) =>
  page.getByRole("grid").getByRole("button", { name: dayName(date) });

async function fill(page: Page) {
  await page.goto("/new");
  await page.getByLabel("Your name").fill("Hana");
  await page.getByLabel("Event name").fill("Weekend away");
}

const choose = (page: Page, group: string, choice: string) =>
  page.getByRole("radiogroup", { name: group }).getByText(choice, { exact: true }).click();

test("an empty form says what is missing and keeps what was typed", async ({ page }) => {
  await page.goto("/new");
  await page.getByLabel("Event name").fill("Picnic");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/new$/);
  const name = page.getByLabel("Your name");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription(/\S/);
  await expect(page.getByLabel("Event name")).toHaveValue("Picnic");
  await expect(page.getByText(/(pick|choose|add).*(date|day)/i).first()).toBeVisible();
});

test("past days cannot be picked", async ({ page }) => {
  await page.goto("/new");
  await expect(pick(page, "2027-01-03")).toBeDisabled();
  await expect(pick(page, "2027-01-04")).toBeEnabled();
});

test("dragging picks a run of days", async ({ page, hasTouch }) => {
  await fill(page);
  await drag(page, "2027-01-12", "2027-01-15", pick, hasTouch);
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/e\//);
  const id = new URL(page.url()).pathname.split("/").pop();
  const { event } = await (await page.request.get(`/api/events/${id}`)).json();
  expect(event.dates).toEqual(["2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]);
});

test("a length of several days needs that many days in a row", async ({ page }) => {
  await fill(page);
  await unfold(page, "Place, details and length");
  await choose(page, "Rough length", "Days");
  await page.getByLabel("Number of days").fill("3");
  for (const date of [SAT, SUN, NEXT_SAT]) await pick(page, date).click();
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByText(/3 (consecutive )?days|in a row|consecutive/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/new$/);

  await pick(page, MON).click();
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/e\//);
});

test("a failed create keeps the whole form", async ({ page }) => {
  await fill(page);
  await pick(page, SAT).click();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(alert(page)).toBeVisible();
  await expect(page.getByLabel("Event name")).toHaveValue("Weekend away");
  await page.context().setOffline(false);
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Weekend away");
});

test("pressing Create twice makes one event", async ({ page }) => {
  await fill(page);
  await pick(page, SAT).click();
  let creates = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/events")) creates += 1;
  });
  await page.getByRole("button", { name: "Create event" }).dblclick();
  await expect(page).toHaveURL(/\/e\//);
  expect(creates).toBe(1);
});

test("a mistake in the folded fields opens them and takes you there", async ({ page }) => {
  await fill(page);
  await pick(page, SAT).click();
  await unfold(page, "Place, details and length");
  await page.getByLabel("Place").fill("x".repeat(500));
  await unfold(page, "Place, details and length");
  await expect(page.getByLabel("Place")).toBeHidden();
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByLabel("Place")).toBeFocused();
});
