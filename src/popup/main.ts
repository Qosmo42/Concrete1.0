import {
  formatJsonReport,
  formatMarkdownReport,
  formatPlaywrightDraft
} from "../core/formatter.js";
import { redactUrl } from "../core/sanitizer.js";
import type { BugReport } from "../types/bugReport.js";

const statusEl = document.getElementById("status") as HTMLParagraphElement;
const previewEl = document.getElementById("preview") as HTMLPreElement;
const shotPreviewEl = document.getElementById("shot-preview") as HTMLImageElement;
const recordBtn = document.getElementById("record") as HTMLButtonElement;
const captureShotBtn = document.getElementById("capture-shot") as HTMLButtonElement;
const copyMdBtn = document.getElementById("copy-md") as HTMLButtonElement;
const copyPwBtn = document.getElementById("copy-pw") as HTMLButtonElement;
const downloadJsonBtn = document.getElementById("download-json") as HTMLButtonElement;
const clearBtn = document.getElementById("clear") as HTMLButtonElement;

function renderScreenshot(dataUrl?: string): void {
  if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/png;base64,")) {
    shotPreviewEl.src = dataUrl;
    shotPreviewEl.style.display = "block";
  } else {
    shotPreviewEl.removeAttribute("src");
    shotPreviewEl.style.display = "none";
  }
}

async function buildReport(): Promise<BugReport> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const session = await chrome.runtime.sendMessage({ type: "GET_SESSION_DATA" });

  return {
    environment: {
      url: tab?.url ? redactUrl(tab.url) : "unknown",
      title: tab?.title ?? "unknown",
      userAgent: navigator.userAgent,
      viewport: {
        width: tab?.width ?? 0,
        height: tab?.height ?? 0
      },
      capturedAt: new Date().toISOString()
    },
    steps: session?.steps ?? [],
    consoleErrors: session?.consoleErrors ?? [],
    networkErrors: session?.networkErrors ?? [],
    screenshotDataUrl:
      typeof session?.screenshotDataUrl === "string" ? session.screenshotDataUrl : undefined
  };
}

recordBtn.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    statusEl.textContent = "No active tab available.";
    return;
  }
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"]
  });
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["pageHook.js"],
    world: "MAIN"
  });
  statusEl.textContent = "Recording enabled for active tab (100% local).";
});

async function refreshPreview(): Promise<void> {
  const report = await buildReport();
  renderScreenshot(report.screenshotDataUrl);
  previewEl.textContent = formatMarkdownReport(report);
}

captureShotBtn.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.windowId) {
    statusEl.textContent = "No active window available for screenshot.";
    return;
  }
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  await chrome.storage.local.set({ screenshotDataUrl: dataUrl });
  renderScreenshot(dataUrl);
  statusEl.textContent = "Screenshot captured locally.";
});

copyMdBtn.addEventListener("click", async () => {
  const report = await buildReport();
  const md = formatMarkdownReport(report);
  await navigator.clipboard.writeText(md);
  previewEl.textContent = md;
  statusEl.textContent = "Markdown report copied to clipboard.";
});

copyPwBtn.addEventListener("click", async () => {
  const report = await buildReport();
  const draft = formatPlaywrightDraft(report);
  await navigator.clipboard.writeText(draft);
  previewEl.textContent = draft;
  statusEl.textContent = "Playwright draft copied to clipboard.";
});

downloadJsonBtn.addEventListener("click", async () => {
  const report = await buildReport();
  const json = formatJsonReport(report);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `bugsnap-report-${Date.now()}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  statusEl.textContent = "JSON report downloaded.";
});

clearBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "CLEAR_SESSION_DATA" });
  await refreshPreview();
  statusEl.textContent = "Captured session cleared.";
});

void refreshPreview();
