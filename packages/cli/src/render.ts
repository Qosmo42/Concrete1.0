import {
  formatTokens,
  redactPath,
  type InspectedServer,
  type XRayReport,
} from '@mcpxray/core';

interface Ansi {
  reset: string;
  bold: string;
  dim: string;
  red: string;
  yellow: string;
  green: string;
  cyan: string;
  magenta: string;
  blue: string;
  gray: string;
}

function makeAnsi(enabled: boolean): Ansi {
  if (!enabled) {
    return {
      reset: '',
      bold: '',
      dim: '',
      red: '',
      yellow: '',
      green: '',
      cyan: '',
      magenta: '',
      blue: '',
      gray: '',
    };
  }
  return {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    green: '\x1b[32m',
    cyan: '\x1b[36m',
    magenta: '\x1b[35m',
    blue: '\x1b[34m',
    gray: '\x1b[90m',
  };
}

function padRight(str: string, width: number): string {
  return str.length >= width ? str.slice(0, width) : str + ' '.repeat(width - str.length);
}

function padLeft(str: string, width: number): string {
  return str.length >= width ? str.slice(0, width) : ' '.repeat(width - str.length) + str;
}

function renderSegmentedBar(report: XRayReport, a: Ansi, width = 46): string {
  const colors = [a.cyan, a.blue, a.green, a.yellow, a.magenta, a.red];
  const enabled = report.servers.filter((s) => s.enabled);
  const ctx = Math.max(1, report.contextWindow);

  let usedCells = 0;
  let bar = '';
  enabled.forEach((srv, idx) => {
    const ratio = srv.totalTokens / ctx;
    let cells = Math.round(ratio * width);
    if (ratio > 0 && cells === 0 && usedCells < width) cells = 1;
    cells = Math.min(cells, width - usedCells);
    if (cells > 0) {
      bar += `${colors[idx % colors.length]}${'█'.repeat(cells)}${a.reset}`;
      usedCells += cells;
    }
  });

  const emptyCells = Math.max(0, width - usedCells);
  bar += `${a.gray}${'░'.repeat(emptyCells)}${a.reset}`;
  return `[${bar}]`;
}

function formatServerStatus(srv: InspectedServer, a: Ansi): string {
  if (!srv.enabled) return `${a.gray}disabled${a.reset}`;
  if (srv.status === 'timeout') return `${a.red}timeout${a.reset}`;
  if (srv.status === 'error') return `${a.red}error${a.reset}`;
  if (srv.secretHits.length > 0) return `${a.red}! secret${a.reset}`;
  if (srv.brokenPath) return `${a.red}! missing-path${a.reset}`;
  if (srv.totalTokens >= 5_000) return `${a.yellow}! heavy${a.reset}`;
  if (srv.inspectionMode === 'cached') return `${a.cyan}cached${a.reset}`;
  if (srv.inspectionMode === 'static-estimate') return `${a.dim}estimated${a.reset}`;
  return `${a.green}ok${a.reset}`;
}

