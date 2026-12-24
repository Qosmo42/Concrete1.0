// Desktop app (Electron). It starts the local server and opens the visualizer in a window.
// System audio: when the page asks for display media, we answer with the system audio loopback.
// On Windows, Chromium captures it through WASAPI loopback, so it works with any player
// (Spotify app, YouTube, FL Studio, games …). Nothing is recorded or saved; the page only reads levels.
import path from "node:path";
import { app, BrowserWindow, desktopCapturer, session } from "electron";
import { startServer } from "./server.js";

app.whenReady().then(async () => {
  // In the installed app the folder may be read-only, so settings go to the user data folder.
  const server = await startServer(app.isPackaged ? { settingsFile: path.join(app.getPath("userData"), "settings.json") } : {});

  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    // Chromium needs a video source to hand out loopback audio. The page stops the video track right away.
    desktopCapturer
      .getSources({ types: ["screen"] })
      .then((sources) => callback({ video: sources[0], audio: "loopback" }))
      .catch(() => callback(null));
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 760,
    backgroundColor: "#0b0b0c",
    autoHideMenuBar: true,
    title: "loopscope",
    // keep animating when the window is behind another one or on a second screen
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.loadURL(`http://127.0.0.1:${server.port}/?app=desktop&platform=${process.platform}`);

  app.on("window-all-closed", () => {
    server.close();
    app.quit();
  });
});
