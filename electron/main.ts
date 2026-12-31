import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  shell,
  systemPreferences,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from "electron";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createServerApp, type ServerAppHandle } from "../server/app.js";
import { ConfigStore, type SecretCipher } from "../server/config.js";
import {
  isAllowedElectronPermission,
  isAllowedExternalUrl,
  isAuthorizedIpcSender,
  isExplicitDevMode,
  isTrustedNavigationUrl,
} from "./securityPolicy.js";

let mainWindow: BrowserWindow | null = null;
let httpServer: http.Server | null = null;
let serverHandle: ServerAppHandle | null = null;
let trustedOrigin = "";
let appTargetUrl = "";

const devMode = isExplicitDevMode();

function createElectronSafeStorageCipher(): SecretCipher {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (plaintext: string) => safeStorage.encryptString(plaintext).toString("base64"),
    decrypt: (ciphertextBase64: string) =>
      safeStorage.decryptString(Buffer.from(ciphertextBase64, "base64")),
  };
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.resolve(__dirname, "..", "public", "open-sky-icon.png"),
    path.resolve(__dirname, "..", "dist", "open-sky-icon.png"),
    path.resolve(process.cwd(), "public", "open-sky-icon.png"),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function assertAuthorizedIpc(event: IpcMainInvokeEvent): void {
  const ok = isAuthorizedIpcSender({
    hasMainWindow: Boolean(mainWindow && !mainWindow.isDestroyed()),
    isSameWebContents: Boolean(mainWindow && event.sender === mainWindow.webContents),
    isMainFrame: Boolean(
      mainWindow &&
        event.senderFrame &&
        event.senderFrame === mainWindow.webContents.mainFrame,
    ),
    senderFrameUrl: event.senderFrame?.url,
    trustedOrigin,
  });
  if (!ok) {
    throw new Error("Unauthorized IPC sender");
  }
}

function startEmbeddedServer(
  configStore: ConfigStore,
): Promise<{ server: http.Server; handle: ServerAppHandle; port: number }> {
  const staticDir = path.resolve(__dirname, "..", "dist");
  const extraAllowedOrigins: string[] = [];
  const extraAllowedHosts: string[] = [];

  if (devMode && process.env.OPENSKY_DEV_URL) {
    try {
      const parsed = new URL(process.env.OPENSKY_DEV_URL);
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
        extraAllowedOrigins.push(parsed.origin);
        extraAllowedHosts.push(parsed.host);
      }
    } catch {
      // ignore invalid dev URL
    }
  }

  const handle = createServerApp({
    staticDir,
    configStore,
    devMode,
    extraAllowedOrigins,
    extraAllowedHosts,
  });

  // Production / `npm start` ALWAYS binds an ephemeral random loopback port (`0`).
  // Only explicit `OPENSKY_DEV_MODE=1` uses 4789 so Vite's local dev proxy can reach it.
  const bindPort = devMode ? Number(process.env.OPENSKY_DEV_API_PORT || 4789) : 0;

  return new Promise((resolve, reject) => {
    const server = handle.app.listen(bindPort, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo | null;
      const actualPort = addr?.port ?? bindPort;
      handle.registerBoundPort(actualPort);
      resolve({ server, handle, port: actualPort });
    });
    server.on("error", reject);
  });
}

function configurePermissions(): void {
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return isAllowedElectronPermission(permission, requestingOrigin, trustedOrigin);
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(isAllowedElectronPermission(permission, webContents.getURL(), trustedOrigin));
  });
}

