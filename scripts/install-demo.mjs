import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const root = process.cwd();
execFileSync("tmp/voicevox/.venv/bin/python", ["workers/audio/catalog.py"], {
  stdio: "inherit",
});
execFileSync(
  "convex",
  ["run", "singer:prepareVoices", JSON.stringify({ root })],
  { stdio: "inherit" },
);
function register(slug) {
  execFileSync(
    "convex",
    ["run", "singer:prepare", JSON.stringify({ root, slug })],
    { stdio: "inherit" },
  );
}
if (existsSync("tmp/studio/score.json")) register();
for (const folder of readdirSync("tmp/catalog", { withFileTypes: true })) {
  if (folder.isDirectory() && /^[a-z0-9-]+$/.test(folder.name))
    register(folder.name);
}
