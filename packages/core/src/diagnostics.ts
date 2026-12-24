import type { AuditFinding, InspectedServer } from './types.js';
import { formatTokens } from './tokenizer.js';

export interface DiagnosticThresholds {
  heavyServerTokens: number;
  heavyServerPercent: number;
  heavyToolTokens: number;
  bloatedDescriptionTokens: number;
}

export const DEFAULT_THRESHOLDS: DiagnosticThresholds = {
  heavyServerTokens: 5_000,
  heavyServerPercent: 4,
  heavyToolTokens: 800,
  bloatedDescriptionTokens: 300,
};

export function runDiagnostics(
  servers: InspectedServer[],
  contextWindow: number,
  thresholds: DiagnosticThresholds = DEFAULT_THRESHOLDS,
): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const enabledServers = servers.filter((s) => s.enabled);

  // 1. Secret leaks in plaintext config (check even disabled servers — still in file!)
  for (const server of servers) {
    for (const hit of server.secretHits) {
      findings.push({
        id: nextId('secret'),
        severity: 'high',
        rule: 'secret-in-config',
        title: `Plaintext secret in ${server.name} (${hit.field})`,
        detail: `${hit.reason} detected (${hit.maskedPreview}). Prefer referencing an environment variable instead of storing credentials directly in config JSON.`,
        serverName: server.name,
        client: server.client,
        configPath: server.configPath,
      });
    }
  }

  // 2. Broken local command/script paths
  for (const server of enabledServers) {
    if (server.brokenPath) {
      findings.push({
        id: nextId('broken'),
        severity: 'high',
        rule: 'broken-command',
        title: `Missing local path for ${server.name}`,
        detail: `Referenced file "${server.brokenPath}" does not exist on disk. This server will fail to start.`,
        serverName: server.name,
        client: server.client,
        configPath: server.configPath,
      });
    }
  }

  // 3. Heavy servers & heavy individual tools
  for (const server of enabledServers) {
    const pct = contextWindow > 0 ? (server.totalTokens / contextWindow) * 100 : 0;
    if (
      server.totalTokens >= thresholds.heavyServerTokens ||
      pct >= thresholds.heavyServerPercent
    ) {
      findings.push({
        id: nextId('heavy-srv'),
        severity: pct >= 8 ? 'high' : 'medium',
        rule: 'heavy-server',
        title: `${server.name} consumes ${formatTokens(server.totalTokens)} tokens (${pct.toFixed(1)}%)`,
        detail: `Enabled in ${server.clientLabel}${server.tools.length > 0 ? ` with ${server.tools.length} tools` : ''}. Consider toggling it off in workflows that do not need it.`,
        serverName: server.name,
        client: server.client,
        configPath: server.configPath,
        tokens: server.totalTokens,
      });
    }

    for (const tool of server.tools) {
      if (tool.tokens >= thresholds.heavyToolTokens) {
        findings.push({
          id: nextId('heavy-tool'),
          severity: 'medium',
          rule: 'heavy-tool',
          title: `Heavy tool schema: ${server.name}.${tool.name} (${formatTokens(tool.tokens)} tokens)`,
          detail: `Description uses ${tool.descriptionTokens} tokens and inputSchema uses ${tool.schemaTokens} tokens (${tool.schemaBytes} bytes).`,
          serverName: server.name,
          client: server.client,
          configPath: server.configPath,
          toolName: tool.name,
          tokens: tool.tokens,
        });
      } else if (tool.descriptionTokens >= thresholds.bloatedDescriptionTokens) {
        findings.push({
          id: nextId('bloated-desc'),
          severity: 'low',
          rule: 'bloated-description',
          title: `Verbose tool description: ${server.name}.${tool.name} (${tool.descriptionTokens} tokens)`,
          detail: `Long tool descriptions are re-sent on every prompt turn and add unnecessary context noise.`,
          serverName: server.name,
          client: server.client,
          configPath: server.configPath,
          toolName: tool.name,
          tokens: tool.descriptionTokens,
        });
      }
    }
  }

  // 4. Duplicate tool names across enabled servers
  const toolOwners = new Map<string, InspectedServer[]>();
  for (const server of enabledServers) {
    for (const tool of server.tools) {
      const list = toolOwners.get(tool.name) ?? [];
      list.push(server);
      toolOwners.set(tool.name, list);
    }
  }

  for (const [toolName, owners] of toolOwners.entries()) {
    const uniqueServerNames = [...new Set(owners.map((o) => `${o.name} (${o.clientLabel})`))];
    if (uniqueServerNames.length > 1) {
      findings.push({
        id: nextId('dup-tool'),
        severity: 'medium',
        rule: 'duplicate-tool',
        title: `Duplicate tool name "${toolName}"`,
        detail: `Exposed by multiple enabled servers: ${uniqueServerNames.join(', ')}. Overlapping tool names waste tokens and confuse model tool selection.`,
        toolName,
      });
    }
  }

  // 5. Same server name configured across multiple clients
  const serverByName = new Map<string, InspectedServer[]>();
  for (const server of enabledServers) {
    const key = server.name.toLowerCase();
    const list = serverByName.get(key) ?? [];
    list.push(server);
    serverByName.set(key, list);
  }
  for (const [, list] of serverByName.entries()) {
    if (list.length > 1) {
      findings.push({
        id: nextId('redundant'),
        severity: 'low',
        rule: 'redundant-server',
        title: `Server "${list[0].name}" configured in ${list.length} places`,
        detail: `Active in: ${list.map((s) => s.clientLabel).join(', ')}. Keep configs synced or manage them with a shared MCPXray profile.`,
        serverName: list[0].name,
      });
    }
  }

  const rank: Record<AuditFinding['severity'], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  return findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
