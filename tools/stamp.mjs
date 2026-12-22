// Adds ?v=<stamp> to every script, style and module import, so browsers load the new files
// after an update instead of old copies from their cache. Run before each publish:
//   node tools/stamp.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const root = new URL("..", import.meta.url).pathname;
const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") && files.push(p); });
walk(join(root, "js"));
for (const p of files) {
  const s = readFileSync(p, "utf8").replace(/(from\s+"|import\(")(\.{1,2}\/[^"?]+\.js)(\?v=\d+)?"/g, `$1$2?v=${stamp}"`);
  writeFileSync(p, s);
}
const ip = join(root, "index.html");
writeFileSync(ip, readFileSync(ip, "utf8").replace(/(href="css\/app\.css|src="js\/app\.js)(\?v=\d+)?"/g, `$1?v=${stamp}"`));
console.log("stamped", stamp, files.length, "modules");
