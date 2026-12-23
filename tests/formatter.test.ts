import { describe, expect, it } from "vitest";
import {
  formatJsonReport,
  formatMarkdownReport,
  formatPlaywrightDraft
} from "../src/core/formatter.js";
import type { BugReport } from "../src/types/bugReport.js";

const sampleReport: BugReport = {
  environment: {
    url: "https://app.example.com/checkout",
    title: "Checkout",
    userAgent: "Chrome/133.0",
    viewport: { width: 1280, height: 720 },
    capturedAt: "2026-12-20T17:26:00.000Z"
  },
  steps: [
    {
      timestamp: "2026-12-20T17:25:55.000Z",
      type: "click",
      selector: '[data-testid="pay-btn"]',
      label: "Pay now",
      url: "https://app.example.com/checkout"
    }
  ],
  consoleErrors: [
    {
      timestamp: "2026-12-20T17:25:56.000Z",
      message: "TypeError: Cannot read properties of undefined"
    }
  ],
  networkErrors: [
    {
      timestamp: "2026-12-20T17:25:56.000Z",
      method: "POST",
      url: "https://api.example.com/v1/payments",
      status: 500,
      durationMs: 412
    }
  ]
};

describe("formatter", () => {
  it("formats a complete Markdown bug report", () => {
    const md = formatMarkdownReport(sampleReport);
    expect(md).toContain("## Bug Report — BugSnap QA");
    expect(md).toContain("https://app.example.com/checkout");
    expect(md).toContain("Pay now");
    expect(md).toContain("POST https://api.example.com/v1/payments");
  });

  it("generates a Playwright test draft from recorded clicks", () => {
    const draft = formatPlaywrightDraft(sampleReport);
    expect(draft).toContain('await page.goto("https://app.example.com/checkout");');
    expect(draft).toContain('await page.locator("[data-testid=\\"pay-btn\\"]").click();');
  });

  it("serializes the full bug report as JSON including optional screenshot", () => {
    const json = formatJsonReport({
      ...sampleReport,
      screenshotDataUrl: "data:image/png;base64,iVBORw0KGgo="
    });
    const parsed = JSON.parse(json) as BugReport;
    expect(parsed.environment.url).toBe("https://app.example.com/checkout");
    expect(parsed.networkErrors).toHaveLength(1);
    expect(parsed.screenshotDataUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
  });
});
