import { describe, expect, it } from "vitest";
import { countOutlineNodes, parseOutline } from "./outline.js";

describe("parseOutline", () => {
  it("builds a nested tree with status markers", () => {
    const tree = parseOutline(
      [
        "- [x] Research",
        "- Launch plan",
        "  - [~] Build the app",
        "  - [ ] Website",
        "    - Landing page",
        "    * Docs",
        "1. Numbered top level",
      ].join("\n"),
    );

    expect(tree.map((node) => node.title)).toEqual([
      "Research",
      "Launch plan",
      "Numbered top level",
    ]);
    expect(tree[0]?.status).toBe("done");
    expect(tree[1]?.status).toBe("none");
    expect(tree[1]?.children.map((node) => [node.title, node.status])).toEqual([
      ["Build the app", "in_progress"],
      ["Website", "todo"],
    ]);
    expect(tree[1]?.children[1]?.children.map((node) => node.title)).toEqual([
      "Landing page",
      "Docs",
    ]);
    expect(countOutlineNodes(tree)).toBe(7);
  });

  it("ignores blank and non-list lines and treats tabs as two spaces", () => {
    const tree = parseOutline("Heading\n\n- Parent\n\t- Child\n");
    expect(tree).toHaveLength(1);
    expect(tree[0]?.children[0]?.title).toBe("Child");
  });
});
