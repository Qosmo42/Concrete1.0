import { describe, expect, it } from 'vitest';
import { createDemoReport } from '../../core/src/demo.js';
import { renderDashboardHtml } from '../src/dashboardHtml.js';

describe('VS Code dashboard webview HTML', () => {
  it('renders strict CSP nonce, accessible controls, reduced-motion support, and i18n', () => {
    const report = createDemoReport(200_000);
    const htmlEn = renderDashboardHtml(report, [], 'en');
    const htmlTr = renderDashboardHtml(report, [], 'tr');

    expect(htmlEn).toContain('Content-Security-Policy');
    expect(htmlEn).toContain("default-src 'none'");
    expect(htmlEn).not.toMatch(/\sonclick=/i);
    expect(htmlEn).not.toMatch(/\sonchange=/i);
    expect(htmlEn).toContain('role="switch"');
    expect(htmlEn).toContain('aria-expanded=');
    expect(htmlEn).toContain('prefers-reduced-motion');
    expect(htmlEn).toContain('Local MCP token profiler and switchboard');
    expect(htmlTr).toContain('Yerel MCP token analizörü ve kontrol paneli');
  });
});
