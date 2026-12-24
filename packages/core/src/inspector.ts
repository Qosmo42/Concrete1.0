import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  discoverMcpConfigs,
  redactArgs,
  redactTextSecrets,
  redactUrl,
} from './discovery.js';
import { runDiagnostics } from './diagnostics.js';
import {
  estimateStaticServerTokens,
  measureToolTokens,
} from './tokenizer.js';
import type {
  DiscoveredServer,
  DiscoveryOptions,
  InspectedServer,
  McpToolInfo,
  ReportSummary,
  XRayReport,
} from './types.js';

export interface InspectOptions extends DiscoveryOptions {
  live?: boolean;
  timeoutMs?: number;
  contextWindow?: number;
  concurrency?: number;
  onProgress?: (server: DiscoveredServer, index: number, total: number) => void;
}

function sanitizeServerForReport(
  server: DiscoveredServer,
): Omit<DiscoveredServer, 'rawEnv'> {
  const { rawEnv: _omit, ...rest } = server;
  return {
    ...rest,
    args: redactArgs(rest.args),
    url: rest.url ? redactUrl(rest.url) : undefined,
  };
}

export function loadCachedToolsFromDir(dir: string): McpToolInfo[] {
  const tools: McpToolInfo[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return tools;
  }

  for (const file of entries) {
    if (!file.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<
        string,
        unknown
      >;
      const name =
        typeof parsed.name === 'string'
          ? parsed.name
          : file.replace(/\.json$/i, '');
      const description =
        typeof parsed.description === 'string' ? parsed.description : '';
      const inputSchema =
        parsed.inputSchema ?? parsed.parameters ?? parsed.schema ?? undefined;
      tools.push(measureToolTokens({ name, description, inputSchema }));
    } catch {
      // Ignore non-schema JSON files in cache directory
    }
  }

  return tools.sort((a, b) => b.tokens - a.tokens);
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

function extractJsonMessages(buffer: string): {
  messages: JsonRpcResponse[];
  remaining: string;
} {
  const messages: JsonRpcResponse[] = [];
  let rest = buffer;

  while (rest.length > 0) {
    // Support Content-Length framed messages if a server uses LSP-style framing
    const clMatch = /^Content-Length:\s*(\d+)\r?\n\r?\n/i.exec(rest);
    if (clMatch) {
      const length = Number.parseInt(clMatch[1], 10);
      const headerLen = clMatch[0].length;
      if (Buffer.byteLength(rest.slice(headerLen), 'utf8') < length) {
        break;
      }
      const payload = Buffer.from(rest.slice(headerLen), 'utf8')
        .subarray(0, length)
        .toString('utf8');
      rest = rest.slice(headerLen + payload.length);
      try {
        messages.push(JSON.parse(payload) as JsonRpcResponse);
      } catch {
        // Skip malformed frame
      }
      continue;
    }

    const nlIdx = rest.indexOf('\n');
    if (nlIdx === -1) {
      break;
    }
    const line = rest.slice(0, nlIdx).trim();
    rest = rest.slice(nlIdx + 1);
    if (!line || !line.startsWith('{')) {
      continue;
    }
    try {
      messages.push(JSON.parse(line) as JsonRpcResponse);
    } catch {
      // Non-JSON log line printed to stdout by an MCP server — ignore safely
    }
  }

  return { messages, remaining: rest };
}

export async function introspectStdioServer(
  server: DiscoveredServer,
  timeoutMs = 6000,
): Promise<{
  tools: McpToolInfo[];
  resourcesCount: number;
  promptsCount: number;
  latencyMs: number;
  status: 'ok' | 'timeout' | 'error';
  errorMessage?: string;
}> {
  const started = Date.now();
  if (!server.command) {
    return {
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      latencyMs: 0,
      status: 'error',
      errorMessage: 'Missing stdio command in configuration',
    };
  }

  const needsShell =
    process.platform === 'win32' &&
    (/^(?:npx|npm|pnpm|yarn|bunx|uvx)$/i.test(server.command) ||
      /\.(?:cmd|bat)$/i.test(server.command));

  return new Promise((resolvePromise) => {
    let settled = false;
    let stdoutBuf = '';
    let stderrTail = '';
    let initialized = false;
    let toolsDone = false;
    let resourcesCount = 0;
    let promptsCount = 0;
    let tools: McpToolInfo[] = [];

    const child = spawn(server.command!, server.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: needsShell,
      env: { ...process.env, ...(server.rawEnv ?? {}) },
      windowsHide: true,
    });

    const cleanup = () => {
      clearTimeout(timer);
      try {
        child.stdin.end();
      } catch {
        // ignore
      }
      try {
        child.kill();
      } catch {
        // ignore
      }
    };

    const finish = (
      status: 'ok' | 'timeout' | 'error',
      errorMessage?: string,
    ) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolvePromise({
        tools: tools.sort((a, b) => b.tokens - a.tokens),
        resourcesCount,
        promptsCount,
        latencyMs: Date.now() - started,
        status,
        errorMessage,
      });
    };

    const timer = setTimeout(() => {
      finish(
        toolsDone ? 'ok' : 'timeout',
        toolsDone ? undefined : `Timed out after ${timeoutMs}ms waiting for MCP response`,
      );
    }, timeoutMs);

    const send = (payload: Record<string, unknown>) => {
      if (child.stdin.writable) {
        child.stdin.write(`${JSON.stringify(payload)}\n`);
      }
    };

    child.stderr.on('data', (chunk: Buffer) => {
      stderrTail = `${stderrTail}${chunk.toString('utf8')}`.slice(-400);
    });

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const { messages, remaining } = extractJsonMessages(stdoutBuf);
      stdoutBuf = remaining;

      for (const msg of messages) {
        if (msg.id === 1 && !initialized) {
          if (msg.error) {
            finish('error', msg.error.message ?? 'MCP initialize failed');
            return;
          }
          initialized = true;
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
        } else if (msg.id === 2) {
          if (msg.error) {
            finish('error', msg.error.message ?? 'tools/list failed');
            return;
          }
          const rawTools = Array.isArray(msg.result?.tools)
            ? (msg.result?.tools as Array<Record<string, unknown>>)
            : [];
          tools = rawTools
            .filter((t) => typeof t?.name === 'string')
            .map((t) =>
              measureToolTokens({
                name: String(t.name),
                description:
                  typeof t.description === 'string' ? t.description : '',
                inputSchema: t.inputSchema,
              }),
            );
          toolsDone = true;
          send({ jsonrpc: '2.0', id: 3, method: 'resources/list', params: {} });
          send({ jsonrpc: '2.0', id: 4, method: 'prompts/list', params: {} });
          // Wait briefly for optional resources/prompts, then finish cleanly
          setTimeout(() => finish('ok'), 250);
        } else if (msg.id === 3 && Array.isArray(msg.result?.resources)) {
          resourcesCount = msg.result.resources.length;
        } else if (msg.id === 4 && Array.isArray(msg.result?.prompts)) {
          promptsCount = msg.result.prompts.length;
        }
      }
    });

    child.on('error', (err) => {
      finish('error', err.message);
    });

    child.on('exit', (code) => {
      if (!settled) {
        if (toolsDone) {
          finish('ok');
        } else {
          finish(
            'error',
            stderrTail.trim() || `Process exited with code ${code ?? 'unknown'} before tools/list`,
          );
        }
      }
    });

    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'mcpxray', version: '0.1.0' },
      },
    });
  });
}

