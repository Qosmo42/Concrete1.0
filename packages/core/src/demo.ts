import { runDiagnostics } from './diagnostics.js';
import { buildSummary } from './inspector.js';
import { measureToolTokens } from './tokenizer.js';
import type { InspectedServer, McpToolInfo, XRayReport } from './types.js';

function makeDemoTools(
  prefix: string,
  specs: Array<{ name: string; descLen: number; propCount: number }>,
): McpToolInfo[] {
  return specs
    .map((spec) => {
      const properties: Record<string, unknown> = {};
      for (let i = 0; i < spec.propCount; i += 1) {
        properties[`param_${i + 1}`] = {
          type: 'string',
          description: `Configuration option ${i + 1} for ${spec.name} operation within ${prefix}.`,
        };
      }
      return measureToolTokens({
        name: spec.name,
        description: `${spec.name}: `.padEnd(spec.descLen, 'detailed tool guidance and edge-case constraints '),
        inputSchema: {
          type: 'object',
          properties,
          required: spec.propCount > 0 ? ['param_1'] : [],
        },
      });
    })
    .sort((a, b) => b.tokens - a.tokens);
}

export function createDemoReport(contextWindow = 200_000): XRayReport {
  const githubTools = makeDemoTools('github', [
    { name: 'create_pull_request_review', descLen: 520, propCount: 16 },
    { name: 'search_issues_and_prs', descLen: 420, propCount: 14 },
    { name: 'push_files_batch', descLen: 380, propCount: 11 },
    { name: 'create_or_update_file', descLen: 320, propCount: 10 },
    { name: 'list_pull_requests', descLen: 260, propCount: 9 },
    { name: 'get_file_contents', descLen: 210, propCount: 6 },
    { name: 'create_issue', descLen: 220, propCount: 8 },
    { name: 'update_issue', descLen: 220, propCount: 8 },
    { name: 'merge_pull_request', descLen: 200, propCount: 6 },
    { name: 'list_commits', descLen: 180, propCount: 6 },
    { name: 'get_pull_request_diff', descLen: 160, propCount: 5 },
    { name: 'list_workflow_runs', descLen: 210, propCount: 7 },
    { name: 'get_workflow_logs', descLen: 190, propCount: 5 },
    { name: 'create_branch', descLen: 140, propCount: 4 },
    { name: 'fork_repository', descLen: 130, propCount: 4 },
    { name: 'search_code', descLen: 240, propCount: 7 },
    { name: 'list_branches', descLen: 140, propCount: 4 },
    { name: 'add_issue_comment', descLen: 150, propCount: 4 },
    { name: 'list_releases', descLen: 160, propCount: 5 },
    { name: 'get_repository', descLen: 140, propCount: 3 },
    { name: 'list_notifications', descLen: 170, propCount: 5 },
    { name: 'create_release', descLen: 240, propCount: 8 },
  ]);

  const playwrightTools = makeDemoTools('playwright', [
    { name: 'browser_snapshot', descLen: 360, propCount: 9 },
    { name: 'browser_navigate', descLen: 220, propCount: 6 },
    { name: 'browser_click', descLen: 260, propCount: 8 },
    { name: 'browser_fill_form', descLen: 310, propCount: 9 },
    { name: 'browser_evaluate', descLen: 280, propCount: 7 },
    { name: 'browser_network_requests', descLen: 240, propCount: 6 },
    { name: 'browser_take_screenshot', descLen: 240, propCount: 7 },
    { name: 'browser_console_messages', descLen: 180, propCount: 4 },
    { name: 'browser_tabs', descLen: 180, propCount: 5 },
    { name: 'browser_wait_for', descLen: 210, propCount: 5 },
    { name: 'browser_press_key', descLen: 150, propCount: 3 },
    { name: 'browser_resize', descLen: 130, propCount: 3 },
  ]);

  const postgresTools = makeDemoTools('postgres', [
    { name: 'query_readonly', descLen: 260, propCount: 5 },
    { name: 'inspect_table_schema', descLen: 220, propCount: 4 },
    { name: 'explain_query_plan', descLen: 240, propCount: 5 },
    { name: 'list_tables', descLen: 140, propCount: 3 },
    { name: 'list_indexes', descLen: 160, propCount: 3 },
    { name: 'sample_rows', descLen: 150, propCount: 4 },
  ]);

  const filesystemTools = makeDemoTools('filesystem', [
    { name: 'read_file', descLen: 180, propCount: 4 },
    { name: 'write_file', descLen: 190, propCount: 4 },
    { name: 'list_directory', descLen: 140, propCount: 3 },
    { name: 'search_files', descLen: 180, propCount: 4 },
    { name: 'get_file_info', descLen: 130, propCount: 2 },
  ]);

  const workspaceTools = makeDemoTools('workspace', [
    { name: 'read_file', descLen: 170, propCount: 3 },
    { name: 'search_symbols', descLen: 200, propCount: 4 },
    { name: 'git_blame_range', descLen: 190, propCount: 4 },
  ]);

  const context7Tools = makeDemoTools('context7', [
    { name: 'resolve-library-id', descLen: 240, propCount: 3 },
    { name: 'query-docs', descLen: 260, propCount: 4 },
  ]);

  const deadwoodTools = makeDemoTools('deadwood', [
    { name: 'deadwood_scan', descLen: 200, propCount: 4 },
    { name: 'deadwood_explain', descLen: 160, propCount: 2 },
  ]);

  const sum = (arr: McpToolInfo[]) => arr.reduce((a, t) => a + t.tokens, 0);

  const servers: InspectedServer[] = [
    {
      id: 'demo:github',
      name: 'github',
      client: 'claude-code',
      clientLabel: 'Claude Code',
      configPath: '~/.claude.json',
      configKey: 'mcpServers',
      enabled: true,
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      envKeys: ['GITHUB_PERSONAL_ACCESS_TOKEN'],
      secretHits: [
        {
          field: 'env.GITHUB_PERSONAL_ACCESS_TOKEN',
          reason: 'GitHub personal access token',
          maskedPreview: 'ghp_****9f2a',
        },
      ],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 312,
      tools: githubTools,
      resourcesCount: 4,
      promptsCount: 2,
      totalTokens: sum(githubTools),
      isEstimated: false,
    },
    {
      id: 'demo:playwright',
      name: 'playwright',
      client: 'cursor',
      clientLabel: 'Cursor (Global)',
      configPath: '~/.cursor/mcp.json',
      configKey: 'mcpServers',
      enabled: true,
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@playwright/mcp@latest'],
      envKeys: [],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 428,
      tools: playwrightTools,
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: sum(playwrightTools),
      isEstimated: false,
    },
    {
      id: 'demo:postgres',
      name: 'postgres',
      client: 'vscode',
      clientLabel: 'VS Code (User)',
      configPath: '~/.config/Code/User/mcp.json',
      configKey: 'servers',
      enabled: true,
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres'],
      envKeys: ['DATABASE_URL'],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 185,
      tools: postgresTools,
      resourcesCount: 12,
      promptsCount: 0,
      totalTokens: sum(postgresTools),
      isEstimated: false,
    },
    {
      id: 'demo:filesystem',
      name: 'filesystem',
      client: 'cursor',
      clientLabel: 'Cursor (Global)',
      configPath: '~/.cursor/mcp.json',
      configKey: 'mcpServers',
      enabled: true,
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '~/projects'],
      envKeys: [],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 142,
      tools: filesystemTools,
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: sum(filesystemTools),
      isEstimated: false,
    },
    {
      id: 'demo:workspace',
      name: 'workspace-tools',
      client: 'vscode-workspace',
      clientLabel: 'VS Code (Workspace)',
      configPath: '.vscode/mcp.json',
      configKey: 'servers',
      enabled: true,
      transport: 'stdio',
      command: 'node',
      args: ['./scripts/workspace-mcp.cjs'],
      envKeys: [],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 94,
      tools: workspaceTools,
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: sum(workspaceTools),
      isEstimated: false,
    },
    {
      id: 'demo:context7',
      name: 'context7',
      client: 'claude-code',
      clientLabel: 'Claude Code',
      configPath: '~/.claude.json',
      configKey: 'mcpServers',
      enabled: true,
      transport: 'http',
      args: [],
      url: 'https://mcp.context7.com/mcp',
      envKeys: [],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 210,
      tools: context7Tools,
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: sum(context7Tools),
      isEstimated: false,
    },
    {
      id: 'demo:deadwood',
      name: 'deadwood',
      client: 'vscode',
      clientLabel: 'VS Code (User)',
      configPath: '~/.config/Code/User/mcp.json',
      configKey: 'servers',
      enabled: true,
      transport: 'stdio',
      command: 'node',
      args: ['deadwood-mcp.cjs'],
      envKeys: [],
      secretHits: [],
      inspectionMode: 'live',
      status: 'ok',
      latencyMs: 68,
      tools: deadwoodTools,
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: sum(deadwoodTools),
      isEstimated: false,
    },
    {
      id: 'demo:notion',
      name: 'notion',
      client: 'claude-desktop',
      clientLabel: 'Claude Desktop',
      configPath: '~/Claude/claude_desktop_config.json',
      configKey: 'mcpServers',
      enabled: false,
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@notionhq/notion-mcp-server'],
      envKeys: ['NOTION_API_KEY'],
      secretHits: [],
      inspectionMode: 'static-estimate',
      status: 'disabled',
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      totalTokens: 0,
      isEstimated: true,
    },
  ];

  const findings = runDiagnostics(servers, contextWindow);
  const summary = buildSummary(4, servers, findings, contextWindow);

  return {
    version: '0.1.1',
    generatedAt: new Date().toISOString(),
    mode: 'demo',
    contextWindow,
    configsScanned: [
      { client: 'claude-code', label: 'Claude Code', path: '~/.claude.json', serverCount: 2 },
      { client: 'cursor', label: 'Cursor (Global)', path: '~/.cursor/mcp.json', serverCount: 2 },
      { client: 'vscode', label: 'VS Code (User)', path: '~/.config/Code/User/mcp.json', serverCount: 2 },
      { client: 'vscode-workspace', label: 'VS Code (Workspace)', path: '.vscode/mcp.json', serverCount: 1 },
      { client: 'claude-desktop', label: 'Claude Desktop', path: '~/Claude/claude_desktop_config.json', serverCount: 1 },
    ],
    servers,
    findings,
    summary,
  };
}
