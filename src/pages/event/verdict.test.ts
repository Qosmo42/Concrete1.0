import { describe, expect, it } from "vitest";
import type { Answers } from "../../../shared/contract.ts";
import { rankWindows } from "../../../shared/rank.ts";
import { exceptions, nameList, verdict } from "./verdict.ts";

const sat = "2027-01-09";
const sun = "2027-01-10";
const rank = (people: Record<string, Answers>) =>
  rankWindows(
    { dates: [sat, sun], granularity: "day", duration: null },
    Object.entries(people).map(([id, answers]) => ({ id, answers })),
  );

describe("verdict", () => {
  it.each<[string, Record<string, Answers>, string]>([
    ["no answers", { Ana: {} }, "No answers yet"],
    ["one person", { Ana: { [sat]: "free" } }, "Only one person has answered"],
    ["all busy", { Ana: { [sat]: "busy" }, Bo: {} }, "Nobody can make"],
    [
      "one winner",
      { Ana: { [sat]: "free" }, Bo: { [sat]: "maybe" } },
      "1 date works for everyone.",
    ],
    [
      "several winners",
      { Ana: { [sat]: "free", [sun]: "free" }, Bo: { [sat]: "maybe", [sun]: "free" } },
      "2 dates work for everyone.",
    ],
    [
      "someone missing",
      { Ana: { [sat]: "free" }, Bo: { [sat]: "busy", [sun]: "busy" }, Cy: {} },
      "No date works for everyone yet.",
    ],
    [
      "everyone answered",
      { Ana: { [sat]: "free", [sun]: "busy" }, Bo: { [sat]: "busy", [sun]: "busy" } },
      "No date works for everyone.",
    ],
  ])("%s", (_, people, expected) => {
    expect(verdict(rank(people))).toContain(expected);
  });

  it("shortens long lists of names", () => {
    expect(nameList(["A", "B"])).toBe("A and B");
    expect(nameList(["A", "B", "C", "D", "E", "F"])).toBe("A, B, C and 3 others");
  });
});

describe("exceptions", () => {
  it.each<[string, Record<string, Answers>, string]>([
    ["nobody to name", { Ana: { [sat]: "free" }, Bo: { [sat]: "free" } }, "Everyone is free"],
    [
      "each kind, in order",
      { Ana: { [sat]: "free" }, Bo: { [sat]: "busy" }, Cy: {}, Di: { [sat]: "maybe" } },
      "Di maybe, Bo busy, Cy not answered",
    ],
  ])("%s", (_, people, expected) => {
    const [best] = rank(people);
    expect(best && exceptions(best, (id) => id).replace(/[\u2068\u2069]/g, "")).toBe(expected);
  });
});
