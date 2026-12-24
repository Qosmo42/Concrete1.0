import { writeFileSync } from 'node:fs';
import * as vscode from 'vscode';
import {
  applyProfile,
  buildSummary,
  createDemoReport,
  formatTokens,
  loadProfiles,
  renderSvgBudgetCard,
  runDiagnostics,
  runXRay,
  saveProfile,
  toggleServerInConfig,
  type InspectedServer,
  type XRayReport,
} from '@mcpxray/core';
import { DashboardPanel } from './dashboardPanel.js';
import type { Locale } from './i18n.js';
import { FindingsTreeProvider, ServersTreeProvider } from './treeProvider.js';

export function activate(context: vscode.ExtensionContext): void {
  const serversProvider = new ServersTreeProvider();
  const findingsProvider = new FindingsTreeProvider();

  vscode.window.registerTreeDataProvider('mcpxray.serversView', serversProvider);
  vscode.window.registerTreeDataProvider('mcpxray.findingsView', findingsProvider);

  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    95,
  );
  statusBar.command = 'mcpxray.openDashboard';
  statusBar.tooltip = 'Open MCPXray Context Budget Dashboard';
  context.subscriptions.push(statusBar);

  let currentReport: XRayReport = createDemoReport(getContextWindowSetting());

  function getContextWindowSetting(): number {
    return vscode.workspace
      .getConfiguration('mcpxray')
      .get<number>('contextWindow', 200_000);
  }

  function getLanguageSetting(): Locale {
    return vscode.workspace
      .getConfiguration('mcpxray')
      .get<Locale>('language', 'en');
  }

  function getWorkspaceDirs(): string[] {
    return (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  }

  function getExtraConfigPaths(): string[] {
    return vscode.workspace
      .getConfiguration('mcpxray')
      .get<string[]>('extraConfigPaths', []);
  }

  function refreshUi(report: XRayReport): void {
    currentReport = report;
    serversProvider.update(report);
    findingsProvider.update(report.findings);

    const tok = formatTokens(report.summary.totalTokens);
    statusBar.text = `$(pulse) MCP: ${tok} (${report.summary.contextPercent.toFixed(1)}%)`;
    statusBar.show();

    if (DashboardPanel.current) {
      DashboardPanel.current.update(report, loadProfiles(), getLanguageSetting());
    }
  }

  async function runStaticScan(): Promise<void> {
    const report = await runXRay({
      live: false,
      contextWindow: getContextWindowSetting(),
      workspaceDirs: getWorkspaceDirs(),
      extraConfigPaths: getExtraConfigPaths(),
    });
    refreshUi(report);
  }

  async function runLiveScan(): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      const choice = await vscode.window.showWarningMessage(
        'Workspace is not trusted. Live X-Ray spawns configured MCP server processes.',
        'Scan Global Configs Only',
        'Cancel',
      );
      if (choice !== 'Scan Global Configs Only') {
        return;
      }
    }

    const timeoutMs = vscode.workspace
      .getConfiguration('mcpxray')
      .get<number>('liveTimeoutMs', 6000);

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'MCPXray: Inspecting live MCP tool schemas...',
        cancellable: false,
      },
      async (progress) => {
        const report = await runXRay({
          live: true,
          timeoutMs,
          contextWindow: getContextWindowSetting(),
          workspaceDirs: vscode.workspace.isTrusted ? getWorkspaceDirs() : [],
          extraConfigPaths: getExtraConfigPaths(),
          onProgress: (srv, idx, total) => {
            progress.report({
              message: `(${idx}/${total}) ${srv.name}`,
            });
          },
        });
        refreshUi(report);
      },
    );
  }

  async function loadDemo(): Promise<void> {
    refreshUi(createDemoReport(getContextWindowSetting()));
  }

  async function exportSvgCard(): Promise<void> {
    const defaultUri = vscode.workspace.workspaceFolders?.[0]
      ? vscode.Uri.joinPath(
          vscode.workspace.workspaceFolders[0].uri,
          'mcpxray-budget.svg',
        )
      : undefined;

    const target = await vscode.window.showSaveDialog({
      defaultUri,
      filters: { 'SVG Image': ['svg'] },
      title: 'Export Redacted MCPXray Budget Card',
    });
    if (!target) return;

    writeFileSync(target.fsPath, renderSvgBudgetCard(currentReport), 'utf8');
    vscode.window.showInformationMessage(
      `Exported redacted SVG card to ${target.fsPath}`,
    );
  }

  async function handleToggleServer(
    serverId: string,
    enable: boolean,
  ): Promise<void> {
    const target = currentReport.servers.find((s) => s.id === serverId);
    if (!target) return;

    if (currentReport.mode === 'demo') {
      const nextServers: InspectedServer[] = currentReport.servers.map((s) => {
        if (s.id !== serverId) return s;
        return {
          ...s,
          enabled: enable,
          status: enable ? 'ok' : 'disabled',
        };
      });
      const findings = runDiagnostics(nextServers, currentReport.contextWindow);
      const summary = buildSummary(
        currentReport.configsScanned.length,
        nextServers,
        findings,
        currentReport.contextWindow,
      );
      refreshUi({ ...currentReport, servers: nextServers, findings, summary });
      return;
    }

    try {
      const res = toggleServerInConfig(
        target.configPath,
        target.name,
        enable,
        target.configKey,
      );
      if (res.changed) {
        vscode.window.showInformationMessage(
          `${enable ? 'Enabled' : 'Disabled'} MCP server "${target.name}" (backup saved at .mcpxray.bak).`,
        );
      }
      await runStaticScan();
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to update MCP config: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async function handleSaveProfile(): Promise<void> {
    const name = await vscode.window.showInputBox({
      prompt: 'Profile name (e.g. Minimal, Frontend, Database)',
      placeHolder: 'Minimal',
    });
    if (!name || !name.trim()) return;

    const disabledByConfig: Record<string, string[]> = {};
    for (const srv of currentReport.servers) {
      if (!disabledByConfig[srv.configPath]) {
        disabledByConfig[srv.configPath] = [];
      }
      if (!srv.enabled) {
        disabledByConfig[srv.configPath].push(srv.name);
      }
    }

    saveProfile({
      name: name.trim(),
      createdAt: new Date().toISOString(),
      disabledByConfig,
    });
    vscode.window.showInformationMessage(`Saved MCPXray profile "${name.trim()}".`);
    refreshUi(currentReport);
  }

  async function handleApplyProfile(profileName: string): Promise<void> {
    const profile = loadProfiles().find((p) => p.name === profileName);
    if (!profile) return;
    const res = applyProfile(profile);
    if (res.errors.length > 0) {
      vscode.window.showWarningMessage(
        `Applied profile "${profileName}" with ${res.errors.length} error(s).`,
      );
    } else {
      vscode.window.showInformationMessage(
        `Applied profile "${profileName}" across ${res.updatedConfigs.length} config file(s).`,
      );
    }
    await runStaticScan();
  }

  async function openConfigPath(configPath: string): Promise<void> {
    try {
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file(configPath),
      );
      await vscode.window.showTextDocument(doc);
    } catch (err) {
      vscode.window.showErrorMessage(
        `Could not open config: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const callbacks = {
    onStaticScan: runStaticScan,
    onLiveScan: runLiveScan,
    onLoadDemo: loadDemo,
    onExportSvg: exportSvgCard,
    onToggleServer: handleToggleServer,
    onChangeContextWindow: async (contextWindow: number) => {
      await vscode.workspace
        .getConfiguration('mcpxray')
        .update('contextWindow', contextWindow, vscode.ConfigurationTarget.Global);
      const findings = runDiagnostics(currentReport.servers, contextWindow);
      const summary = buildSummary(
        currentReport.configsScanned.length,
        currentReport.servers,
        findings,
        contextWindow,
      );
      refreshUi({ ...currentReport, contextWindow, findings, summary });
    },
    onChangeLanguage: async (locale: Locale) => {
      await vscode.workspace
        .getConfiguration('mcpxray')
        .update('language', locale, vscode.ConfigurationTarget.Global);
      refreshUi(currentReport);
    },
    onSaveProfile: handleSaveProfile,
    onApplyProfile: handleApplyProfile,
    onOpenConfig: openConfigPath,
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('mcpxray.openDashboard', () => {
      DashboardPanel.createOrShow(
        currentReport,
        loadProfiles(),
        getLanguageSetting(),
        callbacks,
      );
    }),
    vscode.commands.registerCommand('mcpxray.staticScan', runStaticScan),
    vscode.commands.registerCommand('mcpxray.liveScan', runLiveScan),
    vscode.commands.registerCommand('mcpxray.loadDemo', loadDemo),
    vscode.commands.registerCommand('mcpxray.exportSvg', exportSvgCard),
    vscode.commands.registerCommand(
      'mcpxray.toggleServer',
      async (node?: { server?: InspectedServer }) => {
        if (!node?.server) return;
        await handleToggleServer(node.server.id, !node.server.enabled);
      },
    ),
    vscode.commands.registerCommand(
      'mcpxray.openConfigFile',
      async (node?: { configPath?: string; server?: InspectedServer }) => {
        const targetPath = node?.configPath ?? node?.server?.configPath;
        if (targetPath) await openConfigPath(targetPath);
      },
    ),
  );

  // Safe static-only discovery on activation (zero process spawning)
  void runStaticScan();
}

export function deactivate(): void {
  // Nothing to tear down
}
