import { useSyncExternalStore } from "react";

const preference = window.matchMedia("(prefers-color-scheme: dark)");

function applyColorScheme() {
  document.documentElement.classList.toggle("dark", preference.matches);
  document.documentElement.classList.toggle("light", !preference.matches);
}

preference.addEventListener("change", applyColorScheme);
applyColorScheme();

function subscribe(listener: () => void) {
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}

export function useColorScheme(): "light" | "dark" {
  return useSyncExternalStore(subscribe, () => (preference.matches ? "dark" : "light"));
}
