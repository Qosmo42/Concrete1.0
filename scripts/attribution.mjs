/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */
// Maintenance tool: checks that original source files carry the OpenModmail attribution header.
//   node scripts/attribution.mjs           report only (exit 1 when headers are missing or duplicated)
//   node scripts/attribution.mjs --fix     add missing headers (never rewrites anything else)
// It never touches generated files, dependencies, migrations or files with a third-party notice.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const MARKER = "Original project by " + "Rathio12"; // split so this file does not match itself twice
const HEADER_LINES = [
  "OpenModmail",
  MARKER,
  "Repository: https://github.com/Rathio12/OpenModmail",
  "",
  "Copyright (c) 2026 Rathio12",
  "SPDX-License-Identifier: SEE LICENSE IN LICENSE",
];
const HEADER = `/**\n${HEADER_LINES.map((l) => (l ? ` * ${l}` : " *")).join("\n")}\n */\n`;

const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".css"]);
// SQL migrations are excluded on purpose: Prisma stores a checksum of every applied migration.
const EXCLUDE = [
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)generated\//,
  /\.d\.ts$/,
  /^docs\/assets\//,
];

const fix = process.argv.includes("--fix");
const files = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && EXTENSIONS.has(extname(f)) && !EXCLUDE.some((re) => re.test(f)));

const missing = [];
const duplicated = [];
const thirdParty = [];
let covered = 0;

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const count = text.split(MARKER).length - 1;
  if (count > 1) duplicated.push(file);
  else if (count === 1) covered++;
  else if (/Copyright \(c\)/i.test(text.slice(0, 600))) thirdParty.push(file);
  else {
    missing.push(file);
    if (fix) {
      const shebang = text.startsWith("#!") ? text.slice(0, text.indexOf("\n") + 1) : "";
      writeFileSync(file, shebang + HEADER + "\n" + text.slice(shebang.length));
    }
  }
}

const total = files.length;
const ok = covered + (fix ? missing.length : 0);
console.log(`Original source files: ${total}`);
console.log(`With attribution header: ${ok} (${((ok / Math.max(total, 1)) * 100).toFixed(1)}%)`);
if (thirdParty.length) console.log(`Skipped (existing copyright notice): ${thirdParty.join(", ")}`);
if (duplicated.length) console.log(`Duplicate headers:\n  ${duplicated.join("\n  ")}`);
if (fix) console.log(`Added headers to ${missing.length} file(s).`);
else if (missing.length)
  console.log(
    `Missing header (${missing.length}):\n  ${missing.join("\n  ")}\nRun: node scripts/attribution.mjs --fix`,
  );
process.exit(!fix && (missing.length || duplicated.length) ? 1 : duplicated.length ? 1 : 0);
