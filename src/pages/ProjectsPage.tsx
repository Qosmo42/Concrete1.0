import {
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type {
  DeployProvider,
  EnvironmentType,
  FrameworkType,
  PackageManager,
  Project,
} from '../types';

interface ProjectsPageProps {
  projects: Project[];
  onRefresh: () => void;
}

const FRAMEWORKS: Array<{ value: FrameworkType; label: string; defaultBuild: string; defaultTest: string; defaultOut: string }> = [
  { value: 'react', label: 'React', defaultBuild: 'npm run build', defaultTest: 'npm test', defaultOut: 'build' },
  { value: 'nextjs', label: 'Next.js', defaultBuild: 'npm run build', defaultTest: 'npm test', defaultOut: '.next' },
  { value: 'vite', label: 'Vite', defaultBuild: 'npm run build', defaultTest: 'npm test -- --run', defaultOut: 'dist' },
  { value: 'nodejs', label: 'Node.js', defaultBuild: 'npm run build', defaultTest: 'npm test', defaultOut: 'dist' },
  { value: 'html', label: 'HTML / CSS / JS', defaultBuild: 'echo "Static assets ready"', defaultTest: 'npx htmlhint "**/*.html"', defaultOut: '.' },
  { value: 'python', label: 'Python', defaultBuild: 'python -m compileall .', defaultTest: 'pytest', defaultOut: '.' },
];

export function ProjectsPage({ projects, onRefresh }: ProjectsPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repoOwner, setRepoOwner] = useState('');
  const [repoName, setRepoName] = useState('');
  const [defaultBranch, setDefaultBranch] = useState('main');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [framework, setFramework] = useState<FrameworkType>('vite');
  const [packageManager, setPackageManager] = useState<PackageManager>('npm');
  const [installCommand, setInstallCommand] = useState('npm ci');
  const [testCommand, setTestCommand] = useState('npm test');
  const [buildCommand, setBuildCommand] = useState('npm run build');
  const [outputDirectory, setOutputDirectory] = useState('dist');
  const [deployProvider, setDeployProvider] = useState<DeployProvider>('vercel');
  const [providerProjectId, setProviderProjectId] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentType>('production');
  const [hasDockerfile, setHasDockerfile] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setRepoOwner('');
    setRepoName('');
    setDefaultBranch('main');
    setVisibility('public');
    setFramework('vite');
    setPackageManager('npm');
    setInstallCommand('npm ci');
    setTestCommand('npm test -- --run');
    setBuildCommand('npm run build');
    setOutputDirectory('dist');
    setDeployProvider('vercel');
    setProviderProjectId('');
    setEnvironment('production');
    setHasDockerfile(false);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setName(p.name);
    setDescription(p.description);
    setRepoOwner(p.repoOwner);
    setRepoName(p.repoName);
    setDefaultBranch(p.defaultBranch);
    setVisibility(p.visibility);
    setFramework(p.framework);
    setPackageManager(p.packageManager);
    setInstallCommand(p.installCommand);
    setTestCommand(p.testCommand);
    setBuildCommand(p.buildCommand);
    setOutputDirectory(p.outputDirectory);
    setDeployProvider(p.deployProvider);
    setProviderProjectId(p.providerProjectId || '');
    setEnvironment(p.environment);
    setHasDockerfile(p.hasDockerfile);
    setError(null);
    setModalOpen(true);
  };

  const handleFrameworkChange = (fw: FrameworkType) => {
    setFramework(fw);
    const meta = FRAMEWORKS.find((f) => f.value === fw);
    if (meta) {
      setBuildCommand(meta.defaultBuild);
      setTestCommand(meta.defaultTest);
      setOutputDirectory(meta.defaultOut);
      if (fw === 'python') {
        setPackageManager('pip');
        setInstallCommand('pip install -r requirements.txt');
        setDeployProvider('render');
      } else if (fw === 'html') {
        setPackageManager('none');
        setInstallCommand('echo "No dependencies"');
      } else if (packageManager === 'pip' || packageManager === 'none') {
        setPackageManager('npm');
        setInstallCommand('npm ci');
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        description,
        repoOwner,
        repoName,
        defaultBranch,
        visibility,
        framework,
        packageManager,
        installCommand,
        testCommand,
        buildCommand,
        outputDirectory,
        deployProvider,
        providerProjectId: providerProjectId || undefined,
        environment,
        hasDockerfile,
      };
      if (editing) {
        await apiFetch(`/api/projects/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/projects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Project) => {
    try {
      await apiFetch(`/api/projects/${p.id}`, { method: 'DELETE' });
      onRefresh();
    } catch {
      // Surface inline error next refresh
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Projects
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Configure connected GitHub repositories, build and test commands, framework detection, and deployment targets.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Project</span>
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-12 text-center">
          <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
            No projects configured yet
          </p>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Import a repository from GitHub Integration or add your first project manually to generate a 7-stage CI/CD pipeline.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add First Project</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {projects.map((p) => (
            <article
              key={p.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white truncate">
                      {p.name}
                    </h3>
                    <a
                      href={p.repoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline mt-0.5"
                    >
                      <span>{p.repoFullName}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      aria-label={`Edit ${p.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {p.description && (
                  <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {p.description}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Framework:</span>{' '}
                    <span className="font-medium text-slate-900 dark:text-slate-200">{p.framework}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Package manager:</span>{' '}
                    <span className="font-medium text-slate-900 dark:text-slate-200">{p.packageManager}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Build:</span>{' '}
                    <code className="font-mono text-slate-800 dark:text-slate-200">{p.buildCommand}</code>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Test:</span>{' '}
                    <code className="font-mono text-slate-800 dark:text-slate-200">{p.testCommand}</code>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
                <span>
                  {p.deployProvider} · {p.environment} · branch <code className="font-mono">{p.defaultBranch}</code>
                  {p.hasDockerfile ? ' · Dockerfile' : ''}
                  {p.isDemo ? ' · Demo' : ''}
                </span>
                <span>{formatRelativeTime(p.lastCommitDate)}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scroll rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {editing ? 'Edit Project Settings' : 'Add New Project'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Project name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="My Portfolio App"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Default branch</label>
                  <input
                    required
                    value={defaultBranch}
                    onChange={(e) => setDefaultBranch(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Repository owner</label>
                  <input
                    required
                    value={repoOwner}
                    onChange={(e) => setRepoOwner(e.target.value)}
                    placeholder="octocat"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Repository name</label>
                  <input
                    required
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    placeholder="deployflow-app"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short description of this application"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Framework</label>
                  <select
                    value={framework}
                    onChange={(e) => handleFrameworkChange(e.target.value as FrameworkType)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    {FRAMEWORKS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Package manager</label>
                  <select
                    value={packageManager}
                    onChange={(e) => setPackageManager(e.target.value as PackageManager)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    {(['npm', 'pnpm', 'yarn', 'bun', 'pip', 'none'] as PackageManager[]).map((pm) => (
                      <option key={pm} value={pm}>{pm}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Visibility</label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    <option value="public">Public</option>
                    <option value="private">Private</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Install command</label>
                  <input
                    value={installCommand}
                    onChange={(e) => setInstallCommand(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Test command</label>
                  <input
                    value={testCommand}
                    onChange={(e) => setTestCommand(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Build command</label>
                  <input
                    value={buildCommand}
                    onChange={(e) => setBuildCommand(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Output directory</label>
                  <input
                    value={outputDirectory}
                    onChange={(e) => setOutputDirectory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Provider</label>
                  <select
                    value={deployProvider}
                    onChange={(e) => setDeployProvider(e.target.value as DeployProvider)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    <option value="vercel">Vercel</option>
                    <option value="render">Render</option>
                    <option value="github-pages">GitHub Pages</option>
                    <option value="docker">Docker</option>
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
                    <option value="development">Development</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Provider Service ID</label>
                  <input
                    value={providerProjectId}
                    onChange={(e) => setProviderProjectId(e.target.value)}
                    placeholder="Optional (Render srv-...)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasDockerfile}
                  onChange={(e) => setHasDockerfile(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Include Dockerfile / container build support</span>
              </label>

              {error && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
