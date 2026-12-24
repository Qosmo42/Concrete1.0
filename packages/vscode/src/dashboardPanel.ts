import * as vscode from 'vscode';
import type { McpProfile, XRayReport } from '@mcpxray/core';
import { renderDashboardHtml } from './dashboardHtml.js';
import type { Locale } from './i18n.js';

export interface DashboardCallbacks {
  onStaticScan: () => Promise<void>;
  onLiveScan: () => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onExportSvg: () => Promise<void>;
  onToggleServer: (serverId: string, enable: boolean) => Promise<void>;
  onChangeContextWindow: (contextWindow: number) => Promise<void>;
  onChangeLanguage: (locale: Locale) => Promise<void>;
  onSaveProfile: () => Promise<void>;
  onApplyProfile: (profileName: string) => Promise<void>;
  onOpenConfig: (configPath: string) => Promise<void>;
}

export class DashboardPanel {
  public static current: DashboardPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly callbacks: DashboardCallbacks;
  private report: XRayReport;
  private profiles: McpProfile[];
  private locale: Locale;

  private constructor(
    panel: vscode.WebviewPanel,
    report: XRayReport,
    profiles: McpProfile[],
    locale: Locale,
    callbacks: DashboardCallbacks,
  ) {
    this.panel = panel;
    this.report = report;
    this.profiles = profiles;
    this.locale = locale;
    this.callbacks = callbacks;

    this.panel.onDidDispose(() => {
      DashboardPanel.current = undefined;
    });

    this.panel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg.type !== 'string') return;
      switch (msg.type) {
        case 'staticScan':
          await this.callbacks.onStaticScan();
          break;
        case 'liveScan':
          await this.callbacks.onLiveScan();
          break;
        case 'loadDemo':
          await this.callbacks.onLoadDemo();
          break;
        case 'exportSvg':
          await this.callbacks.onExportSvg();
          break;
        case 'toggleServer':
          if (typeof msg.serverId === 'string' && typeof msg.enable === 'boolean') {
            await this.callbacks.onToggleServer(msg.serverId, msg.enable);
          }
          break;
        case 'changeContextWindow':
          if (typeof msg.contextWindow === 'number') {
            await this.callbacks.onChangeContextWindow(msg.contextWindow);
          }
          break;
        case 'changeLanguage':
          if (typeof msg.locale === 'string') {
            await this.callbacks.onChangeLanguage(msg.locale as Locale);
          }
          break;
        case 'saveProfile':
          await this.callbacks.onSaveProfile();
          break;
        case 'applyProfile':
          if (typeof msg.profileName === 'string') {
            await this.callbacks.onApplyProfile(msg.profileName);
          }
          break;
        case 'openConfig':
          if (typeof msg.configPath === 'string') {
            await this.callbacks.onOpenConfig(msg.configPath);
          }
          break;
      }
    });

    this.render();
  }

  public static createOrShow(
    report: XRayReport,
    profiles: McpProfile[],
    locale: Locale,
    callbacks: DashboardCallbacks,
  ): DashboardPanel {
    if (DashboardPanel.current) {
      DashboardPanel.current.update(report, profiles, locale);
      DashboardPanel.current.panel.reveal(vscode.ViewColumn.One);
      return DashboardPanel.current;
    }

    const panel = vscode.window.createWebviewPanel(
      'mcpxray.dashboard',
      'MCPXray — Context Budget',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      },
    );

    DashboardPanel.current = new DashboardPanel(
      panel,
      report,
      profiles,
      locale,
      callbacks,
    );
    return DashboardPanel.current;
  }

  public update(report: XRayReport, profiles: McpProfile[], locale: Locale): void {
    this.report = report;
    this.profiles = profiles;
    this.locale = locale;
    this.render();
  }

  private render(): void {
    this.panel.webview.html = renderDashboardHtml(
      this.report,
      this.profiles,
      this.locale,
      this.panel.webview.cspSource,
    );
  }
}
