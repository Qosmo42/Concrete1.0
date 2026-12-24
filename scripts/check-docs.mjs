/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */
// Checks that relative links in the Markdown files point to files that exist. Offline, no network.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !f.startsWith(".github/modernize/"));
const broken = [];
for (const file of files) {
  const text = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split("#")[0];
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    if (!existsSync(join(dirname(file), decodeURI(target)))) broken.push(`${file}: ${m[1]}`);
  }
}
console.log(`Checked ${files.length} Markdown files.`);
if (broken.length) {
  console.log(`Broken relative links:\n  ${broken.join("\n  ")}`);
  process.exit(1);
}
