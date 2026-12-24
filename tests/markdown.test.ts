import { describe, expect, it } from "vitest";
import { createSession } from "../server/sessions.js";
import { describeComparison } from "../server/studioCoach.js";
import { executeTool } from "../server/tools.js";

describe("coach markdown source", () => {
  it("writes a comparison as a GFM table with an italic evidence quote", () => {
    const session = createSession("v2-fixed");
    const compared = executeTool(session, "compare_revisions", { rubricId: "argumentative-standard" });
    expect(compared.result.ok).toBe(true);
    const reply = describeComparison(JSON.stringify(compared.result), session);
    expect(reply).toContain("| Criterion | Draft v1 | Draft v2 |");
    expect(reply).toContain("| --- |");
    expect(reply).toMatch(/\*[^*]+\*/);
    expect(reply).not.toMatch(/revision [0-9a-f]{8,}/i);
  });
});
