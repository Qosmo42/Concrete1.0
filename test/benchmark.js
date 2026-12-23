import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { getEncoding } from "js-tiktoken";
import { reactProject } from "./react.js";
import { CodeAtlas } from "../dist/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-react-"));
try {
  const sources = reactProject(root);
  const atlas = CodeAtlas.open({ root });
  const cold = atlas.updateStats;
  atlas.update();
  const context = atlas.getContext({ query: "CartSummary", maxTokens: 4000 });
  const encoding = getEncoding("cl100k_base");
  const count = (text) => encoding.encode(text, [], []).length;
  const full = count(Object.values(sources).join("\n\n"));
  const tokens = count(context);
  const definitions = [
    "function CartSummary",
    "type Props",
    "function Money",
    "function useBasket",
  ];
  console.log({
    cold,
    warm: atlas.updateStats,
    full,
    tokens,
    savedPercent: +(100 * (1 - tokens / full)).toFixed(1),
    definitions: definitions.filter((s) => context.includes(s)).length,
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
