import {
  redactArgs,
  redactPath,
  redactTextSecrets,
  redactUrl,
} from './discovery.js';
import { formatTokens } from './tokenizer.js';
import type { XRayReport } from './types.js';

/**
 * Produces a share-safe copy of an XRayReport with home directory prefixes redacted
 * and defense-in-depth secret masking applied across args, URLs, and error messages.
 */
export function redactReportForExport(
  report: XRayReport,
  homeDir?: string,
): XRayReport {
  return {
    ...report,
    configsScanned: report.configsScanned.map((cfg) => ({
      ...cfg,
      path: redactPath(cfg.path, homeDir),
      parseError: cfg.parseError ? redactTextSecrets(cfg.parseError) : undefined,
    })),
    servers: report.servers.map((srv) => {
      const safePath = redactPath(srv.configPath, homeDir);
      return {
        ...srv,
        id: `${srv.client}:${srv.name}:${safePath}`,
        configPath: safePath,
        cachedSchemaDir: srv.cachedSchemaDir
          ? redactPath(srv.cachedSchemaDir, homeDir)
          : undefined,
        brokenPath: srv.brokenPath ? redactPath(srv.brokenPath, homeDir) : undefined,
        args: redactArgs(srv.args),
        url: srv.url ? redactUrl(srv.url) : undefined,
        errorMessage: srv.errorMessage
          ? redactTextSecrets(srv.errorMessage)
          : undefined,
      };
    }),
    findings: report.findings.map((f) => ({
      ...f,
      configPath: f.configPath ? redactPath(f.configPath, homeDir) : undefined,
      detail: redactTextSecrets(f.detail),
    })),
  };
}

