// `promo-kit check`: ffprobe + EBU R128 on the rendered MP4(s). Exit 1 on any mismatch.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { log, rel } from "./context.mjs";

export function check(P, config, timeline, { vertical = false } = {}) {
  const targetLufs = config.audio.targetLufs ?? -14;
  const truePeak = config.audio.truePeak ?? -1;
  const files = [["promo.mp4", 1080, 1080]];
  if (vertical || fs.existsSync(path.join(P.out, "promo-vertical.mp4"))) files.push(["promo-vertical.mp4", 1080, 1920]);
  let failed = false;
  const results = [];
  const row = (ok, what, detail) => {
    if (!ok) failed = true;
    log(`  ${ok ? "ok  " : "FAIL"}  ${what.padEnd(11)} ${detail}`);
  };
  for (const [name, w, h] of files) {
    const file = path.join(P.out, name);
    log(`\n${rel(P, file)}`);
    if (!fs.existsSync(file)) {
      row(false, "file", "missing (run promo-kit render)");
      continue;
    }
    const probe = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_packets,sample_rate,channels:format=duration", "-of", "json", file], { encoding: "utf8" }),
    );
    const v = probe.streams.find((s) => s.codec_type === "video");
    const a = probe.streams.find((s) => s.codec_type === "audio");
    const dur = Number(probe.format.duration);
    const want = timeline.durationSec;
    row(v?.width === w && v?.height === h, "resolution", `${v?.width}x${v?.height} (want ${w}x${h})`);
    row(v?.r_frame_rate === `${timeline.fps}/1`, "fps", `${v?.r_frame_rate} (want ${timeline.fps}/1)`);
    row(Number(v?.nb_read_packets) === timeline.totalFrames, "frames", `${v?.nb_read_packets} (want ${timeline.totalFrames})`);
    row(Math.abs(dur - want) <= 0.05, "duration", `${dur.toFixed(3)} s (want ${want.toFixed(3)} s ± 0.05)`);
    row(Boolean(a), "audio", a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch` : "no audio stream");
    const r = { file: rel(P, file), width: v?.width, height: v?.height, fps: v?.r_frame_rate, frames: Number(v?.nb_read_packets), duration: dur, audio: a?.codec_name };
    if (a) {
      const e = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-filter_complex", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
      const summary = e.stderr.slice(e.stderr.lastIndexOf("Summary:"));
      const I = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
      const TP = Number(/True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(summary)?.[1]);
      row(Math.abs(I - targetLufs) <= 0.5, "loudness", `${I} LUFS (want ${targetLufs} ± 0.5)`);
      row(TP <= truePeak + 0.1, "true peak", `${TP} dBTP (want <= ${truePeak})`);
      Object.assign(r, { lufs: I, truePeak: TP });
    }
    results.push(r);
  }
  fs.writeFileSync(path.join(P.out, "check.json"), JSON.stringify({ ok: !failed, results }, null, 1) + "\n");
  log(failed ? "\nCHECK FAILED" : "\nall checks passed");
  return !failed;
}
