import type { BugReport } from "../types/bugReport.js";

/**
 * Formats a captured BugReport into a Markdown issue template ready for GitHub, Jira, or Slack.
 */
export function formatMarkdownReport(report: BugReport): string {
  const { environment, steps, consoleErrors, networkErrors } = report;

  const lines: string[] = [
    "## Bug Report — BugSnap QA",
    "",
    "### Environment",
    `- **URL:** ${environment.url}`,
    `- **Page Title:** ${environment.title}`,
    `- **Viewport:** ${environment.viewport.width}x${environment.viewport.height}`,
    `- **User-Agent:** ${environment.userAgent}`,
    `- **Captured At:** ${environment.capturedAt}`,
    "",
    "### Reproduction Steps"
  ];

  if (steps.length === 0) {
    lines.push("_No user steps recorded._");
  } else {
    steps.forEach((step, index) => {
      const target = step.label ?? step.selector ?? step.url;
      lines.push(`${index + 1}. \`[${step.type}]\` ${target} (${step.timestamp})`);
    });
  }

  lines.push("", "### Console Errors");
  if (consoleErrors.length === 0) {
    lines.push("_No console errors captured._");
  } else {
    consoleErrors.forEach((err) => {
      lines.push(`- \`${err.timestamp}\`: ${err.message}`);
    });
  }

  lines.push("", "### Failed Network Requests");
  if (networkErrors.length === 0) {
    lines.push("_No failed HTTP requests captured._");
  } else {
    networkErrors.forEach((req) => {
      lines.push(`- \`${req.method} ${req.url}\` -> **${req.status}** (${req.durationMs} ms)`);
    });
  }

  return lines.join("\n");
}

/**
 * Generates a starter Playwright test from recorded user steps.
 */
export function formatPlaywrightDraft(report: BugReport): string {
  const lines: string[] = [
    'import { test, expect } from "@playwright/test";',
    "",
    'test("reproduce captured bug", async ({ page }) => {',
    `  await page.goto(${JSON.stringify(report.environment.url)});`
  ];

  for (const step of report.steps) {
    if (step.type === "click" && step.selector) {
      lines.push(`  await page.locator(${JSON.stringify(step.selector)}).click();`);
    } else if (step.type === "input" && step.selector) {
      lines.push(`  await page.locator(${JSON.stringify(step.selector)}).fill("<REDACTED>");`);
    }
  }

  lines.push("  await expect(page).toHaveURL(/.*/);", "});");
  return lines.join("\n");
}

/**
 * Serializes a BugReport into pretty-printed JSON for archival or issue attachments.
 */
export function formatJsonReport(report: BugReport): string {
  return JSON.stringify(report, null, 2);
}
