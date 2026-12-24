// Records docs/demo.gif: a short tour through some effects with the demo signal.
// Run with: npx electron scripts/record-gif.js   (needs ffmpeg on the PATH)
import { app, BrowserWindow } from "electron";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startServer, ROOT } from "../app/server.js";

const TOUR = ["horizon", "lava", "neon-tubes", "tunnel", "fire", "star-swirl", "light-storm"];
const SECONDS_EACH = 2, FPS = 15, WIDTH = 960, HEIGHT = 540;

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.whenReady().then(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "loopscope-gif-"));
  const server = await startServer({ settingsFile: path.join(tmp, "settings.json") });
  const win = new BrowserWindow({ width: WIDTH, height: HEIGHT, useContentSize: true, show: true, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  await win.loadURL(`http://127.0.0.1:${server.port}/?source=demo&panel=0&effect=${TOUR[0]}`);
  await win.webContents.executeJavaScript('document.getElementById("show").hidden = true');
  await new Promise((r) => setTimeout(r, 2500)); // let the beat detector find the tempo

  let n = 0;
  for (const id of TOUR) {
    await win.webContents.executeJavaScript(`document.querySelector('#effects li[data-id="${id}"] button').click(); document.getElementById("show").hidden = true;`);
    const end = Date.now() + SECONDS_EACH * 1000;
    while (Date.now() < end) {
      const t0 = Date.now();
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(tmp, `f${String(n++).padStart(4, "0")}.png`), img.resize({ width: WIDTH }).toPNG());
      await new Promise((r) => setTimeout(r, Math.max(0, 1000 / FPS - (Date.now() - t0))));
    }
  }
  server.close();
  win.close();

  const out = path.join(ROOT, "docs", "demo.gif");
  // capturing can be slower than FPS; play the frames back at the real speed
  const realFps = (n / (TOUR.length * SECONDS_EACH)).toFixed(2);
  const filter = `fps=12,scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", realFps, "-i", path.join(tmp, "f%04d.png"), "-vf", filter, "-loop", "0", out]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`docs/demo.gif: ${n} frames, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
  app.quit();
});
