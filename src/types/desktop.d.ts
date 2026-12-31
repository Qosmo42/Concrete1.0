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

declare global {
  interface Window {
    openSkyDesktop?: OpenSkyDesktopBridge;
  }
}

export {};
