import { build } from "esbuild";
await build({
  entryPoints: ["server.ts"],
  platform: "node",
  bundle: true,
  format: "esm",
  outfile: "release/server.mjs",
});
