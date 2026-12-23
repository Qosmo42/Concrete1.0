import { describe, expect, it } from "vitest";
import { DEMO_PROMPT, formatPromptText, lintPromptTags } from "../src/index.js";

describe("promptfmt", () => {
  it("normalizes CRLF, trailing spaces, and extra blank lines", () => {
    const res = formatPromptText(DEMO_PROMPT);
    expect(res.changed).toBe(true);
    expect(res.formatted).not.toContain("\r");
    expect(res.formatted).not.toContain("\n\n\n");
    expect(res.charsSaved).toBeGreaterThan(0);
    expect(res.tagIssues.map((i) => i.code)).toEqual(["UNCLOSED_TAG"]);
    expect(res.tagIssues[0].tag).toBe("rules");
  });

  it("ignores tags inside fenced code blocks and inline code", () => {
    const text = "Use `<context>` here.\n```xml\n<unclosed>\n```\n<rules>\nOk\n</rules>\n";
    expect(lintPromptTags(text)).toHaveLength(0);
  });

  it("detects mismatched closing tags", () => {
    const text = "<rules>\n<context>\nHi\n</rules>\n";
    const issues = lintPromptTags(text);
    expect(issues.some((i) => i.code === "MISMATCHED_TAG")).toBe(true);
  });
});
