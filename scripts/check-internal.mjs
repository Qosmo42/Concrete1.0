/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */
// Fails when a tracked file looks internal or contains a secret-shaped value. Read-only; CI runs it.
//   node scripts/check-internal.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FORBIDDEN_PATHS = [
  /(^|\/)\.env(\.(?!example$).+)?$/,
  /(^|\/)\.local\//,
  /(^|\/)(CLAUDE|AGENTS|GEMINI|HANDOFF|DISCOVERY)\.md$/,
  /(^|\/)INTERNAL/i,
  /(^|\/)\.claude\//,
  /(^|\/)memory\//,
  /(^|\/)\.playwright-mcp\//,
  /(^|\/)graphify-out\//,
  /\.(pem|key|p12|tfstate)$/,
  /(^|\/)kubeconfig/,
];
// Built from parts so this file does not match its own patterns.
const SECRETS = [
  ["Discord bot token", /\b[MNO][A-Za-z\d_-]{23,25}\.[\w-]{6}\.[\w-]{27,}\b/],
  ["private key block", new RegExp("-----BEGIN [A-Z ]*PRIVATE " + "KEY-----")],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["OpenModmail API key", /\bomk_[a-f0-9]{24,}\b/],
  ["Windows user path", /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/],
  [
    "credentials in a URL",
    /\b(?:postgres(?:ql)?|redis|smtps?):\/\/[^/\s:@]+:(?!PASSWORD|CHANGE_ME|openmail|password|pass\b|\$|\{|<)[^@\s]{6,}@/i,
  ],
];
const SKIP = [
  /^pnpm-lock\.yaml$/,
  /\.(png|jpg|jpeg|gif|ico|woff2?|svg)$/,
  /^scripts\/check-internal\.mjs$/,
];

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);
const problems = [];
for (const f of files) {
  if (FORBIDDEN_PATHS.some((re) => re.test(f)))
    problems.push(`${f}: internal or private file is tracked`);
  if (SKIP.some((re) => re.test(f))) continue;
  let text;
  try {
    text = readFileSync(f, "utf8");
  } catch {
    continue;
  }
  for (const [name, re] of SECRETS) if (re.test(text)) problems.push(`${f}: looks like a ${name}`);
}
console.log(`Checked ${files.length} tracked files.`);
if (problems.length) {
  console.log(`Problems:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
