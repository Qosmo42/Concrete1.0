// render / stills / contact sheet / waveform / audio commands.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateAudio } from "../audio/index.mjs";
import { drawWaveform } from "../audio/waveform.mjs";
import { stillFrame } from "../src/timeline.mjs";
import { makeBundle } from "./bundle.mjs";
import { log, rel, require, step } from "./context.mjs";

const FORMATS = { square: { id: "Square", file: "promo.mp4" }, vertical: { id: "Vertical", file: "promo-vertical.mp4" } };

export async function audio(P, config, timeline) {
  step("audio");
  return generateAudio(P, config, timeline);
}

export async function renderVideo(P, config, serveUrl, format, flags) {
  const { renderMedia, selectComposition } = require("@remotion/renderer");
  const f = FORMATS[format];
  const composition = await selectComposition({ serveUrl, id: f.id });
  const outputLocation = path.join(P.out, f.file);
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    audioCodec: "aac",
    audioBitrate: "192k",
    crf: 16,
    pixelFormat: "yuv420p",
    imageFormat: "jpeg",
    jpegQuality: 95,
    outputLocation,
    overwrite: true,
    concurrency: flags.concurrency ? Number(flags.concurrency) : Math.max(1, Math.min(8, os.cpus().length - 2)),
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== last) {
        last = p;
        process.stdout.write(`  ${format} ${p * 10}%\n`);
      }
    },
  });
  log(`  -> ${rel(P, outputLocation)}`);
  return outputLocation;
}

export async function stills(P, config, timeline, serveUrl, { formats = ["square"], only } = {}) {
  const { renderStill, selectComposition } = require("@remotion/renderer");
  fs.mkdirSync(P.stillsDir, { recursive: true });
  const outs = [];
  for (const format of formats) {
    const composition = await selectComposition({ serveUrl, id: FORMATS[format].id });
    for (const s of timeline.scenes) {
      if (only && !only.includes(s.index + 1)) continue;
      const output = path.join(P.stillsDir, `scene-${s.index + 1}${format === "square" ? "" : "-vertical"}.png`);
      await renderStill({ composition, serveUrl, output, frame: stillFrame(s, timeline.fps), imageFormat: "png", overwrite: true });
      outs.push(output);
    }
    log(`  stills (${format}): ${rel(P, P.stillsDir)}/scene-1..${timeline.scenes.length}${format === "square" ? "" : "-vertical"}.png`);
  }
  return outs;
}

/** Grid of the scene stills (3 columns, reading order left->right, top->bottom). */
export function contactSheet(P, timeline, format = "square") {
  const n = timeline.scenes.length;
  const cols = Math.min(3, n);
  const rows = Math.ceil(n / cols);
  const suffix = format === "square" ? "" : "-vertical";
  const cw = 480;
  const ch = format === "square" ? 480 : 854;
  const output = path.join(P.out, `contact${suffix}.png`);
  const inputs = [];
  timeline.scenes.forEach((s) => inputs.push("-i", path.join(P.stillsDir, `scene-${s.index + 1}${suffix}.png`)));
  const scaled = timeline.scenes.map((_, i) => `[${i}:v]scale=${cw}:${ch}[s${i}]`).join(";");
  const layout = timeline.scenes.map((_, i) => `${(i % cols) * (cw + 16) + 16}_${Math.floor(i / cols) * (ch + 16) + 16}`).join("|");
  const W = cols * (cw + 16) + 16;
  const H = rows * (ch + 16) + 16;
  const graph =
    n === 1
      ? `${scaled};color=c=0x1b1e24:s=${W}x${H}[bg];[bg][s0]overlay=16:16`
      : `${scaled};${timeline.scenes.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${n}:layout=${layout}:fill=0x1b1e24[x];color=c=0x1b1e24:s=${W}x${H}[bg];[bg][x]overlay=0:0`;
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", graph, "-frames:v", "1", output], { stdio: ["ignore", "inherit", "inherit"] });
  log(`  contact sheet: ${rel(P, output)}`);
  return output;
}

export function waveform(P, timeline) {
  const cuesFile = path.join(P.audioDir, "cues.json");
  const cues = fs.existsSync(cuesFile) ? JSON.parse(fs.readFileSync(cuesFile, "utf8")).cues : [];
  const output = path.join(P.out, "waveform.png");
  drawWaveform({ input: path.join(P.audioDir, "mix.wav"), output, timeline, cues });
  log(`  waveform: ${rel(P, output)}  (top bands = scenes, white = boundaries, orange = SFX cues)`);
  return output;
}

export async function bundleStep(P, config) {
  step("bundle");
  return makeBundle(P, config);
}
