import { useSyncExternalStore } from "react";

/**
 * Per-browser settings kept in localStorage: the name shown in history for changes made
 * here, and the optional access token. Storage can be unavailable (private mode), so every
 * access is guarded and falls back to defaults.
 */
const KEYS = { name: "agent-board.name", token: "agent-board.token" } as const;
type SettingKey = keyof typeof KEYS;

const DEFAULTS: Record<SettingKey, string> = { name: "me", token: "" };
const listeners = new Set<() => void>();

function read(key: SettingKey): string {
  try {
    return window.localStorage.getItem(KEYS[key]) ?? DEFAULTS[key];
  } catch {
    return DEFAULTS[key];
  }
}

export function getSetting(key: SettingKey): string {
  return read(key);
}

export function setSetting(key: SettingKey, value: string): void {
  try {
    if (value) window.localStorage.setItem(KEYS[key], value);
    else window.localStorage.removeItem(KEYS[key]);
  } catch {
    // Storage unavailable: the value just won't persist.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSetting(key: SettingKey): string {
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => DEFAULTS[key],
  );
}
