import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";
import type {
  Answers,
  Answer,
  CreateEventInput,
  EventView,
  Joined,
  Part,
} from "../shared/contract.ts";

/** Browsers think it is Monday 4 January 2027, so the calendar always opens on the same month. */
export const TODAY = new Date("2027-01-04T10:00:00Z");
export const SAT = "2027-01-09";
export const SUN = "2027-01-10";
export const MON = "2027-01-11";
export const NEXT_SAT = "2027-01-16";
export const NEXT_SUN = "2027-01-17";

type Fixtures = {
  /** Opens a page as a new person: their own browser context, storage and nothing else. */
  person: () => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  person: async ({ browser }, use) => {
    const problems: string[] = [];
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async () => {
      // Their own address too, so the real rate limiter stays on without tests sharing a budget.
      const byte = () => Math.floor(Math.random() * 254) + 1;
      const context = await browser.newContext({
        extraHTTPHeaders: { "CF-Connecting-IP": `10.${byte()}.${byte()}.${byte()}` },
      });
      contexts.push(context);
      context.on("weberror", (error) => problems.push(String(error.error())));
      context.on("console", (message) => {
        if (/content security policy/i.test(message.text())) problems.push(message.text());
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(TODAY);
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems, "uncaught errors or CSP violations").toEqual([]);
  },
  page: async ({ person }, use) => use(await person()),
});

export { expect };

export async function createEvent(
  request: APIRequestContext,
  input: Partial<CreateEventInput> = {},
): Promise<Joined> {
  const data = {
    title: "Board games",
    granularity: "day",
    dates: [SAT, SUN, NEXT_SAT],
    hostName: "Hana",
    ...input,
  };
  const response = await request.post("/api/events", { data });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function join(
  request: APIRequestContext,
  eventId: string,
  name: string,
  answers: Answers = {},
): Promise<Joined> {
  const url = `/api/events/${eventId}/participants`;
  const response = await request.post(url, { data: { name, answers } });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function view(request: APIRequestContext, eventId: string): Promise<EventView> {
  const response = await request.get(`/api/events/${eventId}`);
  expect(response.status()).toBe(200);
  return response.json();
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Opens an event as someone who already joined, the way a person moves to a new device. */
export async function openAs(page: Page, { eventId, token }: Joined) {
  await page.goto(`/e/${eventId}#key=${token}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** "Saturday 9 January 2027" */
export function dayName(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(",", "");
}

const SAID: Record<Answer | "unanswered", string> = {
  free: "free",
  maybe: "maybe",
  busy: "busy",
  unanswered: "not answered",
};

export function slot(page: Page, date: string, part?: Part) {
  const label = part ? `${dayName(date)} ${part}` : dayName(date);
  const states = Object.values(SAID).join("|");
  return page.getByRole("button", { name: new RegExp(`^${label}, (${states})$`, "i") });
}

export async function expectSlot(page: Page, state: keyof typeof SAID, date: string, part?: Part) {
  const label = part ? `${dayName(date)} ${part}` : dayName(date);
  await expect(slot(page, date, part)).toHaveAccessibleName(
    new RegExp(`^${label}, ${SAID[state]}$`, "i"),
  );
}

/** Taps a slot until it says `state`, as a person would. */
export async function mark(page: Page, state: keyof typeof SAID, date: string, part?: Part) {
  const target = slot(page, date, part);
  for (let taps = 0; taps < 4; taps += 1) {
    const name = (await target.getAttribute("aria-label")) ?? "";
    if (name.endsWith(`, ${SAID[state]}`)) return;
    await target.click();
    await expect(target).not.toHaveAccessibleName(name);
  }
  throw new Error(`${date} never became ${state}`);
}

export async function markAll(page: Page, choice: "Free" | "Maybe" | "Busy" | "Clear") {
  await page
    .getByRole("group", { name: "Mark all as" })
    .getByRole("button", { name: choice })
    .click();
}

export async function save(page: Page) {
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved\./ })).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeHidden();
}

/** The page keeps empty alert regions ready, so look for one that says something. */
export const alert = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

export const bestDates = (page: Page) =>
  page.getByRole("region", { name: "Best dates" }).getByRole("listitem");

/** Opens a folded line, such as "Who is in". */
export const unfold = (page: Page, name: string | RegExp) =>
  page.locator("summary").filter({ hasText: name }).click();

/** Drags the way the device does: a finger on the phone project, a mouse on the desktop one. */
export async function drag(page: Page, from: string, to: string, find = slot, touch = false) {
  await find(page, from).scrollIntoViewIfNeeded();
  const centre = async (date: string) => {
    const box = await find(page, date).boundingBox();
    if (!box) throw new Error(`${date} is not on screen`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const [a, b] = [await centre(from), await centre(to)];
  const steps = Array.from({ length: 10 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * (i + 1)) / 10,
    y: a.y + ((b.y - a.y) * (i + 1)) / 10,
  }));
  if (!touch) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (const { x, y } of steps) await page.mouse.move(x, y);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
  for (const point of steps) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export async function expectAccessible(page: Page) {
  // Text that is still fading in has not reached its real contrast yet.
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running"),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const found = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join("\n")}`);
  expect(found).toEqual([]);
}
