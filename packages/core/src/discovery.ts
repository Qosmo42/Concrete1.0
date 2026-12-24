import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path';
import type {
  ConfigLocation,
  DiscoveredServer,
  DiscoveryOptions,
  McpClientKind,
  McpTransport,
  SecretHit,
} from './types.js';

/**
 * Strip single-line (//) and block (/* *\/) comments plus trailing commas from JSONC
 * without corrupting URLs or comment-like sequences inside string literals.
 */
export function stripJsonComments(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inLineComment) {
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      } else if (ch === '\n') {
        out += '\n';
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }

    out += ch;
  }

  // Remove trailing commas before closing object/array brackets (outside strings)
  return removeTrailingCommas(out);
}

function removeTrailingCommas(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j += 1;
      if (input[j] === '}' || input[j] === ']') {
        continue;
      }
    }
    out += ch;
  }
  return out;
}

export function parseJsonc(raw: string): unknown {
  const cleaned = stripJsonComments(raw.replace(/^\uFEFF/, ''));
  return JSON.parse(cleaned);
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 8) {
    return '****';
  }
  const head = trimmed.slice(0, 4);
  const tail = trimmed.slice(-4);
  return `${head}****${tail}`;
}

const PLACEHOLDER_PATTERNS = [
  /^\$\{.*\}$/,
  /^\$[A-Z0-9_]+$/,
  /^<[^>]+>$/,
  /^your[_-]?/i,
  /^replace[_-]?/i,
  /^example/i,
  /^changeme/i,
  /^dummy/i,
  /^test$/i,
  /^xxx+$/i,
];

const KNOWN_SECRET_VALUE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /^sk-ant-[A-Za-z0-9_-]{16,}/, reason: 'Anthropic API key' },
  { pattern: /^sk-(?:proj-)?[A-Za-z0-9_-]{20,}/, reason: 'OpenAI-style API key' },
  { pattern: /^gh[pousr]_[A-Za-z0-9]{20,}/, reason: 'GitHub personal access token' },
  { pattern: /^github_pat_[A-Za-z0-9_]{20,}/, reason: 'GitHub fine-grained token' },
  { pattern: /^xox[baprs]-[A-Za-z0-9-]{10,}/, reason: 'Slack token' },
  { pattern: /^AIza[0-9A-Za-z_-]{25,}/, reason: 'Google API key' },
  { pattern: /^AKIA[0-9A-Z]{16}/, reason: 'AWS access key' },
  { pattern: /^glpat-[A-Za-z0-9_-]{15,}/, reason: 'GitLab token' },
  { pattern: /^Bearer\s+[A-Za-z0-9._-]{16,}/i, reason: 'Bearer token' },
  {
    pattern: /^(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:[^@\s]{4,}@/i,
    reason: 'Database URI with embedded password',
  },
];

const SENSITIVE_KEY_PATTERN = /(?:api[_-]?key|apikey|token|secret|password|passwd|auth|credential|private[_-]?key)/i;
const SENSITIVE_QUERY_PARAM_PATTERN = /^(?:api[_-]?key|apikey|token|access[_-]?token|refresh[_-]?token|auth|key|secret|password|passwd|sig|signature|credential)$/i;

function isPlaceholder(val: string): boolean {
  const trimmed = val.trim();
  return !trimmed || PLACEHOLDER_PATTERNS.some((p) => p.test(trimmed));
}

function matchKnownSecret(val: string): string | undefined {
  const trimmed = val.trim();
  for (const rule of KNOWN_SECRET_VALUE_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      return rule.reason;
    }
  }
  return undefined;
}

