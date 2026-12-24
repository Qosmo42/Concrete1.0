// npm run new-effect my-effect
// Copies effects/_template.js to effects/my-effect.js and fills in the name.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = process.argv[2] || "";
const id = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
if (!id) {
  console.log("Usage: npm run new-effect my-effect");
  process.exit(1);
}
const target = path.join(root, "effects", `${id}.js`);
if (fs.existsSync(target)) {
  console.log(`effects/${id}.js already exists. Pick another name.`);
  process.exit(1);
}
const name = id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const src = fs
  .readFileSync(path.join(root, "effects", "_template.js"), "utf8")
  .replace(/^\/\/ Effect template\..*\n\/\/ Files starting.*\n/m, "")
  .replace('name: "My effect"', `name: "${name}"`);
fs.writeFileSync(target, src);
console.log(`Created effects/${id}.js`);
console.log("Start the app (npm start or npm run web). Your effect is already in the list; save the file and it updates.");
