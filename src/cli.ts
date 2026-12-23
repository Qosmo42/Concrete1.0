import { readFileSync, writeFileSync } from "node:fs";
import { DEMO_PROMPT, formatPromptText } from "./format.js";

function usage(): string {
  return [
    "promptfmt — Zero-dependency LLM prompt formatter & XML-tag linter",
    "",
    "Usage:",
    "  promptfmt <file...> [options]",
    "  promptfmt --demo [options]",
    "",
    "Options:",
    "  --check      Exit 1 if any file needs formatting or has XML tag issues",
    "  --write      Rewrite files in place",
    "  --json       Output JSON result (single file or --demo)",
    "  --demo       Run built-in demo prompt",
    "  -h, --help   Show this help",
  ].join("\n");
}

function main(): void {
  const args = process.argv.slice(2);
  const files: string[] = [];
  let check = false;
  let write = false;
  let asJson = false;
  let demo = false;

  for (const a of args) {
    if (a === "-h" || a === "--help") {
      console.log(usage());
      return;
    } else if (a === "--check") {
      check = true;
    } else if (a === "--write") {
      write = true;
    } else if (a === "--json") {
      asJson = true;
    } else if (a === "--demo") {
      demo = true;
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      files.push(a);
    }
  }

  if (demo) {
    const res = formatPromptText(DEMO_PROMPT);
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      process.stdout.write(res.formatted);
      if (res.tagIssues.length > 0) {
        console.error("\nTag Issues:");
        for (const issue of res.tagIssues) {
          console.error(`  ✗ [${issue.code}] ${issue.message}`);
        }
      }
      if (res.changed) {
        console.error(`\n(formatted: saved ${res.charsSaved} chars)`);
      }
    }
    if (check && (res.changed || res.tagIssues.length > 0)) {
      process.exit(1);
    }
    return;
  }

  if (files.length === 0) {
    console.error(usage());
    process.exit(1);
  }

  let hasFailure = false;
  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    const res = formatPromptText(raw);
    if (write && res.changed) {
      writeFileSync(file, res.formatted, "utf8");
      console.log(`FORMATTED: ${file} (saved ${res.charsSaved} chars)`);
    } else if (check) {
      if (res.changed) {
        console.error(`NEEDS FORMAT: ${file}`);
        hasFailure = true;
      }
      for (const issue of res.tagIssues) {
        console.error(`TAG ISSUE: ${file}:${issue.line} [${issue.code}] ${issue.message}`);
        hasFailure = true;
      }
      if (!res.changed && res.tagIssues.length === 0) {
        console.log(`OK: ${file}`);
      }
    } else {
      process.stdout.write(res.formatted);
      for (const issue of res.tagIssues) {
        console.error(`TAG ISSUE: ${file}:${issue.line} [${issue.code}] ${issue.message}`);
        hasFailure = true;
      }
    }
  }

  if (hasFailure) {
    process.exit(1);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
