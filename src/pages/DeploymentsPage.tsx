import {
  ExternalLink,
  Loader2,
  Rocket,
  RotateCcw,
} from 'lucide-react';
import { useState } from 'react';
import { StatusIndicator } from '../components/StatusBadge';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type {
  Build,
  DeployProvider,
  Deployment,
  EnvironmentType,
  IntegrationStatus,
  Project,
} from '../types';

interface DeploymentsPageProps {
  projects: Project[];
  builds: Build[];
  deployments: Deployment[];
  integrationStatus: IntegrationStatus | null;
  onRefresh: () => void;
}

export function DeploymentsPage({
  projects,
  builds,
  deployments,
  integrationStatus,
  onRefresh,
}: DeploymentsPageProps) {
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [environment, setEnvironment] = useState<EnvironmentType>('production');
  const [provider, setProvider] = useState<DeployProvider>('vercel');
  const [deploying, setDeploying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedProject = projects.find((p) => p.id === projectId) || projects[0];
  const passingBuilds = selectedProject
    ? builds.filter((b) => b.projectId === selectedProject.id && b.status === 'successful')
    : [];

  const handleDeploy = async () => {
    if (!selectedProject) return;
    setDeploying(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ deployment: Deployment }>('/api/deployments', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProject.id,
          environment,
          provider,
          buildId: passingBuilds[0]?.id,
        }),
      });
      setFeedback({
        type: 'ok',
        text: res.deployment.isDemo
          ? `Saved demo deployment record for ${selectedProject.name} (${environment}). Configure Vercel or Render secrets for live deploys.`
          : `Triggered real ${provider} deployment for ${selectedProject.name}.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Deployment failed.' });
    } finally {
      setDeploying(false);
    }
  };

  const handleRollback = async (dep: Deployment) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/deployments/${dep.id}/rollback`, { method: 'POST' });
      setFeedback({
        type: 'ok',
        text: dep.isDemo
          ? `Demo rollback to commit ${dep.commitSha} completed.`
          : `Rollback initiated to ${dep.commitSha}.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Rollback failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Deployment Management
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Deploy verified builds to Vercel or Render. Deployments are blocked unless build and automated test stages succeed.
        </p>
      </div>

      {/* Provider Integration Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">Vercel</h3>
            <span className={`text-xs font-medium ${integrationStatus?.vercelConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {integrationStatus?.vercelConfigured ? 'Token configured' : 'Setup required'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Add <code className="font-mono">VERCEL_TOKEN</code> (and optional <code className="font-mono">VERCEL_TEAM_ID</code>) in server secrets to call the official Vercel Deployments API for production and preview releases.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">Render</h3>
            <span className={`text-xs font-medium ${integrationStatus?.renderConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {integrationStatus?.renderConfigured ? 'API key configured' : 'Setup required'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Add <code className="font-mono">RENDER_API_KEY</code> in server secrets and configure your Render Service ID on each project to trigger authenticated Render API deployments.
          </p>
        </div>
      </div>

      {/* Trigger Deployment Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6">
        <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white mb-4">
          Trigger New Deployment
        </h3>
        {projects.length === 0 ? (
          <p className="text-sm text-slate-500">Create a project and run a passing build first.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Project</label>
              <select
                value={selectedProject?.id || ''}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Provider</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as DeployProvider)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="vercel">Vercel</option>
                <option value="render">Render</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Environment</label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="production">Production</option>
                <option value="preview">Preview</option>
              </select>
            </div>
            <button
              type="button"
              disabled={deploying || passingBuilds.length === 0}
              onClick={handleDeploy}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer h-[38px]"
            >
              {deploying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              <span>{selectedProject?.isDemo ? 'Run demo deploy' : 'Deploy build'}</span>
            </button>
          </div>
        )}
        {selectedProject && passingBuilds.length === 0 && (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
            No successful build available yet for {selectedProject.name}. Deployment requires passing build and test stages.
          </p>
        )}
        {feedback && (
          <p
            role="status"
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* Active Deployments List */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Latest Deployments
          </h3>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {deployments.slice(0, 8).map((dep) => (
            <div key={dep.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <p className="font-medium text-sm text-slate-900 dark:text-white">{dep.projectName}</p>
                  <StatusIndicator status={dep.status} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                  {dep.commitSha} · {dep.branch} · {dep.provider} · {dep.environment} · {formatRelativeTime(dep.createdAt)}
                  {dep.isDemo ? ' · Demo record' : ''}
                </p>
                {dep.note && <p className="text-xs text-slate-500 mt-0.5">{dep.note}</p>}
              </div>
              <div className="flex items-center gap-2.5">
                {dep.deploymentUrl && !dep.isDemo && (
                  <a
                    href={dep.deploymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>Open URL</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
                {dep.status === 'successful' && (
                  <button
                    type="button"
                    onClick={() => handleRollback(dep)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rollback here</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
