import { test, expect } from "vitest";
import {
  read,
  questions,
  safe,
  exportBrief,
  tasks,
  audit,
} from "../src/engine";
import {
  planReply,
  refineScope,
  reconcilePlan,
  reanalyseSaved,
} from "../src/replies";
const request =
  "Hi, I'm Rahul. I run a yoga studio called FitLife Yoga Studio in Bengaluru.\n\nCurrently, most of our customers contact us through Instagram or phone calls to enquire about classes, timings and fees. It's becoming difficult for us to manage everything manually, so I'm thinking of getting a website developed.\n\nI want something that looks peaceful, professional and attractive. People should be able to see the different yoga classes we offer, our trainers, membership plans and class schedules.\n\nIt would be nice if customers could book classes directly through the website. I'm also thinking about accepting online payments, but I'm not completely sure about that yet.\n\nWe have some photographs of our studio and trainers. I can share those with you. I might need your help writing the website content.\n\nOne more thing, I want to be able to change class timings and membership prices myself without having to contact you every time.\n\nMy budget is somewhere around 40–50k, but we can discuss it depending on the features.\n\nWe're planning to open another branch in April, so ideally, I'd like the website ready before that.\n\nI don't have much technical knowledge about websites, domains or hosting, so I'll need your guidance with those things as well.\n\nCan you let me know what else you need from my side and how much the entire project would cost?";
const answers =
  "1. No, I was just explaining how we currently manage enquiries. We don't need Instagram integration. A contact form and our phone number are sufficient.\n\n2. Customers should select a yoga class, choose an available date and time, enter their name, phone number and email address, and receive a booking confirmation by email. They should also be able to cancel their booking.\n\n3. Yes, we need online payments through Razorpay. Customers should be able to pay for individual classes and monthly memberships.\n\n4. I meant ₹40,000 to ₹50,000 in Indian rupees. ₹40,000 is my preferred budget.\n\n5. My maximum budget is INR 50,000. This is a fixed limit for the complete website development.\n\n6. The website will be considered finished when customers can view classes, book and cancel appointments, make payments and receive confirmation emails. I should also be able to update class schedules, membership prices and trainer details myself. Everything must work properly on mobile and desktop.\n\n7. We need seven pages — Home, About Us, Yoga Classes, Trainers, Membership Plans, Class Schedule and Contact Us.";
const items = read(request);
const copied = questions(items)
  .map((q, j) => j + 1 + ". " + q.question)
  .join("\n");
const run = (input: string) =>
  reconcilePlan(planReply(input, items, copied), items, [], []);
test("natural intake asks about the complete budget range once", () => {
  expect(items.filter((i) => i.area === "Budget")).toHaveLength(1);
  expect(copied).toContain("40k–50k");
  expect(copied).not.toContain("Currently,");
  expect(items.find((i) => i.area === "Handover")?.status).toBe("Missing");
  expect(items.some((i) => i.title === "Content management" && safe(i))).toBe(
    true,
  );
  expect(items.filter((i) => i.area === "Other")).toHaveLength(0);
  for (const i of items.filter((i) => i.at >= 0))
    expect(request.slice(i.at, i.at + i.quote.length)).toBe(i.quote);
});
test.each([
  answers,
  answers.replace(/^\d+\. /gm, ""),
  answers.replace(/^\d+\. /gm, "").replace(/\n+/g, " "),
])("conversational decisions survive clipboard formatting: %#", (input) => {
  const r = run(input);
  expect(r.pending).toHaveLength(0);
  expect(r.applied).toHaveLength(6);
  expect(questions(r.items).map((i) => i.area)).toEqual([
    "Deadline",
    "Content",
    "Hosting",
    "Style",
  ]);
  const brief = exportBrief("Site", r.items);
  for (const part of [
    "don't need Instagram integration",
    "contact form",
    "cancel their booking",
    "confirmation by email",
    "Razorpay",
    "monthly memberships",
    "₹40,000 is my preferred budget",
    "maximum budget is INR 50,000",
    "trainer details",
    "mobile and desktop",
  ])
    expect(brief).toContain(part);
  expect(brief).not.toMatch(/just explaining|Project detail/);
  expect(tasks(r.items).filter((t) => t.area === "Pages")).toHaveLength(7);
  expect(refineScope(request, r.items)).toEqual(r.items);
  expect(
    audit(
      r.items,
      r.items
        .filter(safe)
        .map((i) => i.text)
        .join("\n"),
    ).missing,
  ).toHaveLength(0);
});
test("older copied questions keep their positions and already approved pages", () => {
  const original = items.map((i) =>
    i.area === "Budget"
      ? { ...i, question: "What currency is the 40, and is it a fixed limit?" }
      : i,
  );
  const redundant = read(
    "Can you let me know what else you need from my side and how much the entire project would cost?",
  ).find((i) => i.area === "Budget")!;
  const from = request.indexOf("Can you let");
  const line = request.slice(from);
  const extra = {
    ...redundant,
    at: from,
    id: "Budget-" + from,
    text: line,
    quote: line,
    status: "Unclear" as const,
  };
  const before = [...original, extra];
  const list = questions(before)
    .map((q, j) => j + 1 + ". " + q.question)
    .join("\n");
  const initial = run(answers);
  const page = initial.items.find((i) => i.area === "Pages")!;
  const old = before.map((i) => (i.area === "Pages" ? page : i));
  const done = tasks(old).find((t) => t.area === "Pages")!.id;
  const result = reanalyseSaved(request, old, answers, [done], [], [], list);
  expect(result.applied).toHaveLength(5);
  expect(result.pending).toEqual([]);
  expect(result.done).toEqual([done]);
  expect(result.items.filter((i) => i.area === "Budget")).toHaveLength(1);
});
test.each([
  "4. My fixed budget is INR 40000. My fixed budget is INR 50000.",
  "4. My preferred budget is INR 40000. My maximum budget is USD 50000.",
  "4. My preferred budget is INR 60000. My maximum budget is INR 50000.",
  "3. We need online payments through Razorpay. No online payments.",
  "2. We need booking confirmation. We might need booking cancellation.",
  "2. We need bookings. We do not need bookings.",
])("conflicting or tentative answers stay in review: %s", (raw) => {
  const r = run(raw);
  expect(r.applied).toHaveLength(0);
  expect(r.pending.length).toBeGreaterThan(0);
});
test("single combined budget answer and an unrelated question", () => {
  const r = run(
    answers.split("\n\n").slice(3, 5).join(" ").replace("5. ", "") +
      "\n7. Launch by 31 March 2027.",
  );
  expect(r.applied.map((i) => i.area)).toEqual(["Budget", "Deadline"]);
});