export function renderTerminalReport(
  report: XRayReport,
  options: { color?: boolean } = {},
): string {
  const a = makeAnsi(options.color ?? true);
  const lines: string[] = [];

  const pctColor =
    report.summary.contextPercent >= 20
      ? a.red
      : report.summary.contextPercent >= 10
        ? a.yellow
        : a.green;

  lines.push('');
  lines.push(
    `${a.bold}${a.cyan}MCPXray${a.reset} ${a.dim}v${report.version} · ${report.mode} scan · ${formatTokens(report.contextWindow)} context window${a.reset}`,
  );
  lines.push(
    `${renderSegmentedBar(report, a)} ${a.bold}${report.summary.totalTokens.toLocaleString('en-US')} tokens${a.reset} ${pctColor}(${report.summary.contextPercent.toFixed(1)}%)${a.reset}`,
  );
  lines.push(
    `${a.dim}${report.summary.enabledServers} active servers (${report.summary.disabledServers} disabled) · ${report.summary.totalTools} tools · ${report.summary.totalConfigsFound} config file(s)${a.reset}`,
  );
  lines.push('');

  if (report.servers.length === 0) {
    lines.push(
      `  ${a.yellow}No MCP configs found in standard client paths.${a.reset}`,
    );
    lines.push(
      `  ${a.dim}Try passing --config <path/to/mcp.json> or --demo to preview a sample report.${a.reset}`,
    );
    lines.push('');
    return lines.join('\n');
  }

  // Server table
  lines.push(
    `  ${a.dim}${padRight('SERVER', 20)} ${padRight('CLIENT', 19)} ${padLeft('TOOLS', 6)} ${padLeft('TOKENS', 10)} ${padLeft('% CTX', 7)}  STATUS${a.reset}`,
  );
  lines.push(`  ${a.gray}${'─'.repeat(76)}${a.reset}`);

  for (const srv of report.servers) {
    const pct =
      srv.enabled && report.contextWindow > 0
        ? `${((srv.totalTokens / report.contextWindow) * 100).toFixed(1)}%`
        : '—';
    const tokStr = srv.enabled
      ? `${srv.isEstimated ? '~' : ''}${formatTokens(srv.totalTokens)}`
      : '0';
    const toolStr =
      srv.tools.length > 0
        ? String(srv.tools.length)
        : srv.enabled && srv.isEstimated
          ? 'est'
          : '0';
    const nameStr = srv.enabled
      ? `${a.bold}${padRight(srv.name, 20)}${a.reset}`
      : `${a.gray}${padRight(srv.name, 20)}${a.reset}`;

    lines.push(
      `  ${nameStr} ${a.dim}${padRight(srv.clientLabel, 19)}${a.reset} ${padLeft(toolStr, 6)} ${padLeft(tokStr, 10)} ${padLeft(pct, 7)}  ${formatServerStatus(srv, a)}`,
    );
  }

  // Top heaviest individual tools
  const allTools = report.servers
    .filter((s) => s.enabled)
    .flatMap((s) => s.tools.map((t) => ({ server: s.name, tool: t })))
    .sort((x, y) => y.tool.tokens - x.tool.tokens)
    .slice(0, 6);

  if (allTools.length > 0) {
    lines.push('');
    lines.push(`${a.bold}Top Heaviest Tools${a.reset}`);
    for (const item of allTools) {
      const label = `${item.server}.${item.tool.name}`;
      lines.push(
        `  ${a.cyan}${padRight(label, 44)}${a.reset} ${padLeft(formatTokens(item.tool.tokens), 7)} tok ${a.dim}(desc ${item.tool.descriptionTokens} · schema ${item.tool.schemaTokens})${a.reset}`,
      );
    }
  }

  // Audit findings
  lines.push('');
  if (report.findings.length === 0) {
    lines.push(`${a.green}✓ No audit issues found.${a.reset}`);
  } else {
    lines.push(
      `${a.bold}Audit Findings (${report.findings.length})${a.reset}`,
    );
    for (const f of report.findings.slice(0, 12)) {
      const badge =
        f.severity === 'high'
          ? `${a.red}[HIGH]${a.reset}`
          : f.severity === 'medium'
            ? `${a.yellow}[MED] ${a.reset}`
            : `${a.gray}[LOW] ${a.reset}`;
      const loc = f.configPath ? ` ${a.dim}(${redactPath(f.configPath)})${a.reset}` : '';
      lines.push(`  ${badge} ${a.bold}${f.rule}${a.reset}  ${f.title}${loc}`);
      lines.push(`         ${a.dim}${f.detail}${a.reset}`);
    }
    if (report.findings.length > 12) {
      lines.push(
        `  ${a.dim}...and ${report.findings.length - 12} more finding(s). Use --json for full output.${a.reset}`,
      );
    }
  }

  if (report.mode === 'static' && report.summary.estimatedServers > 0) {
    lines.push('');
    lines.push(
      `${a.dim}Tip: Run "npx @k1yr5/mcpxray --live" to inspect exact tools/list schemas, or "--svg mcp-xray.svg" to export a shareable card.${a.reset}`,
    );
  }
  lines.push('');

  return lines.join('\n');
}
