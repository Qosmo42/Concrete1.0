import { test, expect, vi } from "vitest";
import { review } from "../api/review";
const input = {
  consent: true,
  message: "We need hosting. Call +91 99887 77665 or email a@b.co",
};
const mock = (points: unknown) =>
  vi.fn(async (..._: any[]) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ points }) } }],
    }),
  );
test("consent and configuration", async () => {
  const spy = mock([]);
  expect(
    (await review({ ...input, consent: false }, "a", "key", spy)).code,
  ).toBe(400);
  expect((await review(input, "a", "", spy)).code).toBe(503);
  expect(spy).not.toHaveBeenCalled();
});
test("redaction and quote validation", async () => {
  const spy = mock([
    { quote: "We need hosting.", area: "Hosting" },
    { quote: "Add checkout", area: "Features" },
  ]);
  expect((await review(input, "b", "key", spy)).points).toHaveLength(1);
  expect(spy.mock.calls[0][1].body).not.toMatch(/99887|a@b/);
});
test("malformed, failed, throttled", async () => {
  expect((await review(input, "bad", "key", mock(1))).code).toBe(502);
  expect(
    (
      await review(input, "bad", "key", async () => {
        throw Error();
      })
    ).code,
  ).toBe(502);
  const send = mock([]);
  for (let i = 0; i < 5; i++)
    expect((await review(input, "limit", "key", send)).code).toBe(200);
  expect((await review(input, "limit", "key", send)).code).toBe(429);
});