function buildMacMenu(): void {
  const isMac = process.platform === "darwin";
  const viewSubmenu: MenuItemConstructorOptions[] = [
    {
      label: "Toggle Fullscreen",
      accelerator: isMac ? "Ctrl+Cmd+F" : "F11",
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      },
    },
    { type: "separator" },
    { role: "resetZoom" },
    { role: "zoomIn" },
    { role: "zoomOut" },
  ];

  // DevTools and hard reload are gated strictly behind explicit OPENSKY_DEV_MODE=1
  if (devMode) {
    viewSubmenu.push(
      { type: "separator" },
      { role: "reload" },
      { role: "forceReload" },
      { role: "toggleDevTools" },
    );
  }

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: "Open Sky",
            submenu: [
              { role: "about" as const },
              { type: "separator" as const },
              {
                label: "Settings…",
                accelerator: "CmdOrCtrl+,",
                click: () => mainWindow?.webContents.send("opensky:open-settings"),
              },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const },
            ],
          },
        ]
      : []),
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: viewSubmenu,
    },
    {
      label: "Voice",
      submenu: [
        {
          label: "Focus Command Bar",
          accelerator: "CmdOrCtrl+Shift+K",
          click: () => mainWindow?.webContents.send("opensky:focus-modal"),
        },
        {
          label: "Toggle Voice Session",
          accelerator: "CmdOrCtrl+Shift+V",
          click: () => mainWindow?.webContents.send("opensky:toggle-voice"),
        },
        {
          label: "Toggle Microphone Mute",
          accelerator: "CmdOrCtrl+Shift+M",
          click: () => mainWindow?.webContents.send("opensky:toggle-mute"),
        },
        {
          label: "Emergency Stop Agent",
          accelerator: "CmdOrCtrl+.",
          click: () => mainWindow?.webContents.send("opensky:emergency-stop"),
        },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, { role: "close" }],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow(): Promise<void> {
  const isMac = process.platform === "darwin";
  const iconPath = resolveAppIconPath();
  const iconImage = iconPath ? nativeImage.createFromPath(iconPath) : undefined;

  if (isMac && iconImage && !iconImage.isEmpty()) {
    app.dock?.setIcon(iconImage);
  }

  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1040,
    minHeight: 680,
    backgroundColor: "#07090d",
    title: "Open Sky",
    show: false,
    ...(iconImage && !iconImage.isEmpty() ? { icon: iconImage } : {}),
    ...(isMac
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 15 },
          vibrancy: "under-window" as const,
          visualEffectState: "active" as const,
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: devMode,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("enter-full-screen", () => {
    mainWindow?.webContents.send("opensky:fullscreen-changed", true);
  });

  mainWindow.on("leave-full-screen", () => {
    mainWindow?.webContents.send("opensky:fullscreen-changed", false);
  });

  // Strict navigation & redirect lockdown — block any navigation away from our exact trusted origin
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedNavigationUrl(url, trustedOrigin)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on("will-redirect", (event, url) => {
    if (!isTrustedNavigationUrl(url, trustedOrigin)) {
      event.preventDefault();
    }
  });

  // Deny all new windows / popups
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  // Rotate the per-session local API token and cancel any active runs when the window closes
  mainWindow.on("closed", () => {
    mainWindow = null;
    serverHandle?.rotateAuthToken();
  });

  await mainWindow.loadURL(appTargetUrl);
}

app.setName("Open Sky");

app.whenReady().then(async () => {
  const configPath =
    process.env.OPENSKY_CONFIG_PATH ||
    path.join(app.getPath("userData"), "open-sky-config.json");

  const configStore = new ConfigStore({
    configPath: () => configPath,
    cipher: createElectronSafeStorageCipher(),
  });

  const started = await startEmbeddedServer(configStore);
  httpServer = started.server;
  serverHandle = started.handle;

  const localOrigin = `http://127.0.0.1:${started.port}`;
  if (devMode && process.env.OPENSKY_DEV_URL) {
    const devParsed = new URL(process.env.OPENSKY_DEV_URL);
    if (devParsed.hostname === "127.0.0.1" || devParsed.hostname === "localhost") {
      appTargetUrl = devParsed.toString();
      trustedOrigin = devParsed.origin;
    } else {
      appTargetUrl = localOrigin;
      trustedOrigin = localOrigin;
    }
  } else {
    appTargetUrl = localOrigin;
    trustedOrigin = localOrigin;
  }

  configurePermissions();
  buildMacMenu();

  // Every IPC handler validates exact sender WebContents, mainFrame, and origin
  ipcMain.handle("opensky:get-api-auth", (event) => {
    assertAuthorizedIpc(event);
    return {
      token: serverHandle?.getAuthToken() || "",
      platform: process.platform,
      isElectron: true,
    };
  });

  ipcMain.handle("opensky:request-mic-access", async (event) => {
    assertAuthorizedIpc(event);
    if (process.platform === "darwin") {
      const current = systemPreferences.getMediaAccessStatus("microphone");
      if (current === "granted") return { granted: true, status: current };
      const granted = await systemPreferences.askForMediaAccess("microphone");
      return { granted, status: granted ? "granted" : "denied" };
    }
    return { granted: true, status: "granted" };
  });

  ipcMain.handle("opensky:open-external", async (event, url: string) => {
    assertAuthorizedIpc(event);
    if (!isAllowedExternalUrl(url)) {
      throw new Error("Only https:// external URLs are permitted.");
    }
    await shell.openExternal(url);
  });

  ipcMain.handle("opensky:set-fullscreen", (event, full: boolean) => {
    assertAuthorizedIpc(event);
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    mainWindow.setFullScreen(Boolean(full));
    return mainWindow.isFullScreen();
  });

  ipcMain.handle("opensky:is-fullscreen", (event) => {
    assertAuthorizedIpc(event);
    return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen());
  });

  await createMainWindow();

  try {
    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send("opensky:focus-modal");
      }
    });
  } catch {
    // Ignore if bound by another macOS utility
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      serverHandle?.rotateAuthToken();
      void createMainWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  serverHandle?.runRegistry.cancelAll("Application quitting");
  httpServer?.closeAllConnections?.();
  httpServer?.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
