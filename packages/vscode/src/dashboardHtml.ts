import { randomBytes } from 'node:crypto';
import type { McpProfile, XRayReport } from '@mcpxray/core';
import { getStrings, type Locale } from './i18n.js';

export function renderDashboardHtml(
  report: XRayReport,
  profiles: McpProfile[],
  locale: Locale,
  cspSource = 'self',
): string {
  const nonce = randomBytes(16).toString('hex');
  const t = getStrings(locale);
  const safePayload = JSON.stringify({
    report,
    profiles,
    locale,
    strings: t,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data:; style-src 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MCPXray</title>
  <style nonce="${nonce}">
    :root {
      --bg-canvas: var(--vscode-editor-background, #111117);
      --bg-surface: var(--vscode-sideBar-background, #171720);
      --bg-elevated: #1e1e29;
      --bg-subtle: rgba(255, 255, 255, 0.032);
      --bg-hover: rgba(167, 139, 250, 0.065);
      --border-soft: rgba(255, 255, 255, 0.075);
      --border-strong: rgba(255, 255, 255, 0.13);
      --fg-primary: var(--vscode-editor-foreground, #e8e7f2);
      --fg-secondary: var(--vscode-descriptionForeground, #9997ad);
      --fg-muted: #706e84;
      --accent: #a78bfa;
      --accent-soft: rgba(167, 139, 250, 0.14);
      --accent-border: rgba(167, 139, 250, 0.32);
      --ok-fg: #7dd3a8;
      --ok-bg: rgba(125, 211, 168, 0.11);
      --ok-border: rgba(125, 211, 168, 0.25);
      --warn-fg: #e8be74;
      --warn-bg: rgba(232, 190, 116, 0.12);
      --warn-border: rgba(232, 190, 116, 0.26);
      --danger-fg: #e5939f;
      --danger-bg: rgba(229, 147, 159, 0.12);
      --danger-border: rgba(229, 147, 159, 0.28);
      --radius-sm: 6px;
      --radius-md: 10px;
      --radius-lg: 14px;
      --sans: var(--vscode-font-family, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
      --mono: var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
      --ease: cubic-bezier(0.22, 1, 0.36, 1);
    }

    * { box-sizing: border-box; }
    ::selection { background: rgba(167, 139, 250, 0.28); color: var(--fg-primary); }

    body {
      margin: 0;
      padding: 24px 28px 40px;
      background: var(--bg-canvas);
      color: var(--fg-primary);
      font-family: var(--sans);
      font-size: 13px;
      line-height: 1.5;
      caret-color: var(--accent);
      -webkit-font-smoothing: antialiased;
    }

    .shell {
      max-width: 1100px;
      margin: 0 auto;
    }

    /* Focus visibility */
    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    /* Top navigation bar */
    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 20px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-mark {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: linear-gradient(145deg, #211834, #14111f);
      border: 1px solid var(--accent-border);
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .brand h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: -0.015em;
      color: var(--fg-primary);
    }

    .brand p {
      margin: 1px 0 0;
      font-size: 12px;
      color: var(--fg-secondary);
    }

    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .control-group {
      display: inline-flex;
      align-items: center;
      background: var(--bg-surface);
      border: 1px solid var(--border-soft);
      border-radius: var(--radius-sm);
      padding: 2px;
      gap: 2px;
    }

    .seg-btn {
      border: none;
      background: transparent;
      color: var(--fg-secondary);
      padding: 5px 9px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background 160ms var(--ease), color 160ms var(--ease);
    }

    .seg-btn:hover { color: var(--fg-primary); background: var(--bg-subtle); }
    .seg-btn.active {
      background: var(--accent-soft);
      color: #d6c8ff;
    }

    button.btn, select.field, input.field {
      font-family: var(--sans);
      font-size: 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-soft);
      background: var(--bg-surface);
      color: var(--fg-primary);
      padding: 6px 12px;
      min-height: 30px;
      transition: border-color 160ms var(--ease), background 160ms var(--ease), color 160ms var(--ease);
    }

    button.btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-weight: 500;
      color: var(--fg-secondary);
    }

    button.btn:hover {
      color: var(--fg-primary);
      border-color: var(--border-strong);
      background: var(--bg-elevated);
    }

    button.btn.primary {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: #ddd2ff;
    }

    button.btn.primary:hover {
      background: rgba(167, 139, 250, 0.22);
      border-color: rgba(167, 139, 250, 0.5);
      color: #f3eeff;
    }

    select.field {
      cursor: pointer;
      padding-right: 24px;
      color: var(--fg-secondary);
    }

    select.field:hover { color: var(--fg-primary); border-color: var(--border-strong); }

    input.field {
      min-width: 170px;
      color: var(--fg-primary);
    }

    input.field::placeholder { color: var(--fg-muted); }
    input.field:hover { border-color: var(--border-strong); }

    /* Info strip */
    .info-strip {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      margin-bottom: 16px;
      border-radius: var(--radius-md);
      background: var(--bg-subtle);
      border: 1px solid var(--border-soft);
      color: var(--fg-secondary);
      font-size: 12px;
    }

    /* Surfaces */
    .surface {
      background: var(--bg-surface);
      border: 1px solid var(--border-soft);
      border-radius: var(--radius-lg);
      padding: 20px;
      margin-bottom: 16px;
    }

    /* Context budget strip */
    .budget-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .budget-figure {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }

    .budget-num {
      font-family: var(--mono);
      font-size: 24px;
      font-weight: 600;
      letter-spacing: -0.025em;
      font-variant-numeric: tabular-nums;
      color: var(--fg-primary);
    }

    .budget-unit {
      font-size: 13px;
      color: var(--fg-secondary);
    }

    .budget-stats {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--fg-secondary);
      font-variant-numeric: tabular-nums;
    }

    .sep { color: var(--fg-muted); }

    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 99px;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      border: 1px solid transparent;
    }

    .status-ok { color: var(--ok-fg); background: var(--ok-bg); border-color: var(--ok-border); }
    .status-warn { color: var(--warn-fg); background: var(--warn-bg); border-color: var(--warn-border); }
    .status-high { color: var(--danger-fg); background: var(--danger-bg); border-color: var(--danger-border); }

    .budget-track {
      width: 100%;
      height: 12px;
      border-radius: 99px;
      background: rgba(255, 255, 255, 0.055);
      overflow: hidden;
      display: flex;
      gap: 2px;
      padding: 1px;
    }

    .budget-seg {
      height: 100%;
      min-width: 4px;
      border-radius: 99px;
      opacity: 0.88;
      transition: width 220ms var(--ease), opacity 160ms var(--ease);
    }

    .budget-seg:hover { opacity: 1; }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      margin-top: 12px;
      font-size: 12px;
      color: var(--fg-secondary);
      font-variant-numeric: tabular-nums;
    }

    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    /* Main split workspace */
    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }

    @media (max-width: 880px) {
      body { padding: 16px; }
      .workspace-grid { grid-template-columns: 1fr; }
    }

    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }

    .section-head h2 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--fg-primary);
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .count-tag {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 500;
      padding: 1px 7px;
      border-radius: 99px;
      background: var(--bg-subtle);
      border: 1px solid var(--border-soft);
      color: var(--fg-secondary);
    }

    /* Table */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }

    th {
      text-align: left;
      font-size: 11px;
      font-weight: 500;
      color: var(--fg-muted);
      padding: 0 8px 10px;
      border-bottom: 1px solid var(--border-soft);
      white-space: nowrap;
    }

    th.num, td.num {
      text-align: right;
      font-family: var(--mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    td {
      padding: 10px 8px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.045);
      vertical-align: middle;
    }

    tr:last-child td { border-bottom: none; }
    tr.server-row:hover td { background: var(--bg-hover); }
    tr.disabled-row td { opacity: 0.48; }

    .expand-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      border: none;
      background: transparent;
      color: var(--fg-primary);
      font-family: var(--mono);
      font-size: 12.5px;
      font-weight: 500;
      padding: 2px 4px;
      margin-left: -4px;
      border-radius: 5px;
      cursor: pointer;
      text-align: left;
    }

    .expand-btn:hover { color: #d6c8ff; }

    .chev {
      color: var(--fg-muted);
      transition: transform 160ms var(--ease);
      flex-shrink: 0;
    }

    .chev.open { transform: rotate(90deg); color: var(--accent); }

    .client-tag {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 99px;
      font-size: 11.5px;
      background: var(--bg-subtle);
      color: var(--fg-secondary);
      white-space: nowrap;
    }

    .inline-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 4px;
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }

    .badge-high { background: var(--danger-bg); color: var(--danger-fg); border: 1px solid var(--danger-border); }
    .badge-medium { background: var(--warn-bg); color: var(--warn-fg); border: 1px solid var(--warn-border); }
    .badge-low { background: var(--accent-soft); color: #cfc2ff; border: 1px solid var(--accent-border); }

    /* Soft accessible switch */
    .switch {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 34px;
      height: 19px;
      cursor: pointer;
    }

    .switch input {
      position: absolute;
      opacity: 0;
      width: 34px;
      height: 19px;
      margin: 0;
      cursor: pointer;
    }

    .switch-track {
      width: 34px;
      height: 19px;
      border-radius: 99px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid var(--border-soft);
      position: relative;
      transition: background 180ms var(--ease), border-color 180ms var(--ease);
    }

    .switch-track::after {
      content: "";
      position: absolute;
      top: 2px;
      left: 2px;
      width: 13px;
      height: 13px;
      border-radius: 50%;
      background: #c8c6d8;
      transition: transform 180ms var(--ease), background 180ms var(--ease);
    }

    .switch input:checked + .switch-track {
      background: rgba(167, 139, 250, 0.34);
      border-color: var(--accent-border);
    }

    .switch input:checked + .switch-track::after {
      transform: translateX(15px);
      background: #ece6ff;
    }

    .switch input:focus-visible + .switch-track {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    /* Expandable tools drawer */
    .drawer-cell { padding: 0 8px 12px 28px; }
    .drawer {
      background: var(--bg-subtle);
      border: 1px solid var(--border-soft);
      border-radius: var(--radius-md);
      padding: 8px 12px;
    }

    .tool-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 5px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.04);
      font-size: 12px;
    }

    .tool-row:last-child { border-bottom: none; }
    .tool-label { font-family: var(--mono); color: var(--fg-primary); overflow: hidden; text-overflow: ellipsis; }
    .tool-meta { font-family: var(--mono); color: var(--fg-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }

    /* Heaviest tools bars */
    .metric-row { margin-bottom: 12px; }
    .metric-row:last-child { margin-bottom: 0; }
    .metric-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 5px;
      font-size: 12px;
    }
    .metric-name {
      font-family: var(--mono);
      color: var(--fg-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .metric-val {
      font-family: var(--mono);
      color: var(--fg-secondary);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .metric-track {
      height: 6px;
      border-radius: 99px;
      background: rgba(255, 255, 255, 0.055);
      overflow: hidden;
    }
    .metric-fill {
      height: 100%;
      border-radius: 99px;
      background: rgba(167, 139, 250, 0.68);
      transition: width 220ms var(--ease);
    }

    /* Audit findings — full hairline border, NO one-sided accent bar */
    .finding {
      border: 1px solid var(--border-soft);
      border-radius: var(--radius-md);
      padding: 11px 13px;
      margin-bottom: 10px;
      background: var(--bg-subtle);
    }
    .finding:last-child { margin-bottom: 0; }
    .finding-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }
    .finding-title {
      font-weight: 500;
      font-size: 12.5px;
      color: var(--fg-primary);
      margin-bottom: 3px;
    }
    .finding-detail {
      color: var(--fg-secondary);
      font-size: 12px;
      line-height: 1.48;
    }
    .text-action {
      border: none;
      background: transparent;
      color: #c8b8ff;
      font-size: 11.5px;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 4px;
      text-underline-offset: 3px;
    }
    .text-action:hover { text-decoration: underline; }

    .empty-state {
      color: var(--fg-secondary);
      font-size: 12.5px;
      padding: 12px 0;
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; }
    }
  </style>
</head>
<body>
  <main class="shell" id="app"></main>
  <script nonce="${nonce}">
    const state = ${safePayload};
    const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
    // Soft, desaturated harmonious palette aligned with the violet MCPXray mark
    const PALETTE = ['#A78BFA', '#7DA5F8', '#7DD3A8', '#E8BE74', '#E5939F', '#84C7C0', '#C4A5F5', '#D9A78B'];

    let filterQuery = '';
    const expandedServers = new Set();

    const ICON_LOGO = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4.5" width="9" height="3.2" rx="1.2" stroke="#C4B5FD" stroke-width="1.5"/><rect x="3" y="10.4" width="9" height="3.2" rx="1.2" stroke="#C4B5FD" stroke-width="1.5"/><rect x="3" y="16.3" width="9" height="3.2" rx="1.2" stroke="#C4B5FD" stroke-width="1.5"/><circle cx="15.5" cy="11.5" r="5" fill="#171720" stroke="#A78BFA" stroke-width="1.6"/><path d="M19.2 15.2L21.5 17.5" stroke="#A78BFA" stroke-width="1.7" stroke-linecap="round"/><path d="M13.5 13V11.8M15.5 13V10.4M17.5 13V9.3" stroke="#E2D9FF" stroke-width="1.4" stroke-linecap="round"/></svg>';
    const ICON_CHEVRON = '<svg class="chev" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M4.5 2.5L8 6L4.5 9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const ICON_INFO = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.25" stroke="#A78BFA" stroke-width="1.3"/><path d="M8 7.2V11M8 5.2H8.01" stroke="#A78BFA" stroke-width="1.4" stroke-linecap="round"/></svg>';
    const ICON_SCAN = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7.5" cy="7.5" r="4.5" stroke="currentColor" stroke-width="1.4"/><path d="M11 11L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
    const ICON_EXPORT = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.5V10M8 10L5.2 7.2M8 10L10.8 7.2M3 12.5H13" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function fmtTokens(n) {
      if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
      if (n >= 10000) return (n / 1000).toFixed(1) + 'k';
      if (n >= 1000) return (n / 1000).toFixed(2) + 'k';
      return String(n);
    }

    function esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function post(msg) {
      if (vscode) vscode.postMessage(msg);
    }

    function render() {
      const { report, profiles, locale, strings: t } = state;
      const enabled = report.servers.filter(s => s.enabled);
      const ctx = Math.max(1, report.contextWindow);
      const statusClass =
        report.summary.contextPercent >= 20 ? 'status-high'
        : report.summary.contextPercent >= 10 ? 'status-warn'
        : 'status-ok';

      const colorById = new Map();
      enabled.forEach((s, i) => colorById.set(s.id, PALETTE[i % PALETTE.length]));

      const barSegs = enabled.map((s) => {
        const w = Math.max(0.5, (s.totalTokens / ctx) * 100);
        const col = colorById.get(s.id);
        return '<div class="budget-seg" style="width:' + w.toFixed(2) + '%;background:' + col + '" title="' + esc(s.name + ': ' + s.totalTokens.toLocaleString('en-US') + ' tokens (' + ((s.totalTokens / ctx) * 100).toFixed(1) + '%)') + '"></div>';
      }).join('');

      const legend = enabled.slice(0, 8).map((s) => {
        const col = colorById.get(s.id);
        return '<span class="legend-item"><span class="dot" style="background:' + col + '"></span>' + esc(s.name) + ' · ' + fmtTokens(s.totalTokens) + '</span>';
      }).join('');

      const q = filterQuery.trim().toLowerCase();
      const filteredServers = report.servers.filter(s => {
        if (!q) return true;
        if (s.name.toLowerCase().includes(q) || s.clientLabel.toLowerCase().includes(q)) return true;
        return s.tools.some(tool => tool.name.toLowerCase().includes(q));
      });

      const serverRows = filteredServers.length === 0
        ? '<tr><td colspan="6" class="empty-state">' + esc(t.noServers) + '</td></tr>'
        : filteredServers.map(s => {
            const col = colorById.get(s.id) || '#59586a';
            const pct = s.enabled ? ((s.totalTokens / ctx) * 100).toFixed(1) + '%' : '—';
            const tokStr = s.enabled ? (s.isEstimated ? '~' : '') + fmtTokens(s.totalTokens) : '0';
            const expanded = expandedServers.has(s.id);
            const chevSvg = expanded ? ICON_CHEVRON.replace('class="chev"', 'class="chev open"') : ICON_CHEVRON;

            const mainRow =
              '<tr class="server-row ' + (s.enabled ? '' : 'disabled-row') + '">' +
                '<td>' +
                  '<button type="button" class="expand-btn" data-expand="' + esc(s.id) + '" aria-expanded="' + String(expanded) + '" aria-label="' + esc(t.expandTools + ': ' + s.name) + '">' +
                    chevSvg +
                    '<span class="dot" style="background:' + col + '"></span>' +
                    '<span>' + esc(s.name) + '</span>' +
                    (s.secretHits.length ? '<span class="inline-badge badge-high">secret</span>' : '') +
                  '</button>' +
                '</td>' +
                '<td><span class="client-tag">' + esc(s.clientLabel) + '</span></td>' +
                '<td class="num">' + (s.tools.length || (s.enabled && s.isEstimated ? 'est' : '0')) + '</td>' +
                '<td class="num">' + esc(tokStr) + '</td>' +
                '<td class="num">' + esc(pct) + '</td>' +
                '<td class="num">' +
                  '<label class="switch">' +
                    '<input type="checkbox" role="switch" aria-label="Toggle ' + esc(s.name) + '" data-toggle="' + esc(s.id) + '" ' + (s.enabled ? 'checked' : '') + ' />' +
                    '<span class="switch-track"></span>' +
                  '</label>' +
                '</td>' +
              '</tr>';

            if (!expanded) return mainRow;
            const toolList = s.tools.length === 0
              ? '<div class="empty-state">' + esc(t.noToolsLoaded) + '</div>'
              : s.tools.slice(0, 15).map(tool =>
                  '<div class="tool-row">' +
                    '<span class="tool-label">' + esc(tool.name) + '</span>' +
                    '<span class="tool-meta">' + fmtTokens(tool.tokens) + ' tok · desc ' + tool.descriptionTokens + ' · schema ' + tool.schemaTokens + '</span>' +
                  '</div>'
                ).join('');
            return mainRow + '<tr><td colspan="6" class="drawer-cell"><div class="drawer">' + toolList + '</div></td></tr>';
          }).join('');

      const topTools = enabled
        .flatMap(s => s.tools.map(tool => ({ server: s.name, tool })))
        .sort((a, b) => b.tool.tokens - a.tool.tokens)
        .slice(0, 6);
      const maxToolTok = topTools.length ? Math.max(1, topTools[0].tool.tokens) : 1;

      const topToolsHtml = topTools.length === 0
        ? '<div class="empty-state">' + esc(t.estimatedNote) + '</div>'
        : topTools.map(item => {
            const pctW = Math.max(5, Math.round((item.tool.tokens / maxToolTok) * 100));
            return '<div class="metric-row">' +
              '<div class="metric-top">' +
                '<span class="metric-name" title="' + esc(item.server + '.' + item.tool.name) + '">' + esc(item.server + '.' + item.tool.name) + '</span>' +
                '<span class="metric-val">' + fmtTokens(item.tool.tokens) + ' tok</span>' +
              '</div>' +
              '<div class="metric-track"><div class="metric-fill" style="width:' + pctW + '%"></div></div>' +
            '</div>';
          }).join('');

      const findingsHtml = report.findings.length === 0
        ? '<div class="empty-state">' + esc(t.noFindings) + '</div>'
        : report.findings.map(f => {
            const openBtn = f.configPath && !f.configPath.startsWith('~')
              ? '<button type="button" class="text-action" data-open-config="' + esc(f.configPath) + '">' + esc(t.openConfig) + '</button>'
              : '';
            return '<article class="finding">' +
              '<div class="finding-top">' +
                '<span class="inline-badge badge-' + esc(f.severity) + '">' + esc(f.severity) + ' · ' + esc(f.rule) + '</span>' +
                openBtn +
              '</div>' +
              '<div class="finding-title">' + esc(f.title) + '</div>' +
              '<div class="finding-detail">' + esc(f.detail) + '</div>' +
            '</article>';
          }).join('');

      const profileOptions = '<option value="">' + esc(t.applyProfile) + '</option>' +
        profiles.map(p => '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>').join('');

      const noticeBanner = report.mode === 'demo'
        ? '<div class="info-strip" role="status">' + ICON_INFO + '<span>' + esc(t.demoNote) + '</span></div>'
        : (report.mode === 'static' && report.summary.estimatedServers > 0
            ? '<div class="info-strip" role="status">' + ICON_INFO + '<span>' + esc(t.estimatedNote) + '</span></div>'
            : '');

      const ctxButtons = [128000, 200000, 1000000].map(val => {
        const label = val === 1000000 ? '1M' : (val / 1000) + 'k';
        const active = report.contextWindow === val ? ' active' : '';
        return '<button type="button" class="seg-btn' + active + '" data-ctx="' + val + '" aria-pressed="' + String(report.contextWindow === val) + '">' + label + '</button>';
      }).join('');

      document.getElementById('app').innerHTML =
        '<header class="header">' +
          '<div class="brand">' +
            '<div class="brand-mark">' + ICON_LOGO + '</div>' +
            '<div><h1>MCPXray</h1><p>' + esc(t.subtitle) + '</p></div>' +
          '</div>' +
          '<div class="toolbar">' +
            '<div class="control-group" role="group" aria-label="' + esc(t.contextWindow) + '">' + ctxButtons + '</div>' +
            '<select id="langSelect" class="field" aria-label="Language">' +
              ['en','tr','es','de','fr','pt','ja','zh'].map(l => '<option value="' + l + '" ' + (locale === l ? 'selected' : '') + '>' + l.toUpperCase() + '</option>').join('') +
            '</select>' +
            '<button type="button" id="btnStatic" class="btn">' + esc(t.staticScan) + '</button>' +
            '<button type="button" id="btnLive" class="btn primary">' + ICON_SCAN + '<span>' + esc(t.liveScan) + '</span></button>' +
            '<button type="button" id="btnDemo" class="btn">' + esc(t.demoMode) + '</button>' +
            '<button type="button" id="btnSvg" class="btn">' + ICON_EXPORT + '<span>' + esc(t.exportSvg) + '</span></button>' +
          '</div>' +
        '</header>' +
        noticeBanner +
        '<section class="surface" aria-label="Context budget summary">' +
          '<div class="budget-head">' +
            '<div>' +
              '<div class="budget-figure">' +
                '<span class="budget-num">' + report.summary.totalTokens.toLocaleString('en-US') + '</span>' +
                '<span class="budget-unit">' + esc(t.tokensPerTurn) + '</span>' +
              '</div>' +
              '<div class="budget-stats">' +
                '<span>' + report.summary.enabledServers + ' ' + esc(t.activeServers) + '</span>' +
                '<span class="sep">·</span>' +
                '<span>' + report.summary.disabledServers + ' ' + esc(t.disabledServers) + '</span>' +
                '<span class="sep">·</span>' +
                '<span>' + report.summary.totalTools + ' ' + esc(t.totalTools) + '</span>' +
                '<span class="sep">·</span>' +
                '<span>' + report.findings.length + ' ' + esc(t.auditFindings) + '</span>' +
              '</div>' +
            '</div>' +
            '<span class="status-chip ' + statusClass + '">' + report.summary.contextPercent.toFixed(1) + '% of ' + fmtTokens(report.contextWindow) + '</span>' +
          '</div>' +
          '<div class="budget-track" role="img" aria-label="Token share by MCP server">' + barSegs + '</div>' +
          '<div class="legend">' + legend + '</div>' +
        '</section>' +
        '<div class="workspace-grid">' +
          '<section class="surface" aria-label="' + esc(t.switchboardTitle) + '">' +
            '<div class="section-head">' +
              '<h2>' + esc(t.switchboardTitle) + '<span class="count-tag">' + filteredServers.length + '</span></h2>' +
              '<div class="toolbar">' +
                '<input id="searchInput" class="field" type="search" aria-label="' + esc(t.searchPlaceholder) + '" value="' + esc(filterQuery) + '" placeholder="' + esc(t.searchPlaceholder) + '" />' +
                '<select id="profileSelect" class="field" aria-label="' + esc(t.applyProfile) + '">' + profileOptions + '</select>' +
                '<button type="button" id="btnSaveProfile" class="btn">' + esc(t.saveProfile) + '</button>' +
              '</div>' +
            '</div>' +
            '<div class="table-wrap">' +
              '<table>' +
                '<thead><tr><th>' + esc(t.colServer) + '</th><th>' + esc(t.colClient) + '</th><th class="num">' + esc(t.colTools) + '</th><th class="num">' + esc(t.colTokens) + '</th><th class="num">' + esc(t.colContext) + '</th><th class="num">' + esc(t.colState) + '</th></tr></thead>' +
                '<tbody>' + serverRows + '</tbody>' +
              '</table>' +
            '</div>' +
          '</section>' +
          '<div>' +
            '<section class="surface" aria-label="' + esc(t.topToolsTitle) + '">' +
              '<div class="section-head"><h2>' + esc(t.topToolsTitle) + '</h2></div>' +
              topToolsHtml +
            '</section>' +
            '<section class="surface" aria-label="' + esc(t.findingsTitle) + '">' +
              '<div class="section-head"><h2>' + esc(t.findingsTitle) + '<span class="count-tag">' + report.findings.length + '</span></h2></div>' +
              findingsHtml +
            '</section>' +
          '</div>' +
        '</div>';

      bindEvents();
    }

    function bindEvents() {
      document.getElementById('btnStatic')?.addEventListener('click', () => post({ type: 'staticScan' }));
      document.getElementById('btnLive')?.addEventListener('click', () => post({ type: 'liveScan' }));
      document.getElementById('btnDemo')?.addEventListener('click', () => post({ type: 'loadDemo' }));
      document.getElementById('btnSvg')?.addEventListener('click', () => post({ type: 'exportSvg' }));
      document.getElementById('btnSaveProfile')?.addEventListener('click', () => post({ type: 'saveProfile' }));

      document.querySelectorAll('[data-ctx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const val = Number(btn.getAttribute('data-ctx'));
          if (val) post({ type: 'changeContextWindow', contextWindow: val });
        });
      });
      document.getElementById('langSelect')?.addEventListener('change', (e) => {
        post({ type: 'changeLanguage', locale: e.target.value });
      });
      document.getElementById('profileSelect')?.addEventListener('change', (e) => {
        if (e.target.value) post({ type: 'applyProfile', profileName: e.target.value });
      });
      document.getElementById('searchInput')?.addEventListener('input', (e) => {
        filterQuery = e.target.value;
        render();
        const inp = document.getElementById('searchInput');
        if (inp) { inp.focus(); inp.setSelectionRange(filterQuery.length, filterQuery.length); }
      });

      document.querySelectorAll('[data-expand]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-expand');
          if (!id) return;
          if (expandedServers.has(id)) expandedServers.delete(id);
          else expandedServers.add(id);
          render();
        });
      });
      document.querySelectorAll('[data-toggle]').forEach(cb => {
        cb.addEventListener('change', (e) => {
          const id = cb.getAttribute('data-toggle');
          post({ type: 'toggleServer', serverId: id, enable: Boolean(e.target.checked) });
        });
      });
      document.querySelectorAll('[data-open-config]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = btn.getAttribute('data-open-config');
          if (p) post({ type: 'openConfig', configPath: p });
        });
      });
    }

    render();
  </script>
</body>
</html>`;
}
