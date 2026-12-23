import { describe, expect, it } from "vitest";
import {
  TOKEN_CLASS,
  formatDiffValue,
  formatMaybeJson,
  prettyJson,
  safeJsonParse,
  tokenizeJson,
} from "./json";

describe("prettyJson", () => {
  it("pretty-prints with two spaces", () => {
    expect(prettyJson({ a: 1, b: [true, null] })).toBe('{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}');
  });

  it("returns an empty string when there is nothing to serialise", () => {
    expect(prettyJson(undefined)).toBe("");
  });

  it("falls back to String() for circular values", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(prettyJson(circular)).toBe("[object Object]");
  });
});

describe("formatMaybeJson", () => {
  it("pretty-prints JSON-looking text", () => {
    expect(formatMaybeJson('{"ok":true}')).toBe('{\n  "ok": true\n}');
    expect(formatMaybeJson("  [1, 2]  ")).toBe("[\n  1,\n  2\n]");
  });

  it("leaves plain or broken text untouched", () => {
    expect(formatMaybeJson("plain text")).toBe("plain text");
    expect(formatMaybeJson("{broken")).toBe("{broken");
    expect(formatMaybeJson("")).toBe("");
    expect(formatMaybeJson(null as unknown as string)).toBe("");
  });
});

describe("safeJsonParse", () => {
  it("reports success with the parsed value", () => {
    const result = safeJsonParse('{"items":[1,2]}');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual({ items: [1, 2] });
  });

  it("reports failure with a message instead of throwing", () => {
    const result = safeJsonParse("{oops");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });
});

describe("tokenizeJson", () => {
  it("round-trips the original text exactly", () => {
    const source = '{\n  "name": "Ada",\n  "age": 36,\n  "active": true,\n  "note": null,\n  "tags": ["a", "b"]\n}';
    const tokens = tokenizeJson(source);
    expect(tokens.map((token) => token.text).join("")).toBe(source);
  });

  it("classifies keys, strings, numbers, booleans, null and punctuation", () => {
    const tokens = tokenizeJson('{"a": 1, "b": true, "c": null, "d": "x"}');
    const typed = tokens.map((token) => [token.text, token.type]);
    expect(typed).toContainEqual(['"a"', "key"]);
    expect(typed).toContainEqual([":", "punct"]);
    expect(typed).toContainEqual(["1", "number"]);
    expect(typed).toContainEqual(["true", "boolean"]);
    expect(typed).toContainEqual(["null", "null"]);
    expect(typed).toContainEqual(['"x"', "string"]);
  });

  it("keeps escaped quotes and unicode escapes inside a single string token", () => {
    const source = '{"k": "a\\"b \\u00e9"}';
    const tokens = tokenizeJson(source);
    expect(tokens.map((token) => token.text).join("")).toBe(source);
    expect(tokens.some((token) => token.type === "string" && token.text === '"a\\"b \\u00e9"')).toBe(true);
  });

  it("treats keys without spaces before the colon as keys", () => {
    const tokens = tokenizeJson('{"compact":1}');
    expect(tokens.map((token) => token.text).join("")).toBe('{"compact":1}');
    expect(tokens).toContainEqual({ text: '"compact"', type: "key" });
    expect(tokens).toContainEqual({ text: "1", type: "number" });
  });

  it("maps every token type to a CSS class", () => {
    expect(TOKEN_CLASS.key).toBe("tok-key");
    expect(TOKEN_CLASS.plain).toBe("");
  });
});

describe("formatDiffValue", () => {
  it("formats values for the diff table", () => {
    expect(formatDiffValue(undefined)).toBe("—");
    expect(formatDiffValue(null)).toBe("null");
    expect(formatDiffValue("plain")).toBe("plain");
    expect(formatDiffValue({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(formatDiffValue(42)).toBe("42");
  });
});
