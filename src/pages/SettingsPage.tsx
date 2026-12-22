import { CheckCircle2, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type {
  AuditLog,
  EnvVarView,
  EnvironmentType,
  IntegrationStatus,
  Project,
  PublicUser,
} from '../types';

interface SettingsPageProps {
  user: PublicUser;
  projects: Project[];
  integrationStatus: IntegrationStatus | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onRefreshUser: () => void;
}

export function SettingsPage({
  user,
  projects,
  integrationStatus,
  darkMode,
  onToggleTheme,
  onRefreshUser,
}: SettingsPageProps) {
  const [name, setName] = useState(user.name);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [envVars, setEnvVars] = useState<EnvVarView[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [envProjectId, setEnvProjectId] = useState(projects[0]?.id || '');
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [envScope, setEnvScope] = useState<EnvironmentType>('production');
  const [envIsSecret, setEnvIsSecret] = useState(true);
  const [envMsg, setEnvMsg] = useState<string | null>(null);

  const loadSettingsData = async () => {
    try {
      const [evRes, audRes] = await Promise.all([
        apiFetch<{ variables: EnvVarView[] }>('/api/env'),
        apiFetch<{ logs: AuditLog[] }>('/api/audit-logs'),
      ]);
      setEnvVars(evRes.variables);
      setAuditLogs(audRes.logs);
    } catch {
      // Ignore transient errors
    }
  };

  useEffect(() => {
    loadSettingsData();
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name }),
      });
      setProfileMsg('Profile updated.');
      onRefreshUser();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleAddEnv = async (e: FormEvent) => {
    e.preventDefault();
    setEnvMsg(null);
    if (!envProjectId) {
      setEnvMsg('Select a project first.');
      return;
    }
    try {
      await apiFetch('/api/env', {
        method: 'POST',
        body: JSON.stringify({
          projectId: envProjectId,
          key: envKey.toUpperCase(),
          value: envValue,
          environment: envScope,
          isSecret: envIsSecret,
        }),
      });
      setEnvKey('');
      setEnvValue('');
      setEnvMsg('Environment variable encrypted and stored server-side.');
      loadSettingsData();
    } catch (err) {
      setEnvMsg(err instanceof Error ? err.message : 'Failed to save variable.');
    }
  };

  const handleDeleteEnv = async (id: string) => {
    await apiFetch(`/api/env/${id}`, { method: 'DELETE' });
    loadSettingsData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Settings & Secrets
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Manage your account profile, encrypted environment variables, theme preference, and security audit logs.
        </p>
      </div>

      {/* Profile & Appearance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">User Profile</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Display name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
            <input
              disabled
              value={user.email}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-500"
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Save profile
            </button>
            {profileMsg && <span className="text-xs text-emerald-700 dark:text-emerald-400">{profileMsg}</span>}
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
            Appearance & Server Integrations
          </h3>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">Workspace theme</p>
              <p className="text-xs text-slate-500">Switch between light and dark dashboard surfaces.</p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? 'Use light mode' : 'Use dark mode'}
            </button>
          </div>
          <ul className="space-y-2 text-xs">
            {[
              { label: 'GitHub OAuth credentials', ok: integrationStatus?.githubOAuthConfigured },
              { label: 'GitHub Webhook HMAC secret', ok: integrationStatus?.githubWebhookConfigured },
              { label: 'Vercel deployment token', ok: integrationStatus?.vercelConfigured },
              { label: 'Render API key', ok: integrationStatus?.renderConfigured },
              { label: 'Custom AES-256 encryption key', ok: integrationStatus?.encryptionKeyConfigured },
            ].map((row) => (
              <li key={row.label} className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                <span className={row.ok ? 'text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1' : 'text-amber-700 dark:text-amber-400'}>
                  {row.ok && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  {row.ok ? 'Configured' : 'Not set'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Environment Variables & Secrets */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Environment Variables & Secrets</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Values marked secret are encrypted with AES-256-GCM at rest, masked in API responses, and redacted from logs.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddEnv} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Project</label>
            <select
              value={envProjectId}
              onChange={(e) => setEnvProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">KEY</label>
            <input
              required
              value={envKey}
              onChange={(e) => setEnvKey(e.target.value.toUpperCase())}
              placeholder="API_SECRET_KEY"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Value</label>
            <input
              required
              type={envIsSecret ? 'password' : 'text'}
              value={envValue}
              onChange={(e) => setEnvValue(e.target.value)}
              placeholder="Enter value"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Environment</label>
            <select
              value={envScope}
              onChange={(e) => setEnvScope(e.target.value as EnvironmentType)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <option value="production">Production</option>
              <option value="preview">Preview</option>
              <option value="development">Development</option>
            </select>
          </div>
          <div className="md:col-span-1">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer h-[34px]"
              aria-label="Add environment variable"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </form>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={envIsSecret}
            onChange={(e) => setEnvIsSecret(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>Mask and treat as sensitive secret</span>
        </label>

        {envMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{envMsg}</p>}

        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-2 pr-3">Key</th>
                <th className="py-2 px-3">Project</th>
                <th className="py-2 px-3">Environment</th>
                <th className="py-2 px-3">Value</th>
                <th className="py-2 pl-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {envVars.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No environment variables stored yet.
                  </td>
                </tr>
              ) : (
                envVars.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3 font-mono font-medium text-slate-900 dark:text-white">{v.key}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      {projects.find((p) => p.id === v.projectId)?.name || '—'}
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-600 dark:text-slate-400">{v.environment}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{v.valuePreview}</td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteEnv(v.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Delete ${v.key}`}
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Log */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Security Audit Log
          </h3>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">No audit events recorded yet.</p>
          ) : (
            auditLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-blue-700 dark:text-blue-400 mr-2">{log.action}</span>
                  <span className="text-slate-700 dark:text-slate-300">{log.detail}</span>
                </div>
                <span className="text-slate-500 shrink-0">{formatRelativeTime(log.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
