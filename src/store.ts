import { useSyncExternalStore } from "react";
import { callable } from "@decky/api";
import { DEFAULTS, normalizeSettings, type Settings } from "./settings";

const readSettings = callable<[], unknown>("get_settings");
const writeSettings = callable<[Settings], boolean>("save_settings");

class SettingsStore {
  private value = normalizeSettings(DEFAULTS);
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue = Promise.resolve();
  private revision = 0;
  private deferTheme = false;
  private disposed = false;
  private status = "Loading preferences…";

  get = (): Settings => this.value;
  getStatus = (): string => this.status;
  shouldDeferTheme = (): boolean => this.deferTheme;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  activate(): void {
    this.disposed = false;
    this.status = "Loading preferences…";
  }

  async load(): Promise<void> {
    const revision = this.revision;
    try {
      const data = await readSettings();
      if (this.disposed) return;
      if (revision === this.revision) {
        this.deferTheme = false;
        this.value = normalizeSettings(data);
      }
      this.status = "Preferences loaded";
    } catch {
      if (this.disposed) return;
      this.status = "Settings could not be loaded; using defaults";
    }
    this.emit();
  }

  update(patch: Partial<Settings>, deferTheme = false): void {
    if (this.disposed) return;
    this.revision++;
    this.deferTheme = deferTheme;
    this.value = normalizeSettings({ ...this.value, ...patch });
    this.status = "Saving preferences…";
    this.emit();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }

  reset(): void {
    // Preserve deliberately created collections when resetting appearance.
    this.update({ ...DEFAULTS, collections: this.value.collections });
  }

  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const snapshot = this.value;
    const revision = this.revision;
    this.queue = this.queue.then(async () => {
      try {
        await writeSettings(snapshot);
        if (revision === this.revision) this.status = "Preferences saved";
      } catch {
        if (revision === this.revision) this.status = "Could not save preferences";
      }
      if (!this.disposed) this.emit();
    });
  }

  dispose(): void {
    if (this.timer !== undefined) this.flush();
    // Let any still-mounted route immediately render its native content.
    this.deferTheme = false;
    this.value = { ...this.value, enabled: false };
    this.emit();
    this.disposed = true;
    this.listeners.clear();
  }
}

export const store = new SettingsStore();

export function useSettings(): Settings {
  return useSyncExternalStore(store.subscribe, store.get);
}

export function useSaveStatus(): string {
  return useSyncExternalStore(store.subscribe, store.getStatus);
}
