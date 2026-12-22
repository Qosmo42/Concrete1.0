#!/usr/bin/env node
// promo-kit CLI. Run from a project root:  npx -y github:thopatevijay/promo-kit <command>
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KIT_DIR, KIT_NODE_MODULES, fail, loadConfig, log, parseArgs, projectPaths, rel, require, step } from "../cli/context.mjs";
import { init } from "../cli/init.mjs";
import { audio, bundleStep, contactSheet, renderVideo, stills, waveform } from "../cli/render.mjs";
import { check } from "../cli/check.mjs";
import { stagePublic, writeEntry } from "../cli/bundle.mjs";

const HELP = `promo-kit — motion promos for any project (Remotion + synthesised audio)

Usage (from the project root):  npx -y github:thopatevijay/promo-kit <command> [--dir demo-video/promo]

  init        create demo-video/promo/ (config, scenes/, FACTS.md, STORYBOARD.md, assets/, out/)
              only if missing; refuses unless demo-video/ is gitignored
  studio      Remotion Studio for the promo (live reload of scenes)   [--port 3000]
  audio       synthesise music + SFX from the config -> out/audio/{music,sfx,mix}.wav, cues.json
  render      audio -> bundle -> out/promo.mp4 (1080x1080) -> stills, contact.png, waveform.png -> check
              [--vertical] also out/promo-vertical.mp4 (1080x1920)   [--no-audio] reuse out/audio
  stills      out/stills/scene-N.png (one per scene) + out/contact.png   [--vertical] [--frames 2,5]
  check       ffprobe + loudness on the rendered MP4s (exit 1 on mismatch)

Everything is written under demo-video/promo/ (renders under out/). Nothing is installed in the project.`;

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0];
const flags = args.flags;
const P = projectPaths(flags);
// All project paths are absolute now. Work from the kit folder so Remotion keeps its caches and its
// headless-Chrome download in the kit's own node_modules (never in the project, even if the project
// has a package.json).
process.chdir(KIT_DIR);

async function main() {
  if (!cmd || cmd === "help" || flags.help) return log(HELP);
  if (cmd === "init") return init(P);
  if (cmd === "version" || flags.version) return log(JSON.parse(fs.readFileSync(path.join(KIT_DIR, "package.json"), "utf8")).version);

  const { config, timeline } = await loadConfig(P);
  log(`promo: ${rel(P, P.promoDir)} · ${timeline.scenes.length} scenes · ${timeline.durationSec.toFixed(2)} s · ${timeline.fps} fps · ${config.audio.style} + ${config.audio.sfxPalette}`);
  const vertical = Boolean(flags.vertical);
  const formats = vertical ? ["square", "vertical"] : ["square"];
  const t0 = Date.now();

  switch (cmd) {
    case "audio": {
      await audio(P, config, timeline);
      waveform(P, timeline);
      break;
    }
    case "render": {
      if (!flags["no-audio"] || !fs.existsSync(path.join(P.audioDir, "mix.wav"))) await audio(P, config, timeline);
      const serveUrl = await bundleStep(P, config);
      step("render");
      for (const f of formats) await renderVideo(P, config, serveUrl, f, flags);
      step("stills");
      await stills(P, config, timeline, serveUrl, { formats });
      for (const f of formats) contactSheet(P, timeline, f);
      waveform(P, timeline);
      step("check");
      const ok = check(P, config, timeline, { vertical });
      log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${rel(P, path.join(P.out, "promo.mp4"))}`);
      if (!ok) process.exit(1);
      break;
    }
    case "stills": {
      if (!fs.existsSync(path.join(P.audioDir, "mix.wav"))) await audio(P, config, timeline);
      const serveUrl = await bundleStep(P, config);
      step("stills");
      const only = typeof flags.frames === "string" ? flags.frames.split(",").map(Number) : undefined;
      await stills(P, config, timeline, serveUrl, { formats, only });
      if (!only) for (const f of formats) contactSheet(P, timeline, f);
      break;
    }
    case "check": {
      if (!check(P, config, timeline, { vertical })) process.exit(1);
      break;
    }
    case "studio": {
      if (!fs.existsSync(path.join(P.audioDir, "mix.wav"))) await audio(P, config, timeline);
      const { pub, hasAudio } = stagePublic(P);
      const entry = writeEntry(P, config, { hasAudio });
      const cli = path.join(path.dirname(require.resolve("@remotion/cli/package.json")), "remotion-cli.js");
      const a = [cli, "studio", entry, `--config=${path.join(KIT_DIR, "remotion.config.ts")}`, `--public-dir=${pub}`];
      if (flags.port) a.push(`--port=${flags.port}`);
      step("studio (Ctrl+C to stop). Re-run `promo-kit audio` after changing cues, then refresh.");
      const child = spawn(process.execPath, a, { cwd: KIT_DIR, stdio: "inherit", env: { ...process.env, PROMO_KIT_PROMO_DIR: P.promoDir, PROMO_KIT_KIT_DIR: KIT_DIR, PROMO_KIT_NODE_MODULES: KIT_NODE_MODULES } });
      child.on("exit", (code) => process.exit(code ?? 0));
      break;
    }
    default:
      fail(`unknown command "${cmd}"\n\n${HELP}`);
  }
}

main().catch((e) => {
  console.error(e?.stack ?? e);
  process.exit(1);
});
