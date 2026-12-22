// Waveform PNG of the final mix with scene bands (top strip, alternating), scene boundaries
// (vertical lines) and SFX cue ticks (bottom strip). ffmpeg only (no fonts needed).
import { execFileSync } from "node:child_process";

export function drawWaveform({ input, output, timeline, cues, width = 2400 }) {
  const H = 560;
  const W = width;
  const total = timeline.durationSec;
  const X = (t) => Math.round((t / total) * W);
  const boxes = [];
  timeline.scenes.forEach((s, i) => {
    const x0 = X(s.startSec);
    const x1 = X(s.endSec);
    boxes.push(`drawbox=x=${x0}:y=0:w=${Math.max(1, x1 - x0)}:h=36:color=${i % 2 ? "0x3b82f6" : "0x22c55e"}@0.85:t=fill`);
    if (i > 0) boxes.push(`drawbox=x=${x0 - 1}:y=36:w=3:h=${H - 36}:color=0xffffff@0.55:t=fill`);
  });
  cues.forEach((c) => boxes.push(`drawbox=x=${X(c.time) - 1}:y=${H - 52}:w=3:h=30:color=0xf59e0b@1:t=fill`));
  const graph = `[0:a]aformat=channel_layouts=mono,showwavespic=s=${W}x420:colors=0x9fb3c8:scale=sqrt[w];[1:v][w]overlay=0:56:format=auto,${boxes.join(",")}`;
  execFileSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-f", "lavfi", "-i", `color=c=0x0f1216:s=${W}x${H}`, "-filter_complex", graph, "-frames:v", "1", output],
    { stdio: ["ignore", "inherit", "inherit"] },
  );
}
