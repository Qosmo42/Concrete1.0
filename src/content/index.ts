import {
  sanitizeConsoleError,
  sanitizeNetworkError,
  sanitizeStep
} from "../core/sanitizer.js";
import type { ConsoleErrorEntry, NetworkErrorEntry, UserStep } from "../types/bugReport.js";

declare global {
  interface Window {
    __bugsnapQaInjected?: boolean;
  }
}

function isSensitiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
    return false;
  }
  const type = target.getAttribute("type")?.toLowerCase();
  const autocomplete = target.getAttribute("autocomplete")?.toLowerCase() ?? "";
  return (
    type === "password" ||
    type === "hidden" ||
    autocomplete.includes("password") ||
    autocomplete.startsWith("cc-")
  );
}

function buildSelector(target: EventTarget | null): string | undefined {
  if (!(target instanceof Element)) return undefined;
  if (target.id) return `#${target.id}`;
  const testId = target.getAttribute("data-testid");
  if (testId) return `[data-testid="${testId}"]`;
  const tag = target.tagName.toLowerCase();
  const className =
    typeof target.className === "string" && target.className.trim()
      ? `.${target.className.trim().split(/\s+/).slice(0, 2).join(".")}`
      : "";
  return `${tag}${className}`;
}

if (!window.__bugsnapQaInjected) {
  window.__bugsnapQaInjected = true;

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const sensitive = isSensitiveElement(event.target);
      const step: UserStep = sanitizeStep({
        timestamp: new Date().toISOString(),
        type: "click",
        selector: buildSelector(event.target),
        label: sensitive ? "[REDACTED_INPUT]" : target?.innerText?.trim().slice(0, 40) || undefined,
        url: window.location.href
      });
      void chrome.runtime.sendMessage({ type: "RECORD_STEP", payload: step });
    },
    true
  );

  window.addEventListener("error", (event) => {
    const entry: ConsoleErrorEntry = sanitizeConsoleError({
      timestamp: new Date().toISOString(),
      message: event.message || "Uncaught error",
      source: event.filename
    });
    void chrome.runtime.sendMessage({ type: "RECORD_CONSOLE_ERROR", payload: entry });
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || typeof event.data !== "object" || event.data === null) {
      return;
    }
    const data = event.data as { source?: unknown; type?: unknown; payload?: unknown };
    if (data.source !== "bugsnap-qa-page-hook" || data.type !== "NETWORK_ERROR") {
      return;
    }
    const p = data.payload as Partial<NetworkErrorEntry> | undefined;
    if (
      !p ||
      typeof p.timestamp !== "string" ||
      typeof p.method !== "string" ||
      typeof p.url !== "string" ||
      typeof p.status !== "number" ||
      typeof p.durationMs !== "number"
    ) {
      return;
    }
    const sanitized = sanitizeNetworkError({
      timestamp: p.timestamp,
      method: p.method,
      url: p.url,
      status: p.status,
      durationMs: p.durationMs
    });
    void chrome.runtime.sendMessage({ type: "RECORD_NETWORK_ERROR", payload: sanitized });
  });
}