export function redactUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return rawUrl;

  try {
    const parsed = new URL(trimmed);
    let mutated = false;

    if (parsed.password && !isPlaceholder(parsed.password)) {
      parsed.password = '****';
      mutated = true;
    }

    for (const [k, v] of [...parsed.searchParams.entries()]) {
      if (isPlaceholder(v)) continue;
      if (SENSITIVE_QUERY_PARAM_PATTERN.test(k) || matchKnownSecret(v)) {
        parsed.searchParams.set(k, maskSecret(v));
        mutated = true;
      }
    }

    if (!mutated) {
      return rawUrl;
    }
    return parsed.toString().replace(/%2A/gi, '*');
  } catch {
    // Fallback regex redaction for malformed URLs or custom schemes
    return rawUrl
      .replace(/(:\/\/[^:\s/@]+:)([^@\s/]+)(@)/g, '$1****$3')
      .replace(
        /([?&](?:api[_-]?key|apikey|token|access[_-]?token|auth|key|secret|password|passwd|sig|signature)=)([^&#\s]+)/gi,
        (_, prefix: string, val: string) =>
          isPlaceholder(val) ? `${prefix}${val}` : `${prefix}${maskSecret(val)}`,
      );
  }
}

export function redactArgs(args: string[]): string[] {
  const out: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (typeof arg !== 'string') {
      out.push(arg);
      continue;
    }

    const eqIdx = arg.indexOf('=');
    if (eqIdx > 0) {
      const k = arg.slice(0, eqIdx);
      const v = arg.slice(eqIdx + 1);
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
        out.push(`${k}=${redactUrl(v)}`);
      } else if (
        !isPlaceholder(v) &&
        (matchKnownSecret(v) || (SENSITIVE_KEY_PATTERN.test(k) && v.trim().length >= 8))
      ) {
        out.push(`${k}=${maskSecret(v)}`);
      } else {
        out.push(arg);
      }
      continue;
    }

    // Two-token flag form: e.g. ["--api-key", "secret_value"]
    if (arg.startsWith('-') && SENSITIVE_KEY_PATTERN.test(arg) && i + 1 < args.length) {
      const nextVal = args[i + 1];
      out.push(arg);
      if (typeof nextVal === 'string' && !nextVal.startsWith('-') && !isPlaceholder(nextVal)) {
        out.push(
          /^[a-z][a-z0-9+.-]*:\/\//i.test(nextVal)
            ? redactUrl(nextVal)
            : maskSecret(nextVal),
        );
        i += 1;
      }
      continue;
    }

    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(arg.trim())) {
      out.push(redactUrl(arg));
      continue;
    }

    if (!isPlaceholder(arg) && matchKnownSecret(arg)) {
      out.push(maskSecret(arg));
      continue;
    }

    out.push(arg);
  }

  return out;
}

export function redactTextSecrets(text: string): string {
  if (!text) return text;
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, (m) => redactUrl(m))
    .replace(
      /\b(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{25,}|AKIA[0-9A-Z]{16}|glpat-[A-Za-z0-9_-]{15,})\b/g,
      (m) => maskSecret(m),
    );
}

function detectSecretsInUrl(rawUrl: string, fieldPrefix: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const trimmed = rawUrl.trim();
  if (!trimmed) return hits;

  const dbReason = matchKnownSecret(trimmed);
  if (dbReason) {
    hits.push({
      field: fieldPrefix,
      reason: dbReason,
      maskedPreview: redactUrl(trimmed),
    });
    return hits;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.password && !isPlaceholder(parsed.password)) {
      hits.push({
        field: `${fieldPrefix} (userinfo)`,
        reason: 'URL with embedded password',
        maskedPreview: maskSecret(parsed.password),
      });
    }
    for (const [k, v] of parsed.searchParams.entries()) {
      if (isPlaceholder(v)) continue;
      const known = matchKnownSecret(v);
      if (known) {
        hits.push({
          field: `${fieldPrefix}?${k}`,
          reason: known,
          maskedPreview: maskSecret(v),
        });
      } else if (SENSITIVE_QUERY_PARAM_PATTERN.test(k) && v.trim().length >= 8) {
        hits.push({
          field: `${fieldPrefix}?${k}`,
          reason: 'Sensitive query parameter in URL',
          maskedPreview: maskSecret(v),
        });
      }
    }
  } catch {
    // Ignore unparseable URLs
  }
  return hits;
}

