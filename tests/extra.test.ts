import { test, expect } from "vitest";
import { read, safe, tasks, sample, questions } from "../src/engine";
import { mask } from "../src/rules";
test("page list after colon", () =>
  expect(
    tasks(read("We need 3 pages: Home, About and Contact.")).map((t) => t.text),
  ).toEqual(["Home page", "About page", "Contact page"]));
test("May as a date", () =>
  expect(read("Launch by 14 May 2027.").some(safe)).toBe(true));
test("long strings do not break redaction", () =>
  expect(mask("1".repeat(5000) + "x")).toHaveLength(5001));
test("no inference from AI", () =>
  expect(
    read("Bespoke carousel.", [
      { quote: "Bespoke carousel.", area: "Features" },
    ]).some(safe),
  ).toBe(false));
test("question ranking", () =>
  expect(
    questions(read(sample))
      .slice(0, 3)
      .map((i) => i.area),
  ).toEqual(["Features", "Budget", "Handover"]));
test("pending deadlines", () =>
  expect(read("Launch date not confirmed by Friday.").some(safe)).toBe(false));
