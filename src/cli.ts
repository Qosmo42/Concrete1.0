import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDemoManifest, formatMarkdown, formatSarif, formatText, lintToolSchemas } from "./linter.js";

const VERSION = "0.2.0";

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    console.log(`toolschema v${VERSION} — MCP / OpenAI / Anthropic tool JSON Schema linter

Usage:
  toolschema <tools.json> [--strict] [--max-depth 4] [--format text|json|markdown|sarif] [--out file] [--ci]
  toolschema --demo [--strict] [--ci]`);
    return;
  }
  if (args.includes("-v") || args.includes("--version")) {
    console.log(VERSION);
    return;
  }

  const getFlag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const strict = args.includes("--strict");
  const maxDepth = Number(getFlag("--max-depth") ?? 4);
  const format = args.includes("--markdown") ? "markdown" : getFlag("--format") ?? "text";
  const outFile = getFlag("--out");
  const ci = args.includes("--ci");

  let payload: unknown;
  let source = "demo-tools.json";
  if (args.includes("--demo")) {
    payload = createDemoManifest();
  } else {
    const valued = new Set(["--max-depth", "--format", "--out"]);
    const file = args.find((a, i) => !a.startsWith("-") && !valued.has(args[i - 1] ?? ""));
    if (!file) {
      console.error("Error: provide <tools.json> or --demo");
      process.exit(2);
    }
    source = file;
    payload = JSON.parse(readFileSync(resolve(file), "utf8"));
  }

  const report = lintToolSchemas(payload, { source, strict, maxDepth });
  const output =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatMarkdown(report)
        : format === "sarif"
          ? JSON.stringify(formatSarif(report, VERSION), null, 2)
          : formatText(report);

  if (outFile) writeFileSync(resolve(outFile), output + "\n", "utf8");
  else console.log(output);

  if (ci && !report.valid) process.exit(1);
}

main();
