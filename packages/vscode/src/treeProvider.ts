import * as vscode from 'vscode';
import {
  formatTokens,
  type AuditFinding,
  type InspectedServer,
  type McpToolInfo,
  type XRayReport,
} from '@mcpxray/core';

type TreeNode =
  | { kind: 'client'; label: string; configPath: string; servers: InspectedServer[] }
  | { kind: 'server'; server: InspectedServer }
  | { kind: 'tool'; tool: McpToolInfo; serverName: string };

export class ServersTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private readonly emitter = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  private report: XRayReport | undefined;

  update(report: XRayReport): void {
    this.report = report;
    this.emitter.fire(undefined);
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    if (element.kind === 'client') {
      const enabledCount = element.servers.filter((s) => s.enabled).length;
      const tokens = element.servers
        .filter((s) => s.enabled)
        .reduce((acc, s) => acc + s.totalTokens, 0);
      const item = new vscode.TreeItem(
        element.label,
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.description = `${enabledCount}/${element.servers.length} · ${formatTokens(tokens)} tok`;
      item.contextValue = 'client';
      item.iconPath = new vscode.ThemeIcon('plug');
      item.tooltip = element.configPath;
      return item;
    }

    if (element.kind === 'server') {
      const srv = element.server;
      const item = new vscode.TreeItem(
        srv.name,
        srv.tools.length > 0
          ? vscode.TreeItemCollapsibleState.Collapsed
          : vscode.TreeItemCollapsibleState.None,
      );
      const tokLabel = srv.enabled
        ? `${srv.isEstimated ? '~' : ''}${formatTokens(srv.totalTokens)} tok`
        : 'disabled';
      item.description =
        srv.tools.length > 0 ? `${tokLabel} · ${srv.tools.length} tools` : tokLabel;
      item.contextValue = 'server';
      item.tooltip = new vscode.MarkdownString(
        `**${srv.name}** (${srv.clientLabel})\n\n` +
          `- Status: \`${srv.enabled ? srv.status : 'disabled'}\`\n` +
          `- Tokens: **${srv.totalTokens.toLocaleString('en-US')}**${srv.isEstimated ? ' (estimated)' : ''}\n` +
          `- Tools: ${srv.tools.length}\n` +
          `- Config: \`${srv.configPath}\``,
      );

      if (!srv.enabled) {
        item.iconPath = new vscode.ThemeIcon(
          'circle-slash',
          new vscode.ThemeColor('disabledForeground'),
        );
      } else if (srv.secretHits.length > 0 || srv.status === 'error' || srv.brokenPath) {
        item.iconPath = new vscode.ThemeIcon(
          'error',
          new vscode.ThemeColor('list.errorForeground'),
        );
      } else if (srv.totalTokens >= 5_000) {
        item.iconPath = new vscode.ThemeIcon(
          'warning',
          new vscode.ThemeColor('list.warningForeground'),
        );
      } else {
        item.iconPath = new vscode.ThemeIcon(
          'pass-filled',
          new vscode.ThemeColor('testing.iconPassed'),
        );
      }
      return item;
    }

    const item = new vscode.TreeItem(
      element.tool.name,
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = `${formatTokens(element.tool.tokens)} tok`;
    item.iconPath = new vscode.ThemeIcon('symbol-method');
    item.tooltip =
      element.tool.description || `${element.serverName}.${element.tool.name}`;
    return item;
  }

  getChildren(element?: TreeNode): TreeNode[] {
    if (!this.report) return [];
    if (!element) {
      const grouped = new Map<
        string,
        { label: string; configPath: string; servers: InspectedServer[] }
      >();
      for (const srv of this.report.servers) {
        const key = `${srv.clientLabel}::${srv.configPath}`;
        const bucket = grouped.get(key) ?? {
          label: srv.clientLabel,
          configPath: srv.configPath,
          servers: [],
        };
        bucket.servers.push(srv);
        grouped.set(key, bucket);
      }
      return [...grouped.values()].map((g) => ({ kind: 'client', ...g }));
    }

    if (element.kind === 'client') {
      return element.servers.map((server) => ({ kind: 'server', server }));
    }

    if (element.kind === 'server') {
      return element.server.tools
        .slice(0, 20)
        .map((tool) => ({ kind: 'tool', tool, serverName: element.server.name }));
    }

    return [];
  }
}

export class FindingsTreeProvider implements vscode.TreeDataProvider<AuditFinding> {
  private readonly emitter = new vscode.EventEmitter<AuditFinding | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  private findings: AuditFinding[] = [];

  update(findings: AuditFinding[]): void {
    this.findings = findings;
    this.emitter.fire(undefined);
  }

  getTreeItem(finding: AuditFinding): vscode.TreeItem {
    const item = new vscode.TreeItem(
      finding.title,
      vscode.TreeItemCollapsibleState.None,
    );
    item.description = finding.rule;
    item.tooltip = finding.detail;
    item.iconPath =
      finding.severity === 'high'
        ? new vscode.ThemeIcon('error', new vscode.ThemeColor('list.errorForeground'))
        : finding.severity === 'medium'
          ? new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground'))
          : new vscode.ThemeIcon('info');

    if (finding.configPath && !finding.configPath.startsWith('~')) {
      item.command = {
        command: 'mcpxray.openConfigFile',
        title: 'Open Config',
        arguments: [{ configPath: finding.configPath }],
      };
    }
    return item;
  }

  getChildren(): AuditFinding[] {
    return this.findings;
  }
}
