#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(["node_modules", ".git", "dist", "dist-electron", "coverage"]);
const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".html",
  ".css",
  ".svg",
  ".example",
]);

const errors = [];

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      errors.push(`Symlink not permitted in release tree: ${path.relative(ROOT, full)}`);
      continue;
    }
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

const files = walk(ROOT);

// 1. Reject unexpected/banned file types or names
const bannedFilenameFragments = [
  "skydive",
  "pc-direct",
  "streambroker",
  "highperfdesktop",
  ".env",
];
const bannedExtensions = new Set([".icns", ".wav", ".caf", ".pem", ".key"]);

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const lower = rel.toLowerCase();
  const base = path.basename(lower);
  const ext = path.extname(lower);

  if (base !== ".env.example" && (base === ".env" || base.startsWith(".env."))) {
    errors.push(`Forbidden env file present: ${rel}`);
  }
  if (bannedExtensions.has(ext)) {
    errors.push(`Forbidden binary/secret file extension (${ext}): ${rel}`);
  }
  for (const frag of bannedFilenameFragments) {
    if (frag === ".env") continue;
    if (lower.includes(frag)) {
      errors.push(`Forbidden legacy/third-party filename fragment (${frag}): ${rel}`);
    }
  }
}

// 2. Scan text files for personal paths, secret-shaped strings, and legacy brand leaks
const secretPatterns = [
  { name: "Orgo live key pattern", re: /\bsk_live_[A-Za-z0-9_-]{8,}\b/ },
  { name: "OpenAI project key pattern", re: /\bsk-proj-[A-Za-z0-9_-]{8,}\b/ },
  { name: "Anthropic key pattern", re: /\bsk-ant-[A-Za-z0-9_-]{8,}\b/ },
  { name: "GitHub OAuth/PAT pattern", re: /\b(?:gho|ghp|ghu|ghs)_[A-Za-z0-9]{16,}\b/ },
  { name: "Private key PEM header", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "Personal macOS home path", re: /\/Users\/[A-Za-z0-9._-]+/ },
];

for (const file of files) {
  const rel = path.relative(ROOT, file);
  if (rel === "scripts/check-release.mjs" || rel === "package-lock.json") continue;
  const ext = path.extname(rel).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext) && path.basename(rel) !== "LICENSE") continue;

  const content = fs.readFileSync(file, "utf8");
  for (const pattern of secretPatterns) {
    if (pattern.re.test(content)) {
      errors.push(`${pattern.name} found in ${rel}`);
    }
  }
  if (/\bskydive\b/i.test(content)) {
    errors.push(`Legacy brand reference found in ${rel}`);
  }
}

// 3. Verify affirmative asset provenance manifest (every asset in public/ and docs/ matches PROVENANCE.md)
const provenancePath = path.join(ROOT, "PROVENANCE.md");
if (!fs.existsSync(provenancePath)) {
  errors.push("Missing PROVENANCE.md");
} else {
  const provenanceText = fs.readFileSync(provenancePath, "utf8");
  const expectedHashes = new Map();
  for (const line of provenanceText.split(/\r?\n/)) {
    const match = line.match(/^\|\s*`([^`]+)`\s*\|[^|]+\|[^|]+\|\s*`([a-f0-9]{64})`\s*\|$/);
    if (match) {
      expectedHashes.set(match[1], match[2]);
    }
  }

  const assetFiles = files
    .map((f) => path.relative(ROOT, f))
    .filter((rel) => rel.startsWith("public/") || rel.startsWith("docs/"));

  for (const rel of assetFiles) {
    const sha = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
    const expected = expectedHashes.get(rel);
    if (!expected) {
      errors.push(`Asset missing from PROVENANCE.md: ${rel} (sha256=${sha})`);
    } else if (expected !== sha) {
      errors.push(`Asset hash mismatch in PROVENANCE.md for ${rel}: expected ${expected}, got ${sha}`);
    }
  }

  for (const listed of expectedHashes.keys()) {
    if (!fs.existsSync(path.join(ROOT, listed))) {
      errors.push(`PROVENANCE.md lists missing asset: ${listed}`);
    }
  }
}

if (errors.length > 0) {
  console.error("Release verification FAILED:\n");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Release verification PASSED (${files.length} files scanned, all asset hashes verified).`);
