import { it, expect } from "vitest";
import { analyseReply, reconcileReply } from "../src/replies";
import {
  read,
  sample,
  safe,
  tasks,
  questions,
  exportBrief,
  audit,
} from "../src/engine";
const items = read(sample);
it("matches WhatsApp answers by topic and keeps only the client text", () => {
  const result = analyseReply(
    "[18:22, 20/12/2026] Riya: 1. No online ordering.\n2) The fixed budget is INR 60000.\n3. I will purchase the domain and hosting.",
    items,
  );
  expect(result.map((x) => x.area)).toEqual(["Features", "Budget", "Hosting"]);
  expect(result.every((x) => !!x.match && safe(x))).toBe(true);
  expect(result[0].quote).toBe("No online ordering.");
});
it("flags revised dates for review and keeps uncertain replies open", () => {
  const rows = analyseReply(
    "Launch by 27 March 2027. We might need payments.",
    items,
  );
  expect(rows[0].match).toBe(items.find((i) => i.area === "Deadline")?.id);
  expect(safe(rows[1])).toBe(false);
});
it("does not silently resolve short acknowledgements or duplicates", () => {
  expect(analyseReply("Yes. Looks good. No blog, please. No.", items)).toEqual(
    [],
  );
  expect(
    analyseReply("We need online payments. We need online payments.", items),
  ).toHaveLength(1);
});

it("updates the brief, checklist, questions, draft check and export in one pass", () => {
  const answer =
    "No online ordering.\n₹60,000\nI will arrange hosting and the domain.\n20 March 2027";
  const rows = analyseReply(answer, items);
  const before = tasks(items),
    keep = before.find((x) => x.area === "Pages")!,
    old = before.find((x) => x.area === "Deadline")!;
  const next = reconcileReply(rows, items, [keep.id, old.id], ["Hosting"]);
  expect(next.applied.map((x) => x.area)).toEqual([
    "Features",
    "Budget",
    "Hosting",
    "Deadline",
  ]);
  expect(next.pending).toHaveLength(0);
  expect(next.done).toEqual([keep.id]);
  expect(next.omit).toEqual([]);
  expect(questions(next.items).map((x) => x.area)).toEqual([
    "Handover",
    "Style",
  ]);
  const brief = exportBrief("New", next.items);
  expect(brief).not.toMatch(/40k|14 February|might need online ordering/);
  for (const row of rows) {
    expect(brief).toContain(row.quote);
    expect(tasks(next.items).some((t) => t.text === row.quote)).toBe(true);
  }
  expect(audit(next.items, "").missing).toContain("₹60,000");
  expect(exportBrief("Old", items)).toContain("40k");
});
it("keeps competing answers, unrelated features and uncertain wording for review", () => {
  const rows = analyseReply(
    "Budget is INR 40000. Budget is INR 50000. We might need ordering. We need bookings. I will handle hosting.",
    items,
  );
  const next = reconcileReply(rows, items, [], []);
  expect(next.applied.map((x) => x.area)).toEqual(["Hosting"]);
  expect(next.pending).toHaveLength(4);
  expect(next.items.filter((x) => x.area === "Budget")[0].quote).toContain(
    "40k",
  );
});
it("separates payment from ordering and keeps unrelated progress", () => {
  const old = read(
    "We might need online payments. We might need online ordering. No blog.",
  );
  const rows = analyseReply(
    "We need online payments. No online ordering.",
    old,
  );
  const next = reconcileReply(rows, old, [], []);
  expect(next.applied).toHaveLength(2);
  expect(
    next.items.filter((i) => i.area === "Features" && safe(i)),
  ).toHaveLength(3);
  expect(analyseReply("No online ordering.", next.items)).toHaveLength(0);
});
it("does not change launch from an asset delivery date", () => {
  const rows = analyseReply("I will send photos by 15 January 2027.", items);
  const result = reconcileReply(rows, items, [], []);
  expect(result.items.find((x) => x.area === "Deadline")?.text).toContain(
    "14 February",
  );
  expect(result.items.find((x) => x.area === "Content")?.text).toContain(
    "menu text",
  );
  expect(result.pending.length).toBeGreaterThan(0);
});