async function introspectHttpServer(
  server: DiscoveredServer,
  timeoutMs = 6000,
): Promise<{
  tools: McpToolInfo[];
  resourcesCount: number;
  promptsCount: number;
  latencyMs: number;
  status: 'ok' | 'timeout' | 'error';
  errorMessage?: string;
}> {
  const started = Date.now();
  if (!server.url) {
    return {
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      latencyMs: 0,
      status: 'error',
      errorMessage: 'Missing HTTP URL',
    };
  }

  try {
    const initRes = await fetch(server.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'mcpxray', version: '0.1.0' },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!initRes.ok) {
      return {
        tools: [],
        resourcesCount: 0,
        promptsCount: 0,
        latencyMs: Date.now() - started,
        status: 'error',
        errorMessage: `HTTP ${initRes.status} from endpoint (auth or SSE session may be required)`,
      };
    }

    const sessionId = initRes.headers.get('mcp-session-id');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (sessionId) headers['mcp-session-id'] = sessionId;

    const listRes = await fetch(server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await listRes.text();
    const jsonLine =
      text
        .split(/\r?\n/)
        .map((l) => l.replace(/^data:\s*/, '').trim())
        .find((l) => l.startsWith('{') && l.includes('"tools"')) ?? text;

    const parsed = JSON.parse(jsonLine) as JsonRpcResponse;
    const rawTools = Array.isArray(parsed.result?.tools)
      ? (parsed.result.tools as Array<Record<string, unknown>>)
      : [];
    const tools = rawTools
      .filter((t) => typeof t?.name === 'string')
      .map((t) =>
        measureToolTokens({
          name: String(t.name),
          description: typeof t.description === 'string' ? t.description : '',
          inputSchema: t.inputSchema,
        }),
      )
      .sort((a, b) => b.tokens - a.tokens);

    return {
      tools,
      resourcesCount: 0,
      promptsCount: 0,
      latencyMs: Date.now() - started,
      status: 'ok',
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      latencyMs: Date.now() - started,
      status: isTimeout ? 'timeout' : 'error',
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function inspectSingleServer(
  server: DiscoveredServer,
  options: { live?: boolean; timeoutMs?: number } = {},
): Promise<InspectedServer> {
  const base = sanitizeServerForReport(server);

  if (!server.enabled) {
    return {
      ...base,
      inspectionMode: 'static-estimate',
      status: 'disabled',
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: 0,
      isEstimated: true,
    };
  }

  // Always prefer safe cached tool schemas if available and not forcing live
  if (server.cachedSchemaDir && !options.live) {
    const cachedTools = loadCachedToolsFromDir(server.cachedSchemaDir);
    if (cachedTools.length > 0) {
      return {
        ...base,
        inspectionMode: 'cached',
        status: 'ok',
        tools: cachedTools,
        resourcesCount: 0,
        promptsCount: 0,
        totalTokens: cachedTools.reduce((sum, t) => sum + t.tokens, 0),
        isEstimated: false,
      };
    }
  }

  if (options.live) {
    const timeoutMs = options.timeoutMs ?? 6000;
    const res =
      server.transport === 'stdio'
        ? await introspectStdioServer(server, timeoutMs)
        : server.transport === 'http' || server.transport === 'sse'
          ? await introspectHttpServer(server, timeoutMs)
          : {
              tools: [],
              resourcesCount: 0,
              promptsCount: 0,
              latencyMs: 0,
              status: 'error' as const,
              errorMessage: 'Unsupported transport',
            };

    if (res.status === 'ok') {
      return {
        ...base,
        inspectionMode: 'live',
        status: 'ok',
        latencyMs: res.latencyMs,
        tools: res.tools,
        resourcesCount: res.resourcesCount,
        promptsCount: res.promptsCount,
        totalTokens: res.tools.reduce((sum, t) => sum + t.tokens, 0),
        isEstimated: false,
      };
    }

    // Fallback to cached schemas if live failed
    if (server.cachedSchemaDir) {
      const cachedTools = loadCachedToolsFromDir(server.cachedSchemaDir);
      if (cachedTools.length > 0) {
        return {
          ...base,
          inspectionMode: 'cached',
          status: 'ok',
          latencyMs: res.latencyMs,
          errorMessage: redactTextSecrets(
            `Live failed (${res.errorMessage ?? 'unknown error'}); used local cached schemas`,
          ),
          tools: cachedTools,
          resourcesCount: 0,
          promptsCount: 0,
          totalTokens: cachedTools.reduce((sum, t) => sum + t.tokens, 0),
          isEstimated: false,
        };
      }
    }

    return {
      ...base,
      inspectionMode: 'static-estimate',
      status: res.status,
      latencyMs: res.latencyMs,
      errorMessage: res.errorMessage ? redactTextSecrets(res.errorMessage) : undefined,
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: estimateStaticServerTokens(server),
      isEstimated: true,
    };
  }

  return {
    ...base,
    inspectionMode: 'static-estimate',
    status: 'skipped',
    tools: [],
    resourcesCount: 0,
    promptsCount: 0,
    totalTokens: estimateStaticServerTokens(server),
    isEstimated: true,
  };
}

export function buildSummary(
  configsFound: number,
  servers: InspectedServer[],
  findings: XRayReport['findings'],
  contextWindow: number,
): ReportSummary {
  const enabledServers = servers.filter((s) => s.enabled);
  const totalTokens = enabledServers.reduce((acc, s) => acc + s.totalTokens, 0);
  const totalTools = enabledServers.reduce((acc, s) => acc + s.tools.length, 0);

  return {
    totalConfigsFound: configsFound,
    totalServers: servers.length,
    enabledServers: enabledServers.length,
    disabledServers: servers.length - enabledServers.length,
    totalTools,
    totalTokens,
    contextWindow,
    contextPercent:
      contextWindow > 0 ? Number(((totalTokens / contextWindow) * 100).toFixed(2)) : 0,
    highFindings: findings.filter((f) => f.severity === 'high').length,
    mediumFindings: findings.filter((f) => f.severity === 'medium').length,
    lowFindings: findings.filter((f) => f.severity === 'low').length,
    liveInspectedServers: enabledServers.filter((s) => s.inspectionMode === 'live')
      .length,
    cachedInspectedServers: enabledServers.filter(
      (s) => s.inspectionMode === 'cached',
    ).length,
    estimatedServers: enabledServers.filter(
      (s) => s.inspectionMode === 'static-estimate',
    ).length,
  };
}

export async function runXRay(options: InspectOptions = {}): Promise<XRayReport> {
  const contextWindow = options.contextWindow ?? 200_000;
  const discovery = discoverMcpConfigs(options);
  const servers: InspectedServer[] = new Array(discovery.servers.length);
  const concurrency = Math.max(1, options.concurrency ?? 3);

  let cursor = 0;
  const worker = async () => {
    while (cursor < discovery.servers.length) {
      const idx = cursor++;
      const srv = discovery.servers[idx];
      options.onProgress?.(srv, idx + 1, discovery.servers.length);
      servers[idx] = await inspectSingleServer(srv, {
        live: options.live,
        timeoutMs: options.timeoutMs,
      });
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, discovery.servers.length || 1) }, worker),
  );

  // Sort enabled servers heaviest-first, then disabled servers alphabetically
  servers.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    if (b.totalTokens !== a.totalTokens) return b.totalTokens - a.totalTokens;
    return a.name.localeCompare(b.name);
  });

  const findings = runDiagnostics(servers, contextWindow);
  const summary = buildSummary(
    discovery.configsScanned.length,
    servers,
    findings,
    contextWindow,
  );

  return {
    version: '0.1.1',
    generatedAt: new Date().toISOString(),
    mode: options.live ? 'live' : 'static',
    contextWindow,
    configsScanned: discovery.configsScanned,
    servers,
    findings,
    summary,
  };
}
