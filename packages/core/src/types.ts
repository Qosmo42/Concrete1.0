export type McpClientKind =
  | 'vscode'
  | 'vscode-workspace'
  | 'cursor'
  | 'cursor-workspace'
  | 'claude-desktop'
  | 'claude-code'
  | 'claude-workspace'
  | 'windsurf'
  | 'antigravity'
  | 'gemini-cli'
  | 'custom';

export type McpTransport = 'stdio' | 'http' | 'sse' | 'unknown';

export type InspectionMode = 'live' | 'cached' | 'static-estimate';

export type ServerStatus = 'ok' | 'timeout' | 'error' | 'skipped' | 'disabled';

export type AuditSeverity = 'high' | 'medium' | 'low';

export type AuditRule =
  | 'secret-in-config'
  | 'heavy-server'
  | 'heavy-tool'
  | 'bloated-description'
  | 'duplicate-tool'
  | 'broken-command'
  | 'redundant-server';

export interface ConfigLocation {
  client: McpClientKind;
  label: string;
  path: string;
  schemaCacheRoot?: string;
}

export interface SecretHit {
  field: string;
  reason: string;
  maskedPreview: string;
}

export interface DiscoveredServer {
  id: string;
  name: string;
  client: McpClientKind;
  clientLabel: string;
  configPath: string;
  configKey: 'mcpServers' | 'servers';
  enabled: boolean;
  transport: McpTransport;
  command?: string;
  args: string[];
  url?: string;
  envKeys: string[];
  /** Stored only in memory during inspection; never serialized to reports. */
  rawEnv?: Record<string, string>;
  secretHits: SecretHit[];
  brokenPath?: string;
  cachedSchemaDir?: string;
}

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema?: unknown;
  tokens: number;
  descriptionTokens: number;
  schemaTokens: number;
  schemaBytes: number;
}

export interface InspectedServer extends Omit<DiscoveredServer, 'rawEnv'> {
  inspectionMode: InspectionMode;
  status: ServerStatus;
  errorMessage?: string;
  latencyMs?: number;
  tools: McpToolInfo[];
  resourcesCount: number;
  promptsCount: number;
  totalTokens: number;
  isEstimated: boolean;
}

export interface AuditFinding {
  id: string;
  severity: AuditSeverity;
  rule: AuditRule;
  title: string;
  detail: string;
  serverName?: string;
  client?: McpClientKind;
  configPath?: string;
  toolName?: string;
  tokens?: number;
}

export interface ReportSummary {
  totalConfigsFound: number;
  totalServers: number;
  enabledServers: number;
  disabledServers: number;
  totalTools: number;
  totalTokens: number;
  contextWindow: number;
  contextPercent: number;
  highFindings: number;
  mediumFindings: number;
  lowFindings: number;
  liveInspectedServers: number;
  cachedInspectedServers: number;
  estimatedServers: number;
}

export interface XRayReport {
  version: string;
  generatedAt: string;
  mode: 'static' | 'live' | 'demo';
  contextWindow: number;
  configsScanned: Array<{
    client: McpClientKind;
    label: string;
    path: string;
    serverCount: number;
    parseError?: string;
  }>;
  servers: InspectedServer[];
  findings: AuditFinding[];
  summary: ReportSummary;
}

export interface McpProfile {
  name: string;
  description?: string;
  createdAt: string;
  /** Map of absolute configPath -> list of disabled server names */
  disabledByConfig: Record<string, string[]>;
}

export interface DiscoveryOptions {
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  workspaceDirs?: string[];
  extraConfigPaths?: string[];
  onlyConfigPaths?: string[];
}
