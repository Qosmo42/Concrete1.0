import {
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Play,
  Power,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { StatusIndicator } from '../components/StatusBadge';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { Build, Pipeline, Project } from '../types';

interface PipelinesPageProps {
  pipelines: Pipeline[];
  projects: Project[];
  builds: Build[];
  onRefresh: () => void;
  onTriggerPipeline: (pipelineId: string) => void;
  onSelectBuild: (buildId: string) => void;
}

export function PipelinesPage({
  pipelines,
  projects,
  builds,
  onRefresh,
  onTriggerPipeline,
  onSelectBuild,
}: PipelinesPageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(pipelines[0]?.id || null);
  const [yamlModal, setYamlModal] = useState<{ filePath: string; yaml: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const activePipeline = pipelines.find((p) => p.id === selectedId) || pipelines[0] || null;
  const activeProject = activePipeline
    ? projects.find((pr) => pr.id === activePipeline.projectId)
    : null;
  const latestBuild = activePipeline
    ? builds.find((b) => b.pipelineId === activePipeline.id)
    : null;

  const handleToggleEnabled = async (pip: Pipeline) => {
    setSaving(true);
    try {
      await apiFetch(`/api/pipelines/${pip.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !pip.enabled }),
      });
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDocker = async (pip: Pipeline) => {
    const nextDocker = !pip.includeDockerBuild;
    const nextStages = pip.stages.map((s) =>
      s.key === 'docker' ? { ...s, enabled: nextDocker } : s,
    );
    setSaving(true);
    try {
      await apiFetch(`/api/pipelines/${pip.id}`, {
        method: 'PUT',
        body: JSON.stringify({ includeDockerBuild: nextDocker, stages: nextStages }),
      });
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStageCommand = async (pip: Pipeline, stageId: string, command: string) => {
    const nextStages = pip.stages.map((s) => (s.id === stageId ? { ...s, command } : s));
    await apiFetch(`/api/pipelines/${pip.id}`, {
      method: 'PUT',
      body: JSON.stringify({ stages: nextStages }),
    });
    onRefresh();
  };

  const handleOpenYaml = async (pip: Pipeline) => {
    try {
      const data = await apiFetch<{ filePath: string; yaml: string }>(`/api/pipelines/${pip.id}/yaml`);
      setYamlModal(data);
    } catch {
      // Ignore error
    }
  };

  const handleCopyYaml = async () => {
    if (!yamlModal) return;
    await navigator.clipboard.writeText(yamlModal.yaml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadYaml = () => {
    if (!yamlModal) return;
    const blob = new Blob([yamlModal.yaml], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = yamlModal.filePath.split('/').pop() || 'deployflow.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Pipeline Builder
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Configure 7-stage automated workflows and generate ready-to-commit GitHub Actions YAML files.
          </p>
        </div>
      </div>

      {pipelines.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-12 text-center text-sm text-slate-500">
          Add a project first to automatically create its 7-stage CI/CD pipeline.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Pipeline Selector List */}
          <div className="lg:col-span-4 space-y-2.5">
            {pipelines.map((pip) => {
              const selected = activePipeline?.id === pip.id;
              return (
                <button
                  key={pip.id}
                  type="button"
                  onClick={() => setSelectedId(pip.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-slate-900 dark:text-white truncate">{pip.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                        {pip.branch} · {pip.deployProvider}
                        {pip.isDemo ? ' · Demo' : ''}
                      </p>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${pip.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                      {pip.enabled ? 'Enabled' : 'Paused'}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    {pip.lastRunStatus ? (
                      <StatusIndicator status={pip.lastRunStatus} />
                    ) : (
                      <span className="text-slate-400">No runs yet</span>
                    )}
                    <span className="text-slate-500">{formatRelativeTime(pip.lastRunAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Pipeline Visual Editor */}
          {activePipeline && (
            <div className="lg:col-span-8 space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                      {activePipeline.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                      {activeProject?.repoFullName || 'Repository'} · {activePipeline.workflowFilePath}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenYaml(activePipeline)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Workflow YAML</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleToggleEnabled(activePipeline)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{activePipeline.enabled ? 'Disable' : 'Enable'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activePipeline.enabled}
                      onClick={() => onTriggerPipeline(activePipeline.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{activePipeline.isDemo ? 'Run demo pipeline' : 'Trigger workflow'}</span>
                    </button>
                  </div>
                </div>

                {/* Horizontal Stage Flow Summary */}
                <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-2 custom-scroll">
                  {activePipeline.stages.map((stage, idx) => {
                    const lastStage = latestBuild?.stages.find((ls) => ls.key === stage.key);
                    const status = !stage.enabled ? 'skipped' : lastStage?.status || 'pending';
                    return (
                      <div key={stage.id} className="flex items-center gap-1.5 shrink-0">
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 min-w-[132px]">
                          <p className="text-[11px] font-mono text-slate-500">0{stage.order}</p>
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate mt-0.5">
                            {stage.name.split(' ').slice(0, 2).join(' ')}
                          </p>
                          <div className="mt-1.5">
                            <StatusIndicator status={status} />
                          </div>
                        </div>
                        {idx < activePipeline.stages.length - 1 && (
                          <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Stage Toggles & Editable Commands */}
                <div className="mt-5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pb-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activePipeline.includeDockerBuild}
                      onChange={() => handleToggleDocker(activePipeline)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Enable optional Docker Image Build stage (isolated CI runner)</span>
                  </label>
                  {latestBuild && (
                    <button
                      type="button"
                      onClick={() => onSelectBuild(latestBuild.id)}
                      className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Inspect build #{latestBuild.buildNumber} logs
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                  {activePipeline.stages.map((stage) => (
                    <div key={stage.id} className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          {stage.order}. {stage.name}
                          {stage.optional && <span className="ml-1.5 text-xs font-normal text-slate-400">(Optional)</span>}
                        </p>
                      </div>
                      <div className="sm:col-span-7">
                        <input
                          defaultValue={stage.command}
                          disabled={!stage.enabled}
                          onBlur={(e) => {
                            if (e.target.value !== stage.command) {
                              handleUpdateStageCommand(activePipeline, stage.id, e.target.value);
                            }
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 disabled:opacity-50"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* YAML Viewer Modal */}
      {yamlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl border border-slate-700 bg-[#0f172a] text-slate-100">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div>
                <h3 className="font-display text-base font-semibold text-white">GitHub Actions Workflow</h3>
                <p className="font-mono text-xs text-slate-400 mt-0.5">{yamlModal.filePath}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyYaml}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadYaml}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download .yml</span>
                </button>
                <button
                  type="button"
                  onClick={() => setYamlModal(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  aria-label="Close YAML preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto custom-scroll p-5 font-mono text-xs leading-relaxed text-slate-200">
              {yamlModal.yaml}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
