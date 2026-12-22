import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Github,
  Loader2,
  RefreshCw,
  Search,
  Unlink,
  Webhook,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { GitHubConnectButton } from '../components/GitHubConnectButton';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type {
  GitHubRepoSummary,
  IntegrationStatus,
  PublicUser,
  WebhookEvent,
} from '../types';

interface GitHubPageProps {
  user: PublicUser;
  integrationStatus: IntegrationStatus | null;
  webhookEvents: WebhookEvent[];
  onRefreshAll: () => void;
  onOAuthSetupNotice: (callbackUrl: string, message: string) => void;
}

export function GitHubPage({
  user,
  integrationStatus,
  webhookEvents,
  onRefreshAll,
  onOAuthSetupNotice,
}: GitHubPageProps) {
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [connected, setConnected] = useState(user.githubConnected);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [importingId, setImportingId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const callbackUrl = `${window.location.origin}/auth/callback`;
  const webhookUrl = `${window.location.origin}/api/webhooks/github`;

  const loadRepos = async () => {
    setLoadingRepos(true);
    setFeedback(null);
    try {
      const data = await apiFetch<{ connected: boolean; repositories: GitHubRepoSummary[] }>(
        '/api/github/repositories',
      );
      setConnected(data.connected);
      setRepos(data.repositories || []);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to fetch repositories.' });
    } finally {
      setLoadingRepos(false);
    }
  };

  useEffect(() => {
    if (user.githubConnected) {
      loadRepos();
    }
  }, [user.githubConnected]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDisconnect = async () => {
    try {
      await apiFetch('/api/github/disconnect', { method: 'DELETE' });
      setConnected(false);
      setRepos([]);
      setFeedback({ type: 'ok', text: 'GitHub account disconnected and stored token removed.' });
      onRefreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Disconnect failed.' });
    }
  };

  const handleImportRepo = async (repo: GitHubRepoSummary) => {
    setImportingId(repo.id);
    setFeedback(null);
    try {
      const { detected } = await apiFetch<{
        detected: {
          framework: string;
          packageManager: string;
          installCommand: string;
          buildCommand: string;
          testCommand: string;
          outputDirectory: string;
          hasDockerfile: boolean;
          dockerfileContent?: string;
          lastCommitSha: string;
          lastCommitMessage: string;
          lastCommitAuthor: string;
        };
      }>(`/api/github/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/detect?branch=${encodeURIComponent(repo.defaultBranch)}`);

      await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: repo.name,
          description: repo.description || `Imported from ${repo.fullName}`,
          repoOwner: repo.owner,
          repoName: repo.name,
          repoUrl: repo.htmlUrl,
          defaultBranch: repo.defaultBranch,
          visibility: repo.visibility,
          framework: detected.framework,
          packageManager: detected.packageManager,
          installCommand: detected.installCommand,
          testCommand: detected.testCommand,
          buildCommand: detected.buildCommand,
          outputDirectory: detected.outputDirectory,
          hasDockerfile: detected.hasDockerfile,
          dockerfileContent: detected.dockerfileContent,
          lastCommitSha: detected.lastCommitSha,
          lastCommitMessage: detected.lastCommitMessage,
          lastCommitAuthor: detected.lastCommitAuthor,
          deployProvider: detected.framework === 'python' || detected.framework === 'nodejs' ? 'render' : 'vercel',
          environment: 'production',
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Imported "${repo.fullName}" (detected ${detected.framework} / ${detected.packageManager}) and created its CI/CD pipeline.`,
      });
      onRefreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Repository import failed.' });
    } finally {
      setImportingId(null);
    }
  };

  const filteredRepos = repos.filter(
    (r) =>
      r.fullName.toLowerCase().includes(search.toLowerCase()) ||
      r.description.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {/* Header & Connection Status */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white flex items-center gap-2">
              <Github className="h-5 w-5" aria-hidden="true" />
              <span>GitHub Account Integration</span>
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {connected
                ? `Connected as @${user.githubLogin || 'github-user'}. OAuth access token is encrypted at rest on the server and never sent to the browser.`
                : 'Connect your GitHub account via OAuth to import repositories, auto-detect frameworks, generate workflow YAML, and trigger real GitHub Actions runs.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {connected ? (
              <>
                <button
                  type="button"
                  onClick={loadRepos}
                  disabled={loadingRepos}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingRepos ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Sync repos</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-900/70 px-3.5 py-2 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Unlink className="h-4 w-4" aria-hidden="true" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <GitHubConnectButton
                purpose="connect"
                label="Connect GitHub Account"
                variant="primary"
                onSuccess={() => {
                  setConnected(true);
                  onRefreshAll();
                  loadRepos();
                }}
                onSetupRequired={onOAuthSetupNotice}
              />
            )}
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* OAuth & Webhook Configuration URLs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              OAuth Callback URL
            </h3>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {integrationStatus?.githubOAuthConfigured ? 'Credentials configured' : 'Setup required'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Add this URL in GitHub Developer Settings &gt; OAuth Apps, and configure <code className="font-mono">GITHUB_CLIENT_ID</code> and <code className="font-mono">GITHUB_CLIENT_SECRET</code> in server secrets.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate flex-1">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={() => handleCopy(callbackUrl, 'cb')}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Copy OAuth callback URL"
            >
              {copiedKey === 'cb' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Webhook className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>GitHub Webhook Endpoint</span>
            </h3>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {integrationStatus?.githubWebhookConfigured ? 'HMAC verified' : 'Secret missing'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Point repository push webhooks here with content type <code className="font-mono">application/json</code> and set <code className="font-mono">GITHUB_WEBHOOK_SECRET</code> for HMAC-SHA256 verification.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate flex-1">
              {webhookUrl}
            </code>
            <button
              type="button"
              onClick={() => handleCopy(webhookUrl, 'wh')}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Copy webhook URL"
            >
              {copiedKey === 'wh' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Repository Browser */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Connected GitHub Repositories
          </h3>
          {connected && (
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search repositories..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}
        </div>

        {!connected ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No GitHub account connected
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Once you authorize GitHub OAuth above, all accessible public and private repositories will appear here for one-click framework detection and project import.
            </p>
          </div>
        ) : loadingRepos ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading repositories from GitHub API...
          </div>
        ) : filteredRepos.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No matching repositories found.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredRepos.map((repo) => (
              <div key={repo.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-sm text-slate-900 dark:text-white hover:text-blue-600 inline-flex items-center gap-1"
                    >
                      <span>{repo.fullName}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      · {repo.visibility}
                    </span>
                  </div>
                  {repo.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate max-w-xl">
                      {repo.description}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
                    Branch <code className="font-mono">{repo.defaultBranch}</code>
                    {repo.language ? ` · ${repo.language}` : ''} · Updated {formatRelativeTime(repo.pushedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleImportRepo(repo)}
                  disabled={importingId === repo.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {importingId === repo.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Import & detect</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Webhook Deliveries */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Recent Webhook Deliveries
          </h3>
        </div>
        {webhookEvents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No webhook push events received yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Event</th>
                  <th className="px-3 py-2.5">Repository</th>
                  <th className="px-3 py-2.5">Branch / Commit</th>
                  <th className="px-3 py-2.5">Signature</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {webhookEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-5 py-3 font-mono text-xs">{ev.eventType}</td>
                    <td className="px-3 py-3 text-xs">{ev.repository}</td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-500">
                      {ev.branch || '—'} {ev.commitSha ? `(${ev.commitSha})` : ''}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span className={ev.signatureValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                        {ev.signatureValid ? 'Valid HMAC' : 'Rejected'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs capitalize text-slate-600 dark:text-slate-400">{ev.status}</td>
                    <td className="px-5 py-3 text-right text-xs text-slate-500">{formatRelativeTime(ev.receivedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
