import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createDemoReport,
  redactReportForExport,
  renderMarkdownReport,
  renderSvgBudgetCard,
  runXRay,
} from '@mcpxray/core';
import { renderTerminalReport } from './render.js';

export interface CliArgs {
  live: boolean;
  demo: boolean;
  json: boolean;
  markdown: boolean;
  noColor: boolean;
  help: boolean;
  version: boolean;
  contextWindow: number;
  timeoutMs: number;
  svgPath?: string;
  configPaths: string[];
  cwd: string;
}

export function parseContextSize(raw: string): number {
  const cleaned = raw.trim().toLowerCase().replace(/_/g, '');
  if (/^\d+(?:\.\d+)?m$/.test(cleaned)) {
    return Math.round(Number.parseFloat(cleaned) * 1_000_000);
  }
  if (/^\d+(?:\.\d+)?k$/.test(cleaned)) {
    return Math.round(Number.parseFloat(cleaned) * 1_000);
  }
  const n = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid --context value: "${raw}". Use e.g. 128k, 200k, or 1m.`);
  }
  return n;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    live: false,
    demo: false,
    json: false,
    markdown: false,
    noColor: Boolean(process.env.NO_COLOR),
    help: false,
    version: false,
    contextWindow: 200_000,
    timeoutMs: 6_000,
    configPaths: [],
    cwd: process.cwd(),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    switch (token) {
      case '--live':
      case '-l':
        args.live = true;
        break;
      case '--demo':
        args.demo = true;
        break;
      case '--json':
        args.json = true;
        break;
      case '--markdown':
      case '--md':
        args.markdown = true;
        break;
      case '--no-color':
        args.noColor = true;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--version':
      case '-v':
        args.version = true;
        break;
      case '--context':
      case '-c': {
        const next = argv[++i];
        if (!next) throw new Error('Missing value for --context');
        args.contextWindow = parseContextSize(next);
        break;
      }
      case '--timeout': {
        const next = argv[++i];
        if (!next) throw new Error('Missing value for --timeout');
        const ms = Number.parseInt(next, 10);
        if (!Number.isFinite(ms) || ms < 200) {
          throw new Error(`Invalid --timeout value: "${next}"`);
        }
        args.timeoutMs = ms;
        break;
      }
      case '--svg': {
        const next = argv[++i];
        if (!next) throw new Error('Missing output path for --svg');
        args.svgPath = next;
        break;
      }
      case '--config': {
        const next = argv[++i];
        if (!next) throw new Error('Missing file path for --config');
        args.configPaths.push(next);
        break;
      }
      case '--cwd': {
        const next = argv[++i];
        if (!next) throw new Error('Missing directory path for --cwd');
        args.cwd = resolve(next);
        break;
      }
      default:
        if (token.startsWith('-')) {
          throw new Error(`Unknown option: ${token}. Run "mcpxray --help" for usage.`);
        }
        args.configPaths.push(token);
        break;
    }
  }

  return args;
}

const HELP_TEXT = `
MCPXray v0.1.1 — See which MCP servers silently eat your context window.

Usage:
  mcpxray [options]

Options:
  -l, --live            Connect to configured MCP servers locally via JSON-RPC tools/list
      --config <path>   Inspect a specific MCP config file (repeatable)
      --cwd <dir>       Workspace folder to scan for .vscode/mcp.json, .cursor/mcp.json, .mcp.json
  -c, --context <size>  Target context window: 128k, 200k (default), 1m
      --timeout <ms>    Per-server timeout for --live mode (default: 6000)
      --json            Output full machine-readable JSON report
      --markdown        Output Markdown summary table
      --svg <file>      Export a redacted dark-mode SVG Context Budget Card
      --demo            Preview with a built-in realistic sample dataset
      --no-color        Disable ANSI terminal colors
  -v, --version         Print version
  -h, --help            Show this help message
`.trim();

export async function runCli(argv: string[]): Promise<number> {
  let parsed: CliArgs;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }

  if (parsed.help) {
    process.stdout.write(`${HELP_TEXT}\n`);
    return 0;
  }

  if (parsed.version) {
    process.stdout.write('0.1.1\n');
    return 0;
  }

  const report = parsed.demo
    ? createDemoReport(parsed.contextWindow)
    : await runXRay({
        live: parsed.live,
        timeoutMs: parsed.timeoutMs,
        contextWindow: parsed.contextWindow,
        workspaceDirs: [parsed.cwd],
        onlyConfigPaths:
          parsed.configPaths.length > 0 ? parsed.configPaths : undefined,
        onProgress:
          parsed.live && !parsed.json && process.stderr.isTTY
            ? (srv, i, total) => {
                process.stderr.write(
                  `\rInspecting MCP servers (${i}/${total}): ${srv.name.padEnd(28)}`,
                );
              }
            : undefined,
      });

  if (parsed.live && !parsed.json && process.stderr.isTTY) {
    process.stderr.write('\r' + ' '.repeat(70) + '\r');
  }

  if (parsed.svgPath) {
    const outPath = resolve(parsed.svgPath);
    writeFileSync(outPath, renderSvgBudgetCard(report), 'utf8');
    if (!parsed.json) {
      process.stderr.write(`Wrote redacted SVG card to ${outPath}\n`);
    }
  }

  if (parsed.json) {
    process.stdout.write(
      `${JSON.stringify(redactReportForExport(report), null, 2)}\n`,
    );
  } else if (parsed.markdown) {
    process.stdout.write(renderMarkdownReport(report));
  } else {
    const useColor = !parsed.noColor && Boolean(process.stdout.isTTY);
    process.stdout.write(renderTerminalReport(report, { color: useColor }));
  }

  return 0;
}

// Execute only when run directly as a script
const isMain =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isMain) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