export function detectSecretsInServerConfig(
  env: Record<string, string> | undefined,
  args: string[],
  headers?: Record<string, string>,
  url?: string,
): SecretHit[] {
  const hits: SecretHit[] = [];

  const checkPair = (field: string, key: string, rawVal: unknown) => {
    if (typeof rawVal !== 'string') return;
    const val = rawVal.trim();
    if (isPlaceholder(val)) return;

    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(val)) {
      const urlHits = detectSecretsInUrl(val, field);
      if (urlHits.length > 0) {
        hits.push(...urlHits);
        return;
      }
    }

    const known = matchKnownSecret(val);
    if (known) {
      hits.push({
        field,
        reason: known,
        maskedPreview: maskSecret(val),
      });
      return;
    }

    if (SENSITIVE_KEY_PATTERN.test(key) && val.length >= 12 && !/\s/.test(val)) {
      hits.push({
        field,
        reason: 'Hardcoded secret-like value',
        maskedPreview: maskSecret(val),
      });
    }
  };

  if (env) {
    for (const [k, v] of Object.entries(env)) {
      checkPair(`env.${k}`, k, v);
    }
  }

  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      checkPair(`headers.${k}`, k, v);
    }
  }

  if (url) {
    hits.push(...detectSecretsInUrl(url, 'url'));
  }

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (typeof arg !== 'string') continue;
    const eqIdx = arg.indexOf('=');
    if (eqIdx > 0) {
      const k = arg.slice(0, eqIdx);
      const v = arg.slice(eqIdx + 1);
      checkPair(`args[${i}]`, k, v);
    } else if (arg.startsWith('-') && SENSITIVE_KEY_PATTERN.test(arg) && i + 1 < args.length) {
      const nextVal = args[i + 1];
      if (typeof nextVal === 'string' && !nextVal.startsWith('-')) {
        checkPair(`args[${i + 1}]`, arg, nextVal);
        i += 1;
      }
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(arg.trim())) {
      hits.push(...detectSecretsInUrl(arg, `args[${i}]`));
    } else {
      const known = matchKnownSecret(arg);
      if (known) {
        hits.push({
          field: `args[${i}]`,
          reason: known,
          maskedPreview: maskSecret(arg),
        });
      }
    }
  }

  return hits;
}

export function redactPath(filePath: string, homeDir = homedir()): string {
  if (!filePath) return filePath;
  const normFile = normalize(filePath);
  const normHome = normalize(homeDir);
  if (
    normFile.toLowerCase().startsWith(normHome.toLowerCase()) &&
    (normFile.length === normHome.length ||
      normFile[normHome.length] === '/' ||
      normFile[normHome.length] === '\\')
  ) {
    return `~${normFile.slice(normHome.length).replace(/\\/g, '/')}`;
  }
  return normFile.replace(/\\/g, '/');
}

