import { describe, expect, it } from "vitest";
import type { Answer, Answers } from "../shared/contract.ts";
import { rankWindows, slotsFor, windowsFor } from "../shared/rank.ts";
import type { Offer } from "../shared/rank.ts";

function days(value: number | null, ...dates: string[]): Offer {
  return { dates, granularity: "day", duration: value === null ? null : { unit: "days", value } };
}

function parts(...dates: string[]): Offer {
  return { dates, granularity: "parts", duration: { unit: "hours", value: 3 } };
}

/** One participant per entry, with ids a, b, c and so on. */
function people(...answers: Answers[]) {
  return answers.map((given, index) => ({ id: String.fromCharCode(97 + index), answers: given }));
}

/** The rank and first slot of each window, best first. */
function order(event: Offer, ...answers: Answers[]) {
  return rankWindows(event, people(...answers)).map(({ rank, slots }) => `${rank} ${slots[0]}`);
}

it("lists the slots on offer in order", () => {
  expect(slotsFor(days(null, "2027-01-01", "2027-01-03"))).toEqual(["2027-01-01", "2027-01-03"]);
  expect(slotsFor(parts("2027-01-01", "2027-01-02"))).toEqual([
    "2027-01-01/morning",
    "2027-01-01/afternoon",
    "2027-01-01/evening",
    "2027-01-02/morning",
    "2027-01-02/afternoon",
    "2027-01-02/evening",
  ]);
});

describe("windowsFor", () => {
  it.each<[string, Offer, string[][]]>([
    ["no length", days(null, "2027-01-01", "2027-01-02"), [["2027-01-01"], ["2027-01-02"]]],
    ["one day", days(1, "2027-01-01", "2027-01-02"), [["2027-01-01"], ["2027-01-02"]]],
    [
      "overlapping runs, skipping the gap",
      days(2, "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-05"),
      [
        ["2027-01-01", "2027-01-02"],
        ["2027-01-02", "2027-01-03"],
      ],
    ],
    ["a year end", days(2, "2026-12-31", "2027-01-01"), [["2026-12-31", "2027-01-01"]]],
    ["a leap day", days(2, "2028-02-28", "2028-02-29"), [["2028-02-28", "2028-02-29"]]],
    ["no leap day", days(2, "2027-02-28", "2027-03-01"), [["2027-02-28", "2027-03-01"]]],
    [
      "a clock change",
      days(3, "2027-03-27", "2027-03-28", "2027-03-29"),
      [["2027-03-27", "2027-03-28", "2027-03-29"]],
    ],
    ["a run that is too short", days(3, "2027-01-01", "2027-01-02", "2027-01-04"), []],
    [
      "several days in parts",
      { ...parts("2027-01-01", "2027-01-02"), duration: { unit: "days", value: 2 } },
      [],
    ],
  ])("%s", (_, event, expected) => {
    expect(windowsFor(event)).toEqual(expected);
  });
});

describe("rankWindows", () => {
  const one = "2027-01-01";
  const two = "2027-01-02";
  const event = days(null, one, two);

  it.each<[string, Answers[], string[]]>([
    [
      "most who can come beats most free",
      [
        { [one]: "free", [two]: "maybe" },
        { [one]: "busy", [two]: "maybe" },
      ],
      [`1 ${two}`, `2 ${one}`],
    ],
    [
      "then most free",
      [
        { [one]: "maybe", [two]: "free" },
        { [one]: "free", [two]: "free" },
      ],
      [`1 ${two}`, `2 ${one}`],
    ],
    [
      "then fewest busy, so unanswered beats busy",
      [{ [one]: "free", [two]: "free" }, { [one]: "busy" }],
      [`1 ${two}`, `2 ${one}`],
    ],
    [
      "a tie shares a rank, earliest first",
      [{ [one]: "free", [two]: "free" }],
      [`1 ${one}`, `1 ${two}`],
    ],
    ["nobody has answered", [{}, {}], [`1 ${one}`, `1 ${two}`]],
  ])("%s", (_, answers, expected) => {
    expect(order(event, ...answers)).toEqual(expected);
  });

  it("skips a rank after a tie", () => {
    const three = days(null, one, two, "2027-01-03");
    expect(order(three, { [one]: "busy", [two]: "free", "2027-01-03": "free" })).toEqual([
      `1 ${two}`,
      "1 2027-01-03",
      `3 ${one}`,
    ]);
  });

  it("puts morning before afternoon before evening", () => {
    expect(order(parts(one), {})).toEqual([
      `1 ${one}/morning`,
      `1 ${one}/afternoon`,
      `1 ${one}/evening`,
    ]);
  });

  it.each<[Answer | undefined, Answer | undefined, "free" | "maybe" | "busy" | "unanswered"]>([
    ["free", "free", "free"],
    ["free", "maybe", "maybe"],
    ["maybe", undefined, "unanswered"],
    [undefined, "free", "unanswered"],
    [undefined, "busy", "busy"],
    ["busy", "free", "busy"],
  ])("a window of %s and %s counts as %s", (first, second, state) => {
    const answers = { ...(first && { [one]: first }), ...(second && { [two]: second }) };
    const [window] = rankWindows(days(2, one, two), people(answers));
    const empty = { free: [], maybe: [], busy: [], unanswered: [] };
    expect(window).toEqual({
      ...empty,
      [state]: ["a"],
      rank: 1,
      slots: [one, two],
      everyone: state === "free" || state === "maybe",
    });
  });

  it("is for everyone only when nobody is busy or unanswered", () => {
    const everyone = (...answers: Answers[]) =>
      rankWindows(days(null, one), people(...answers))[0]?.everyone;
    expect(everyone({ [one]: "free" }, { [one]: "maybe" })).toBe(true);
    expect(everyone({ [one]: "free" }, { [one]: "busy" })).toBe(false);
    expect(everyone({ [one]: "free" }, {})).toBe(false);
  });
});
