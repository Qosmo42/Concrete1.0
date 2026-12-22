// Loudness mix with ffmpeg:
//  1. bed: trimmed/padded to the duration, fades, two-pass loudnorm to bedLufs
//  2. SFX stem levelled so its gated loudness sits 1 LU above the bed (+ sfxGainDb), whatever the
//     palette's raw level
//  3. bed + SFX -> soft limiter -> two-pass loudnorm to targetLufs / truePeak
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });

function measure(input, I, TP) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", input, "-af", `loudnorm=I=${I}:TP=${TP}:LRA=11:print_format=json`, "-f", "null", "-"], { encoding: "utf8" });
  const s = r.stderr;
  return JSON.parse(s.slice(s.lastIndexOf("{"), s.lastIndexOf("}") + 1));
}

function normalise(input, output, I, TP) {
  const m = measure(input, I, TP);
  const ln = `loudnorm=I=${I}:TP=${TP}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  ff(["-i", input, "-af", `${ln},aresample=48000`, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", output]);
  return m;
}

export function mixAudio({ music, sfx, out, duration, bedLufs = -20, sfxGainDb = 0, targetLufs = -14, truePeak = -1, tmp }) {
  const base = tmp ?? process.env.TMPDIR ?? "/tmp";
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, "mix-"));
  try {
    const D = duration.toFixed(3);
    const bedIn = path.join(dir, "bed-shaped.wav");
    ff(["-i", music, "-af", `apad,atrim=0:${D},afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, duration - 2.5).toFixed(3)}:d=2.5`, "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", bedIn]);
    const bed = path.join(dir, "bed.wav");
    const mb = normalise(bedIn, bed, bedLufs, -6);
    const sfxI = Number(measure(sfx, -23, -2).input_i);
    const sfxVol = Number.isFinite(sfxI) && sfxI > -70 ? bedLufs + 1 + sfxGainDb - sfxI : sfxGainDb;
    const pre = path.join(dir, "premix.wav");
    ff([
      "-i", bed, "-i", sfx,
      "-filter_complex", `[1:a]volume=${sfxVol.toFixed(2)}dB,apad[s];[0:a][s]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.7:attack=2:release=60:level=false,atrim=0:${D}`,
      "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", pre,
    ]);
    // loudnorm's true-peak limiter can undershoot at the very end; aim 0.2 dB under the ceiling
    const mm = normalise(pre, out, targetLufs, truePeak - 0.2);
    return { bed: mb.input_i, bedTarget: bedLufs, sfx: sfxI, sfxTarget: bedLufs + 1 + sfxGainDb, premixI: mm.input_i, target: targetLufs, tp: truePeak };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
