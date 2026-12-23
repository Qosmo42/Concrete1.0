import { expect, test } from "vitest";
import { segments } from "../app/markup";

test("asterisks mark actions and never reach the reader", () => {
  expect(segments("*She nods.* Come in.")).toEqual([
    { text: "She nods.", action: true },
    { text: " Come in.", action: false },
  ]);
  expect(segments("Plain text")).toEqual([
    { text: "Plain text", action: false },
  ]);
  // A reply that is still streaming can end inside an action.
  expect(segments("Hi. *She wav")).toEqual([
    { text: "Hi. ", action: false },
    { text: "She wav", action: true },
  ]);
  const long = "word ".repeat(60).trim();
  expect(segments("*" + long + "*")).toEqual([{ text: long, action: false }]);
});
