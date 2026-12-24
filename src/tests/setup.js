import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { setPreference } from "@/lib/preference-store";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  setPreference("language", "en");
  setPreference("theme", "system");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  document.documentElement.dataset.theme = "";
  document.documentElement.classList.remove("dark");
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});