const PALETTE = [
  '#A78BFA', // soft violet
  '#7DA5F8', // muted blue
  '#7DD3A8', // sage green
  '#E8BE74', // soft amber
  '#E5939F', // muted rose
  '#84C7C0', // soft teal
  '#C4A5F5', // lavender
  '#D9A78B', // warm sand
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a privacy-safe, soft dark-mode SVG Context Budget Card.
 * Never embeds absolute filesystem paths or raw environment values.
 */
export function renderSvgBudgetCard(report: XRayReport): string {
  const width = 880;
  const padX = 36;
  const barWidth = width - padX * 2;
  const enabled = report.servers.filter((s) => s.enabled);
  const shown = enabled.slice(0, 8);
  const extraCount = Math.max(0, enabled.length - shown.length);

  const rowHeight = 36;
  const rowsStartY = 228;
  const listHeight = Math.max(1, shown.length) * rowHeight + (extraCount > 0 ? 28 : 0);
  const footerY = rowsStartY + listHeight + 28;
  const height = footerY + 46;

  let cursorX = padX;
  const segments: string[] = [];
  const ctx = Math.max(1, report.contextWindow);

  for (let i = 0; i < enabled.length; i += 1) {
    const srv = enabled[i];
    const ratio = Math.min(1, srv.totalTokens / ctx);
    const segW = Math.max(ratio > 0 ? 4 : 0, Math.round(ratio * barWidth));
    const clampedW = Math.min(segW, padX + barWidth - cursorX);
    if (clampedW <= 0) break;
    const color = PALETTE[i % PALETTE.length];
    segments.push(
      `<rect x="${cursorX}" y="158" width="${clampedW}" height="14" rx="4" fill="${color}" fill-opacity="0.9" />`,
    );
    cursorX += clampedW + 2;
  }

  const rows: string[] = [];
  if (shown.length === 0) {
    rows.push(
      `<text x="${padX}" y="${rowsStartY + 18}" fill="#9997AD" font-size="13.5" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">No active MCP servers detected.</text>`,
    );
  } else {
    shown.forEach((srv, idx) => {
      const y = rowsStartY + idx * rowHeight;
      const color = PALETTE[idx % PALETTE.length];
      const pct = ((srv.totalTokens / ctx) * 100).toFixed(1);
      const miniMax = 146;
      const maxSrvTok = Math.max(1, enabled[0].totalTokens);
      const miniW = Math.max(4, Math.round((srv.totalTokens / maxSrvTok) * miniMax));
      const toolLabel =
        srv.tools.length > 0
          ? `${srv.tools.length} tools`
          : srv.isEstimated
            ? 'est.'
            : '0 tools';

      rows.push(`
        <g>
          <rect x="${padX}" y="${y}" width="${barWidth}" height="30" rx="7" fill="#171720" />
          <circle cx="${padX + 16}" cy="${y + 15}" r="4.5" fill="${color}" />
          <text x="${padX + 30}" y="${y + 19}" fill="#E8E7F2" font-size="13" font-weight="500" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${escapeXml(srv.name.slice(0, 24))}</text>
          <text x="${padX + 245}" y="${y + 19}" fill="#9997AD" font-size="12" font-family="system-ui, -apple-system, sans-serif">${escapeXml(srv.clientLabel.slice(0, 22))}</text>
          <text x="${padX + 414}" y="${y + 19}" fill="#9997AD" font-size="12" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${escapeXml(toolLabel)}</text>
          <rect x="${padX + 434}" y="${y + 12}" width="${miniMax}" height="6" rx="3" fill="#232330" />
          <rect x="${padX + 434}" y="${y + 12}" width="${miniW}" height="6" rx="3" fill="${color}" fill-opacity="0.85" />
          <text x="${padX + 695}" y="${y + 19}" fill="#E8E7F2" font-size="13" font-weight="500" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${escapeXml(formatTokens(srv.totalTokens))} tok</text>
          <text x="${padX + barWidth - 14}" y="${y + 19}" fill="#9997AD" font-size="12" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${pct}%</text>
        </g>
      `);
    });
  }

  if (extraCount > 0) {
    rows.push(
      `<text x="${padX}" y="${rowsStartY + shown.length * rowHeight + 16}" fill="#706E84" font-size="12" font-family="system-ui, -apple-system, sans-serif">+ ${extraCount} more active server(s)</text>`,
    );
  }

  const pctColor =
    report.summary.contextPercent >= 20
      ? '#E5939F'
      : report.summary.contextPercent >= 10
        ? '#E8BE74'
        : '#7DD3A8';

  const findingsSummary =
    report.findings.length === 0
      ? '0 audit findings'
      : `${report.summary.highFindings} high · ${report.summary.mediumFindings} med · ${report.summary.lowFindings} low findings`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <clipPath id="barClip">
      <rect x="${padX}" y="158" width="${barWidth}" height="14" rx="7" />
    </clipPath>
  </defs>

  <rect width="${width}" height="${height}" rx="16" fill="#111117" stroke="#252533" stroke-width="1.2" />

  <!-- Header -->
  <rect x="${padX}" y="28" width="28" height="28" rx="8" fill="#1D182C" stroke="#4D3D7A" stroke-width="1" />
  <circle cx="${padX + 14}" cy="${41}" r="5.5" fill="none" stroke="#A78BFA" stroke-width="1.5" />
  <line x1="${padX + 18}" y1="45" x2="${padX + 21}" y2="48" stroke="#A78BFA" stroke-width="1.5" stroke-linecap="round" />
  <text x="${padX + 40}" y="47" fill="#E8E7F2" font-size="17" font-weight="600" font-family="system-ui, -apple-system, sans-serif">MCPXray</text>
  <text x="${padX + 124}" y="47" fill="#706E84" font-size="13" font-family="system-ui, -apple-system, sans-serif">Context window token audit</text>

  <rect x="${width - padX - 130}" y="28" width="130" height="26" rx="13" fill="#171720" stroke="#252533" />
  <text x="${width - padX - 65}" y="45" fill="#9997AD" font-size="12" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${escapeXml(formatTokens(report.contextWindow))} window</text>

  <!-- Primary KPI -->
  <text x="${padX}" y="104" fill="#E8E7F2" font-size="30" font-weight="600" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${escapeXml(report.summary.totalTokens.toLocaleString('en-US'))} <tspan font-size="16" fill="#9997AD" font-weight="400">tokens / turn</tspan></text>
  <rect x="${width - padX - 118}" y="79" width="118" height="30" rx="15" fill="#171720" stroke="${pctColor}" stroke-opacity="0.45" stroke-width="1" />
  <text x="${width - padX - 59}" y="98" fill="${pctColor}" font-size="13.5" font-weight="600" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${report.summary.contextPercent.toFixed(1)}% used</text>

  <text x="${padX}" y="133" fill="#9997AD" font-size="12.5" font-family="system-ui, -apple-system, sans-serif">${report.summary.enabledServers} active servers · ${report.summary.totalTools} tools · ${escapeXml(report.mode)} scan · ${escapeXml(findingsSummary)}</text>

  <!-- Context Budget Bar -->
  <rect x="${padX}" y="158" width="${barWidth}" height="14" rx="7" fill="#1E1E29" />
  <g clip-path="url(#barClip)">
    ${segments.join('\n    ')}
  </g>

  <!-- Table header -->
  <text x="${padX + 30}" y="212" fill="#706E84" font-size="11" font-weight="500" font-family="system-ui, -apple-system, sans-serif">Server</text>
  <text x="${padX + 245}" y="212" fill="#706E84" font-size="11" font-weight="500" font-family="system-ui, -apple-system, sans-serif">Client</text>
  <text x="${padX + 414}" y="212" fill="#706E84" font-size="11" font-weight="500" text-anchor="end" font-family="system-ui, -apple-system, sans-serif">Tools</text>
  <text x="${padX + 695}" y="212" fill="#706E84" font-size="11" font-weight="500" text-anchor="end" font-family="system-ui, -apple-system, sans-serif">Tokens</text>
  <text x="${padX + barWidth - 14}" y="212" fill="#706E84" font-size="11" font-weight="500" text-anchor="end" font-family="system-ui, -apple-system, sans-serif">Share</text>

  ${rows.join('\n')}

  <!-- Footer -->
  <line x1="${padX}" y1="${footerY}" x2="${width - padX}" y2="${footerY}" stroke="#232330" stroke-width="1" />
  <text x="${padX}" y="${footerY + 26}" fill="#706E84" font-size="11" font-family="system-ui, -apple-system, sans-serif">Redacted local report (paths and secrets stripped) · npx @k1yr5/mcpxray</text>
  <text x="${width - padX}" y="${footerY + 26}" fill="#706E84" font-size="11" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">github.com/VSForce/mcpxray</text>
</svg>
`;
}

export function renderMarkdownReport(report: XRayReport): string {
  const lines: string[] = [
    `# MCPXray Context Budget Report`,
    '',
    `- **Total MCP overhead:** ${report.summary.totalTokens.toLocaleString('en-US')} tokens/turn (**${report.summary.contextPercent.toFixed(1)}%** of ${formatTokens(report.contextWindow)} window)`,
    `- **Active servers:** ${report.summary.enabledServers} (${report.summary.disabledServers} disabled) · **Tools:** ${report.summary.totalTools}`,
    `- **Audit findings:** ${report.summary.highFindings} high, ${report.summary.mediumFindings} medium, ${report.summary.lowFindings} low`,
    '',
    '| Server | Client | Status | Tools | Tokens | % Context |',
    '| --- | --- | --- | ---: | ---: | ---: |',
  ];

  for (const srv of report.servers) {
    const pct =
      srv.enabled && report.contextWindow > 0
        ? `${((srv.totalTokens / report.contextWindow) * 100).toFixed(1)}%`
        : '—';
    const tok = srv.enabled ? formatTokens(srv.totalTokens) : '0 (disabled)';
    lines.push(
      `| \`${srv.name}\` | ${srv.clientLabel} | ${srv.enabled ? srv.status : 'disabled'} | ${srv.tools.length} | ${tok} | ${pct} |`,
    );
  }

  if (report.findings.length > 0) {
    lines.push('', '## Findings', '');
    for (const f of report.findings) {
      lines.push(`- **[${f.severity.toUpperCase()}]** \`${f.rule}\` — ${f.title}: ${f.detail}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
