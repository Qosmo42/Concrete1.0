import type { QualityMode } from '../render/Quality';

export interface SettingsData { sensitivity: number; volume: number; invert: boolean; shake: boolean; quality: QualityMode; best: number }
const KEY = 'blackout.v1';
const DEFAULTS: SettingsData = { sensitivity: 1, volume: 0.8, invert: false, shake: true, quality: 'auto', best: 0 };

/** Persisted preferences. Storage may be unavailable (private mode), so failures are non-fatal. */
export function loadSettings(): SettingsData {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SettingsData>;
    const out = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS) as Array<keyof SettingsData>)
      if (typeof raw[k] === typeof DEFAULTS[k]) (out as Record<string, unknown>)[k] = raw[k];
    if (!['auto', 'high', 'performance'].includes(out.quality)) out.quality = 'auto';
    return out;
  } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: SettingsData): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* preferences simply do not persist */ }
}
