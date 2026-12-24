import { preferenceOptions, preferenceStoragePrefix } from "@/config/preferences";

export function readPreference(key, fallback) {
  const allowed = preferenceOptions[key];
  if (!allowed) throw new RangeError(`Unknown preference: ${key}`);
  if (typeof window === "undefined") return fallback;
  try {
    const stored = window.localStorage.getItem(`${preferenceStoragePrefix}${key}`);
    return allowed.includes(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
}

export function writePreference(key, value) {
  const allowed = preferenceOptions[key];
  if (!allowed) throw new RangeError(`Unknown preference: ${key}`);
  if (!allowed.includes(value)) return false;
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(`${preferenceStoragePrefix}${key}`, value);
    return true;
  } catch {
    return false;
  }
}
