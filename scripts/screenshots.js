// Takes a screenshot of every effect with the demo signal and saves them to docs/screenshots/.
// Run with: npx electron scripts/screenshots.js
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { startServer, listEffects, ROOT } from "../app/server.js";

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
const out = path.join(ROOT, "docs", "screenshots");
fs.mkdirSync(out, { recursive: true });

app.whenReady().then(async () => {
  const server = await startServer({ settingsFile: path.join(out, ".settings.tmp.json") });
  const win = new BrowserWindow({ width: 1200, height: 675, show: true, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  for (const e of listEffects()) {
    await win.loadURL(`http://127.0.0.1:${server.port}/?source=demo&panel=0&effect=${e.id}`);
    await new Promise((r) => setTimeout(r, 3000));
    // wait for the moment just after a beat, when most effects look their best
    await win.webContents.executeJavaScript(
      "new Promise((r) => { const t0 = performance.now(); (function w() { const f = loopscope.loop.lastFrame; if ((f && f.beatPulse > 0.55 && f.beatPulse < 0.8) || performance.now() - t0 > 3000) r(); else requestAnimationFrame(w); })(); })",
    );
    await win.webContents.executeJavaScript("document.getElementById(\"show\").hidden = true; new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(out, `${e.id}.png`), img.toPNG());
    console.log(`docs/screenshots/${e.id}.png`);
  }
  fs.rmSync(path.join(out, ".settings.tmp.json"), { force: true });
  server.close();
  app.quit();
});
