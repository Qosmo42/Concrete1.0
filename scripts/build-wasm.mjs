import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const cargoTarget = resolve(
  root,
  "target",
  "wasm32-unknown-unknown",
  "release",
  "eunioa_wasm.wasm"
);
const outDir = resolve(root, "public", "wasm");
const outFile = resolve(outDir, "eunioa_wasm.wasm");

execFileSync(
  "cargo",
  ["build", "-p", "eunioa-wasm", "--target", "wasm32-unknown-unknown", "--release"],
  { stdio: "inherit" }
);

mkdirSync(outDir, { recursive: true });
copyFileSync(cargoTarget, outFile);
console.log(`Copied WASM artifact to ${outFile}`);
