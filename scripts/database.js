import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
const file = new URL("../wrangler.jsonc", import.meta.url);
const original = await readFile(file, "utf8");
const ask = createInterface({ input: process.stdin, output: process.stdout });
const id = (
  await ask.question("Paste your Cloudflare D1 Database ID (UUID): ")
).trim();
ask.close();
if (
  !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ||
  id === "00000000-0000-4000-8000-000000000000"
)
  throw Error("Invalid D1 ID");
const updated = original.replace(
  /"database_id"\s*:\s*"[^"]*"/,
  '"database_id": "' + id + '"',
);
if (!updated.includes(id)) throw Error("Missing D1 configuration");
await writeFile(file, updated);
console.log("Updated wrangler.jsonc. Commit this change before deploying.");