export function getDefaultConfigLocations(
  options: DiscoveryOptions = {},
): ConfigLocation[] {
  const home = options.homeDir ?? homedir();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;

  if (options.onlyConfigPaths && options.onlyConfigPaths.length > 0) {
    return options.onlyConfigPaths.map((p) => ({
      client: 'custom' as McpClientKind,
      label: 'Custom Config',
      path: resolve(p),
    }));
  }

  const locations: ConfigLocation[] = [];

  if (platform === 'win32') {
    const appData = env.APPDATA ?? join(home, 'AppData', 'Roaming');
    locations.push(
      {
        client: 'vscode',
        label: 'VS Code (User)',
        path: join(appData, 'Code', 'User', 'mcp.json'),
      },
      {
        client: 'claude-desktop',
        label: 'Claude Desktop',
        path: join(appData, 'Claude', 'claude_desktop_config.json'),
      },
    );
  } else if (platform === 'darwin') {
    locations.push(
      {
        client: 'vscode',
        label: 'VS Code (User)',
        path: join(home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json'),
      },
      {
        client: 'claude-desktop',
        label: 'Claude Desktop',
        path: join(
          home,
          'Library',
          'Application Support',
          'Claude',
          'claude_desktop_config.json',
        ),
      },
    );
  } else {
    const xdgConfig = env.XDG_CONFIG_HOME ?? join(home, '.config');
    locations.push(
      {
        client: 'vscode',
        label: 'VS Code (User)',
        path: join(xdgConfig, 'Code', 'User', 'mcp.json'),
      },
      {
        client: 'claude-desktop',
        label: 'Claude Desktop',
        path: join(xdgConfig, 'Claude', 'claude_desktop_config.json'),
      },
    );
  }

  locations.push(
    {
      client: 'cursor',
      label: 'Cursor (Global)',
      path: join(home, '.cursor', 'mcp.json'),
    },
    {
      client: 'claude-code',
      label: 'Claude Code',
      path: join(home, '.claude.json'),
    },
    {
      client: 'windsurf',
      label: 'Windsurf',
      path: join(home, '.codeium', 'windsurf', 'mcp_config.json'),
    },
    {
      client: 'antigravity',
      label: 'Antigravity',
      path: join(home, '.gemini', 'antigravity', 'mcp_config.json'),
      schemaCacheRoot: join(home, '.gemini', 'antigravity', 'mcp'),
    },
    {
      client: 'gemini-cli',
      label: 'Gemini CLI',
      path: join(home, '.gemini', 'settings.json'),
    },
  );

  for (const ws of options.workspaceDirs ?? []) {
    locations.push(
      {
        client: 'vscode-workspace',
        label: 'VS Code (Workspace)',
        path: join(ws, '.vscode', 'mcp.json'),
      },
      {
        client: 'cursor-workspace',
        label: 'Cursor (Workspace)',
        path: join(ws, '.cursor', 'mcp.json'),
      },
      {
        client: 'claude-workspace',
        label: 'Project .mcp.json',
        path: join(ws, '.mcp.json'),
      },
    );
  }

  for (const extra of options.extraConfigPaths ?? []) {
    if (extra.trim()) {
      locations.push({
        client: 'custom',
        label: 'Custom Config',
        path: resolve(extra.trim()),
      });
    }
  }

  // Deduplicate by normalized path
  const seen = new Set<string>();
  return locations.filter((loc) => {
    const key = normalize(loc.path).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function detectBrokenLocalPath(
  command: string | undefined,
  args: string[],
  configPath: string,
): string | undefined {
  const baseDir = dirname(configPath);
  if (command && (isAbsolute(command) || command.startsWith('./') || command.startsWith('../'))) {
    const target = isAbsolute(command) ? command : resolve(baseDir, command);
    if (!existsSync(target)) {
      return command;
    }
  }

  for (const arg of args) {
    if (
      typeof arg === 'string' &&
      !arg.startsWith('-') &&
      /\.(?:js|cjs|mjs|ts|py|exe|sh|bat|cmd)$/i.test(arg) &&
      (isAbsolute(arg) || arg.startsWith('./') || arg.startsWith('../'))
    ) {
      const target = isAbsolute(arg) ? arg : resolve(baseDir, arg);
      if (!existsSync(target)) {
        return arg;
      }
    }
  }
  return undefined;
}

function resolveTransport(entry: Record<string, unknown>): McpTransport {
  const rawType = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
  if (rawType === 'sse') return 'sse';
  if (rawType === 'http' || rawType === 'streamable-http' || rawType === 'streamablehttp') {
    return 'http';
  }
  if (rawType === 'stdio') return 'stdio';
  if (typeof entry.url === 'string' || typeof entry.serverUrl === 'string') {
    const u = String(entry.url ?? entry.serverUrl);
    return /\/sse\b/i.test(u) ? 'sse' : 'http';
  }
  if (typeof entry.command === 'string') return 'stdio';
  return 'unknown';
}

function findCachedSchemaDir(
  schemaCacheRoot: string | undefined,
  serverName: string,
): string | undefined {
  if (!schemaCacheRoot || !existsSync(schemaCacheRoot)) return undefined;
  const direct = join(schemaCacheRoot, serverName);
  if (existsSync(direct) && statSync(direct).isDirectory()) {
    return direct;
  }
  try {
    const entries = readdirSync(schemaCacheRoot);
    const match = entries.find(
      (e) => e.toLowerCase() === serverName.toLowerCase(),
    );
    if (match) {
      const full = join(schemaCacheRoot, match);
      if (statSync(full).isDirectory()) return full;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractServersFromMap(
  map: unknown,
  loc: ConfigLocation,
  configKey: 'mcpServers' | 'servers',
  defaultEnabled: boolean,
): DiscoveredServer[] {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    return [];
  }

  const results: DiscoveredServer[] = [];
  for (const [name, rawEntry] of Object.entries(map as Record<string, unknown>)) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      continue;
    }
    const entry = rawEntry as Record<string, unknown>;
    const command = typeof entry.command === 'string' ? entry.command : undefined;
    const args = Array.isArray(entry.args)
      ? entry.args.filter((a): a is string => typeof a === 'string')
      : [];
    const url =
      typeof entry.url === 'string'
        ? entry.url
        : typeof entry.serverUrl === 'string'
          ? entry.serverUrl
          : undefined;
    const rawEnv: Record<string, string> | undefined =
      entry.env && typeof entry.env === 'object' && !Array.isArray(entry.env)
        ? Object.fromEntries(
            Object.entries(entry.env as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [k, v as string]),
          )
        : undefined;
    const headers: Record<string, string> | undefined =
      entry.headers && typeof entry.headers === 'object' && !Array.isArray(entry.headers)
        ? Object.fromEntries(
            Object.entries(entry.headers as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [k, v as string]),
          )
        : undefined;

    const explicitlyDisabled =
      entry.disabled === true || entry.enabled === false;
    const enabled = defaultEnabled && !explicitlyDisabled;

    results.push({
      id: `${loc.client}:${name}:${normalize(loc.path)}`,
      name,
      client: loc.client,
      clientLabel: loc.label,
      configPath: loc.path,
      configKey,
      enabled,
      transport: resolveTransport(entry),
      command,
      args,
      url,
      envKeys: rawEnv ? Object.keys(rawEnv) : [],
      rawEnv,
      secretHits: detectSecretsInServerConfig(rawEnv, args, headers, url),
      brokenPath: detectBrokenLocalPath(command, args, loc.path),
      cachedSchemaDir: findCachedSchemaDir(loc.schemaCacheRoot, name),
    });
  }
  return results;
}

export interface DiscoveryResult {
  configsScanned: Array<{
    client: McpClientKind;
    label: string;
    path: string;
    serverCount: number;
    parseError?: string;
  }>;
  servers: DiscoveredServer[];
}

export function discoverMcpConfigs(
  options: DiscoveryOptions = {},
): DiscoveryResult {
  const locations = getDefaultConfigLocations(options);
  const configsScanned: DiscoveryResult['configsScanned'] = [];
  const servers: DiscoveredServer[] = [];

  for (const loc of locations) {
    if (!existsSync(loc.path)) {
      continue;
    }

    try {
      const raw = readFileSync(loc.path, 'utf8');
      const parsed = parseJsonc(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        configsScanned.push({
          client: loc.client,
          label: loc.label,
          path: loc.path,
          serverCount: 0,
        });
        continue;
      }

      const root = parsed as Record<string, unknown>;
      const foundInFile: DiscoveredServer[] = [];

      if (root.mcpServers) {
        foundInFile.push(
          ...extractServersFromMap(root.mcpServers, loc, 'mcpServers', true),
        );
      }
      if (root.servers) {
        foundInFile.push(
          ...extractServersFromMap(root.servers, loc, 'servers', true),
        );
      }
      if (root._disabled_mcpServers) {
        foundInFile.push(
          ...extractServersFromMap(
            root._disabled_mcpServers,
            loc,
            'mcpServers',
            false,
          ),
        );
      }
      if (root._disabled_servers) {
        foundInFile.push(
          ...extractServersFromMap(
            root._disabled_servers,
            loc,
            'servers',
            false,
          ),
        );
      }

      // Claude Code ~/.claude.json also stores per-project mcpServers under `projects`
      if (
        loc.client === 'claude-code' &&
        root.projects &&
        typeof root.projects === 'object' &&
        !Array.isArray(root.projects)
      ) {
        for (const [projPath, projConfig] of Object.entries(
          root.projects as Record<string, unknown>,
        )) {
          if (
            projConfig &&
            typeof projConfig === 'object' &&
            !Array.isArray(projConfig) &&
            (projConfig as Record<string, unknown>).mcpServers
          ) {
            const projServers = extractServersFromMap(
              (projConfig as Record<string, unknown>).mcpServers,
              {
                ...loc,
                label: `Claude Code (${projPath.split(/[\\/]/).pop() ?? 'project'})`,
              },
              'mcpServers',
              true,
            );
            foundInFile.push(...projServers);
          }
        }
      }

      configsScanned.push({
        client: loc.client,
        label: loc.label,
        path: loc.path,
        serverCount: foundInFile.length,
      });
      servers.push(...foundInFile);
    } catch (err) {
      configsScanned.push({
        client: loc.client,
        label: loc.label,
        path: loc.path,
        serverCount: 0,
        parseError: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { configsScanned, servers };
}
