import { defaultPreferences, preferenceOptions, preferenceStoragePrefix } from "@/config/preferences";
import { readPreference, writePreference } from "@/lib/preference-storage";

const current = { ...defaultPreferences };
const listeners = {
  language: new Set(),
  theme: new Set(),
  invoiceLayout: new Set(),
};

function getSnapshot(key) {
  current[key] = readPreference(key, current[key]);
  return current[key];
}

function subscribe(key, listener) {
  listeners[key].add(listener);
  const onStorage = (event) => {
    if (event.key !== null && event.key !== `${preferenceStoragePrefix}${key}`) return;
    current[key] = readPreference(key, defaultPreferences[key]);
    listeners[key].forEach((notify) => notify());
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners[key].delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getLanguageSnapshot() {
  return getSnapshot("language");
}

export function getThemeSnapshot() {
  return getSnapshot("theme");
}

export function getInvoiceLayoutSnapshot() {
  return getSnapshot("invoiceLayout");
}

export function subscribeToLanguage(listener) {
  return subscribe("language", listener);
}

export function subscribeToTheme(listener) {
  return subscribe("theme", listener);
}

export function subscribeToInvoiceLayout(listener) {
  return subscribe("invoiceLayout", listener);
}

export function setPreference(key, value) {
  if (!preferenceOptions[key]?.includes(value)) return false;
  current[key] = value;
  writePreference(key, value);
  listeners[key].forEach((listener) => listener());
  return true;
}

export function getServerPreference(key) {
  return defaultPreferences[key];
}
