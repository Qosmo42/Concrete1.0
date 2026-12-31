import { contextBridge, ipcRenderer } from "electron";

export type OpenSkyShortcutEvent =
  | "open-settings"
  | "focus-modal"
  | "toggle-voice"
  | "toggle-mute"
  | "emergency-stop";

export interface OpenSkyDesktopBridge {
  isElectron: boolean;
  platform: string;
  getApiAuth: () => Promise<{ token: string; platform: string; isElectron: boolean }>;
  requestMicAccess: () => Promise<{ granted: boolean; status: string }>;
  openExternal: (url: string) => Promise<void>;
  setFullscreen: (fullscreen: boolean) => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
  onFullscreenChange: (callback: (fullscreen: boolean) => void) => () => void;
  onShortcut: (event: OpenSkyShortcutEvent, callback: () => void) => () => void;
}

const bridge: OpenSkyDesktopBridge = {
  isElectron: true,
  platform: process.platform,
  getApiAuth: () => ipcRenderer.invoke("opensky:get-api-auth"),
  requestMicAccess: () => ipcRenderer.invoke("opensky:request-mic-access"),
  openExternal: (url: string) => ipcRenderer.invoke("opensky:open-external", url),
  setFullscreen: (fullscreen: boolean) => ipcRenderer.invoke("opensky:set-fullscreen", fullscreen),
  isFullscreen: () => ipcRenderer.invoke("opensky:is-fullscreen"),
  onFullscreenChange: (callback) => {
    const listener = (_evt: unknown, fullscreen: boolean) => callback(Boolean(fullscreen));
    ipcRenderer.on("opensky:fullscreen-changed", listener);
    return () => ipcRenderer.removeListener("opensky:fullscreen-changed", listener);
  },
  onShortcut: (event, callback) => {
    const channel = `opensky:${event}`;
    const listener = () => callback();
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
};

contextBridge.exposeInMainWorld("openSkyDesktop", bridge);
