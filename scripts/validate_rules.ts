import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import { loadRules, validate } from "../server/rules-engine";

const root = resolve(process.argv[2] ?? ".");
const taxonomy = parse(readFileSync(join(root, "rules", "taxonomy.yaml"), "utf8")) as { items: { id: string }[] };
const items = taxonomy.items.map(item => item.id);
const problems: string[] = [];
if (new Set(items).size !== 12) problems.push(`Taxonomy must contain exactly 12 unique items (found ${new Set(items).size}).`);
const files = readdirSync(join(root, "rules", "municipalities")).filter(file => file.endsWith(".yaml"));
if (!files.length) problems.push("At least one municipality file is required.");
for (const rules of Object.values(loadRules(join(root, "rules", "municipalities")))) {
  problems.push(...validate(rules, new Set(items)));
  if (!rules.data.verified) {
    const warning = `${rules.slug}: illustrative / unverified — replace with source-checked rules before launch`;
    console.warn(`WARNING: ${warning}`);
    if (process.env.BIN_TRUTH_REQUIRE_VERIFIED === "1") problems.push(warning);
  }
}
if (problems.length) { console.error(problems.map(problem => `ERROR: ${problem}`).join("\n")); process.exit(1); }
console.log(`Validated ${files.length} municipality files against 12 classes.` + (process.env.BIN_TRUTH_REQUIRE_VERIFIED === "1" ? " All sources verified." : " Illustrative files are allowed only by explicit launch opt-out."));
