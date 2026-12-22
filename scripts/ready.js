import { readFileSync } from "node:fs";
const config = readFileSync(
  new URL("../wrangler.jsonc", import.meta.url),
  "utf8",
);
if (config.includes("00000000-0000-4000-8000-000000000000")) {
  console.error(
    "Connect your Cloudflare D1 database first. Run npm run connect:db or update database_id in wrangler.jsonc.",
  );
  process.exit(1);
}
