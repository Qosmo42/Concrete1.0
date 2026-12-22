// Paths, argument parsing and config loading shared by every command.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTimeline } from "../src/timeline.mjs";
import { validateConfig } from "./schema.mjs";

export const KIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const require = createRequire(import.meta.url);

/** The node_modules folder React/Remotion resolve from (kit-local in dev, the npx cache when run via npx). */
export const KIT_NODE_MODULES = path.dirname(path.dirname(require.resolve("react/package.json")));

export const log = (...a) => console.log(...a);
export const step = (s) => console.log(`\n\x1b[1m▸ ${s}\x1b[0m`);
export const fail = (msg) => {
  console.error(`\x1b[31merror:\x1b[0m ${msg}`);
  process.exit(1);
};

export function parseArgs(argv) {
  const args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) args.flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--") && ["dir", "frames", "port", "concurrency"].includes(k)) args.flags[k] = argv[++i];
      else args.flags[k] = true;
    } else args._.push(a);
  }
  return args;
}

export function projectPaths(flags) {
  const root = process.cwd();
  const promoDir = path.resolve(root, flags.dir ?? "demo-video/promo");
  const out = path.join(promoDir, "out");
  return {
    root,
    promoDir,
    configFile: path.join(promoDir, "promo.config.ts"),
    scenesDir: path.join(promoDir, "scenes"),
    assetsDir: path.join(promoDir, "assets"),
    out,
    cache: path.join(out, ".cache"),
    audioDir: path.join(out, "audio"),
    stillsDir: path.join(out, "stills"),
  };
}

/** Load promo.config.ts with esbuild (bundled for Node; `promo-kit` resolves to the pure defineConfig). */
export async function loadConfig(P) {
  if (!fs.existsSync(P.configFile)) fail(`no ${path.relative(P.root, P.configFile)} — run \`promo-kit init\` first (or pass --dir)`);
  const esbuild = require("esbuild");
  const res = await esbuild.build({
    entryPoints: [P.configFile],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    logLevel: "silent",
    plugins: [
      {
        name: "promo-kit-define",
        setup(b) {
          b.onResolve({ filter: /^promo-kit$/ }, () => ({ path: path.join(KIT_DIR, "src/lib/define.ts") }));
        },
      },
    ],
  }).catch((e) => fail(`could not load promo.config.ts:\n${e.message}`));
  const code = res.outputFiles[0].text;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const raw = mod.default ?? mod.config;
  if (!raw) fail("promo.config.ts must `export default defineConfig({...})`");
  let config;
  try {
    config = validateConfig(raw);
  } catch (e) {
    fail(e.message);
  }
  for (const s of config.scenes) {
    const f = path.resolve(P.promoDir, s.file);
    if (!fs.existsSync(f)) fail(`scene "${s.id}": file ${path.relative(P.root, f)} not found`);
    if (!f.startsWith(P.promoDir + path.sep)) fail(`scene "${s.id}": file must live inside ${path.relative(P.root, P.promoDir)}`);
  }
  const resolveAsset = (p) => (p ? path.resolve(P.promoDir, p) : undefined);
  if (config.audio.musicFile && !fs.existsSync(resolveAsset(config.audio.musicFile))) fail(`audio.musicFile ${config.audio.musicFile} not found`);
  const timeline = buildTimeline(config);
  return { config, timeline };
}

export const rel = (P, p) => path.relative(P.root, p) || ".";
