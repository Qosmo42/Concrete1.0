// npm run build:web
// Builds the static web version (the online demo on GitHub Pages) into site/.
// It is the same app; only the effect list is written to a file, because there is no server to ask.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "site");
fs.rmSync(out, { recursive: true, force: true });
for (const dir of ["src", "effects", "config"]) fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
fs.copyFileSync(path.join(root, "src", "index.html"), path.join(out, "index.html"));

const effects = fs
  .readdirSync(path.join(root, "effects"))
  .filter((f) => f.endsWith(".js") && !f.startsWith("_"))
  .sort()
  .map((f) => ({ id: f.slice(0, -3), url: `effects/${f}`, version: 1 }));
fs.writeFileSync(path.join(out, "effects", "index.json"), JSON.stringify(effects, null, 2));
fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.log(`site/ ready: ${effects.length} effects`);
