// Runs before the production build: refuses to publish missing or placeholder text, or a missing CV.
import { existsSync } from 'node:fs';
import { SITE } from '../src/site.config.ts';
import { findMissing, findPlaceholders, REQUIRED_FIELDS } from '../src/lib/placeholders.ts';

const problems = [
  ...findMissing(SITE, REQUIRED_FIELDS).map((key) => `Add "${key}" to src/site.config.ts (it is missing or empty)`),
  ...findPlaceholders(SITE).map((key) => `Fill in "${key}" in src/site.config.ts`),
];
if (!existsSync(new URL(`../public${SITE.cvPath}`, import.meta.url))) problems.push(`Add your CV as public${SITE.cvPath}`);

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
