import { test, expect } from "vitest";
import { read, questions, tasks, safe, exportBrief } from "../src/engine";
import {
  planReply,
  reconcilePlan,
  questionSlots,
  reanalyseSaved,
} from "../src/replies";
const initial = read(
  "We might need a photo gallery. We might need a blog. We may need online payments. Budget is around 35000.",
);
const [gallery, blog, pay, budget] = questions(initial);
const sent = [budget, gallery, blog, pay]
  .map((q, j) => j + 1 + ". " + q.question)
  .join("\n");
const run = (s: string) =>
  reconcilePlan(planReply(s, initial, sent), initial, [], []);

test("reordered numbers refer to the copied subset including repeated answers", () => {
  const r = run(
    "[18:22, 20/12/2026] Riya: Q3: No\n1) INR 35,000 fixed\n2. No\n4 - Razorpay",
  );
  expect(r.applied.map((i) => i.match)).toEqual([
    blog.id,
    budget.id,
    gallery.id,
    pay.id,
  ]);
  expect(r.pending).toHaveLength(0);
  expect(tasks(r.items).filter((t) => t.text.endsWith("No"))).toHaveLength(2);
  expect(exportBrief("Site", r.items)).toContain(gallery.question + " — No");
  expect(r.applied[2].quote).toBe("No");
  expect(questions(initial)[0]).toBe(gallery);
});
test("closed slots never renumber subsequent answers or overwrite prior responses", () => {
  const r = run("2. Yes");
  const follow = planReply("2. No\n3) Yes", r.items, sent);
  expect(follow.map((x) => x.row.match)).toEqual(["", blog.id]);
  expect(questionSlots(r.items, sent)[1].item).toBeUndefined();
  const result = reconcilePlan(follow, r.items, [], []);
  expect(result.pending).toHaveLength(1);
  expect(result.items.find((i) => i.title === "Photo gallery")?.quote).toBe(
    "Yes",
  );
});
test("literal question plus reply and custom questions", () => {
  const custom = initial.map((i) =>
    i === blog
      ? { ...i, question: "Do you want weekly articles?", asked: true }
      : i,
  );
  const plan = planReply(
    "Do you want weekly articles?\nAnswer: Yes\n" + gallery.question + " No",
    custom,
  );
  expect(plan.map((p) => p.row.match)).toEqual([blog.id, gallery.id]);
  expect(reconcilePlan(plan, custom, [], []).applied).toHaveLength(2);
});
test("bare answers need a link and a yes cannot settle a price or a compound question", () => {
  const results = run("Yes\nNo");
  expect(results.pending).toHaveLength(2);
  expect(results.applied).toHaveLength(0);
  const ambiguous = run("1. Yes\n4. Yes\n2. Maybe");
  expect(ambiguous.pending).toHaveLength(3);
  expect(ambiguous.applied).toHaveLength(0);
});
test("manual selection can assign each unnumbered answer independently", () => {
  const raw = "Yes\nNo";
  const [a, b] = planReply(raw, initial, sent);
  const result = reconcilePlan(
    planReply(raw, initial, sent, [], {
      [a.key]: gallery.id,
      [b.key]: blog.id,
    }),
    initial,
    [],
    [],
  );
  expect(result.applied.map((i) => [i.question, i.text])).toEqual([
    [gallery.question, "Yes"],
    [blog.question, "No"],
  ]);
  expect(result.applied.every(safe)).toBe(true);
});
test("number/topic collisions and conflicting duplicates never silently apply", () => {
  const r = run("2. Budget is INR 50000.\n3. No\n3. Yes\n9. No");
  expect(r.applied).toHaveLength(0);
  expect(r.pending).toHaveLength(4);
  expect(r.pending[0].match).toBe("");
});
test("no clipboard, omitted lines and unrelated ordinal labels still allow topic matching", () => {
  const plan = planReply("1. No\n2. INR 36000 fixed", initial, "", [
    gallery.id,
  ]);
  expect(plan.map((x) => x.row.match)).toEqual([blog.id, budget.id]);
  expect(planReply("Budget is INR 45000.", initial, sent)[0].row.match).toBe(
    budget.id,
  );
});
test("saved answers use the historic question list", () => {
  const r = reanalyseSaved("", initial, "2. No\n4. Razorpay", [], [], [], sent);
  expect(r.applied.map((i) => i.match)).toEqual([gallery.id, pay.id]);
});
test("replaying a mixed group does not reopen an already answered gallery", () => {
  const raw = "2. No\n3. Maybe";
  const r = run(raw);
  const replayed = reanalyseSaved(
    "We might need a photo gallery. We might need a blog. We may need online payments. Budget is around 35000.",
    r.items,
    raw,
    [],
    [],
    [],
    sent,
    r.pending,
  );
  expect(replayed.pending.map((p) => p.quote)).toEqual(["Maybe"]);
  expect(
    questions(replayed.items).some((i) => i.title === "Photo gallery"),
  ).toBe(false);
  expect(
    planReply("Yes, we need a photo gallery.", replayed.items)[0].row.match,
  ).toBe(r.applied[0].id);
});
test("inline numbers stay with their own answers", () => {
  const r = run("3) Yes 2) No");
  expect(r.applied.map((i) => i.match)).toEqual([blog.id, gallery.id]);
});
