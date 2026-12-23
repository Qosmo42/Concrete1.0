import { describe, expect, it } from "vitest";
import { createDemoManifest, formatMarkdown, formatSarif, lintToolSchemas } from "../src/index.js";

describe("toolschema", () => {
  it("catches invalid names, missing array items, untyped params, unknown required keys, and strict mode", () => {
    const r = lintToolSchemas(createDemoManifest(), { source: "demo.json", strict: true });
    const ids = r.findings.map((f) => f.ruleId);
    expect(r.valid).toBe(false);
    expect(ids).toContain("TSCH-NAME-001");
    expect(ids).toContain("TSCH-ARRAY-001");
    expect(ids).toContain("TSCH-REQ-001");
    expect(ids).toContain("TSCH-TYPE-001");
    expect(ids).toContain("TSCH-STRICT-001");
    expect(ids).toContain("TSCH-DESC-001");
    expect(ids).toContain("TSCH-DESC-002");
    expect(formatMarkdown(r)).toContain("| Severity | Rule | Tool / Path | Message |");
    const sarif = formatSarif(r) as { version: string; runs: Array<{ results: unknown[] }> };
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0].results.length).toBe(r.findings.length);
  });

  it("supports OpenAI function-calling wrapper format", () => {
    const r = lintToolSchemas(
      [
        {
          function: {
            name: "get_user",
            description: "Fetch a user profile by unique user ID.",
            parameters: {
              type: "object",
              properties: { id: { type: "string", description: "User ID" } },
              required: ["id"],
              additionalProperties: false,
            },
          },
        },
      ],
      { strict: true }
    );
    expect(r.valid).toBe(true);
    expect(r.summary.score).toBe(100);
    expect(r.summary.grade).toBe("A");
  });
});
