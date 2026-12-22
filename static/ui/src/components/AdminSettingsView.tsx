import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  PricingSnapshot,
  ProjectWorkspaceConfig,
  Role,
  RoleOverride,
} from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';

export interface GatewayHealthStatus {
  reachable: boolean;
  status: 'ok' | 'unavailable';
  litellmConfigured: boolean;
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
  checkedAt: string;
  message?: string;
}

export interface AdminSettingsViewProps {
  role: Role;
}

function formatRate(usdPerMillion: number): string {
  return `$${usdPerMillion.toFixed(4)}`;
}

function StatusBadge({ enabled, trueLabel, falseLabel }: { enabled: boolean; trueLabel: string; falseLabel: string }) {
  return (
    <span
      className={`budget-status-badge ${enabled ? 'budget-status-badge--ok' : 'budget-status-badge--inactive'}`}
    >
      {enabled ? trueLabel : falseLabel}
    </span>
  );
}

export function AdminSettingsView({ role }: AdminSettingsViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [health, setHealth] = useState<GatewayHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [snapshots, setSnapshots] = useState<PricingSnapshot[]>([]);
  const [backingModel, setBackingModel] = useState('');
  const [inputRate, setInputRate] = useState('');
  const [outputRate, setOutputRate] = useState('');
  const [cachedRate, setCachedRate] = useState('0');
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);

  const [overrides, setOverrides] = useState<RoleOverride[]>([]);
  const [overrideAccountId, setOverrideAccountId] = useState('');
  const [overrideDisplayName, setOverrideDisplayName] = useState('');
  const [overrideRole, setOverrideRole] = useState<Role>('Manager');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [savingOverride, setSavingOverride] = useState(false);

  const [workspaces, setWorkspaces] = useState<ProjectWorkspaceConfig[]>([]);
  const [workspaceProjectKey, setWorkspaceProjectKey] = useState('');
  const [workspaceRepoPath, setWorkspaceRepoPath] = useState('');
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  const [demoBusy, setDemoBusy] = useState(false);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const result = await invokeResolver<GatewayHealthStatus>('getGatewayHealth');
      setHealth(result ?? null);
    } catch (err) {
      setHealth({
        reachable: false,
        status: 'unavailable',
        litellmConfigured: false,
        geminiConfigured: false,
        anthropicConfigured: false,
        openaiConfigured: false,
        checkedAt: new Date().toISOString(),
        message: err instanceof Error ? err.message : 'Unable to check gateway health.',
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, snapshotRows, overrideRows, workspaceRows] = await Promise.all([
        invokeResolver<GatewayHealthStatus>('getGatewayHealth'),
        invokeResolver<PricingSnapshot[]>('listAllPricingSnapshots'),
        invokeResolver<RoleOverride[]>('listRoleOverrides'),
        invokeResolver<ProjectWorkspaceConfig[]>('listProjectWorkspaces'),
      ]);
      setHealth(healthRes ?? null);
      setSnapshots(Array.isArray(snapshotRows) ? snapshotRows : []);
      setOverrides(Array.isArray(overrideRows) ? overrideRows : []);
      setWorkspaces(Array.isArray(workspaceRows) ? workspaceRows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Admin Settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === 'Admin') {
      void loadAll();
    }
  }, [role, loadAll]);

  if (role !== 'Admin') {
    return (
      <section className="card" data-testid="admin-access-required">
        <h2 className="section-title">Admin Settings</h2>
        <div className="alert alert--error" role="alert">
          <strong>Admin access required.</strong> Only users with the Admin Role can view or edit
          gateway status, Pricing Snapshots, Role overrides, or project workspace paths. Current
          Role: {role}.
        </div>
      </section>
    );
  }

  async function handlePublishSnapshot(event: FormEvent) {
    event.preventDefault();
    setPricingError(null);
    const trimmedModel = backingModel.trim();
    const parsedInput = Number(inputRate);
    const parsedOutput = Number(outputRate);
    const parsedCached = Number(cachedRate);

    if (!trimmedModel) {
      setPricingError('Backing Model is required.');
      return;
    }
    if (
      !Number.isFinite(parsedInput) ||
      parsedInput < 0 ||
      !Number.isFinite(parsedOutput) ||
      parsedOutput < 0 ||
      !Number.isFinite(parsedCached) ||
      parsedCached < 0
    ) {
      setPricingError('Token rates must be non-negative numbers (USD per 1M tokens).');
      return;
    }

    setSavingPricing(true);
    try {
      await invokeResolver<PricingSnapshot>('createPricingSnapshotVersion', {
        backingModel: trimmedModel,
        inputPerMillionUsd: parsedInput,
        outputPerMillionUsd: parsedOutput,
        cachedPerMillionUsd: parsedCached,
      });
      setBackingModel('');
      setInputRate('');
      setOutputRate('');
      setCachedRate('0');
      const rows = await invokeResolver<PricingSnapshot[]>('listAllPricingSnapshots');
      setSnapshots(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setPricingError(err instanceof Error ? err.message : 'Unable to publish Pricing Snapshot.');
    } finally {
      setSavingPricing(false);
    }
  }

  async function handleAddOverride(event: FormEvent) {
    event.preventDefault();
    setOverrideError(null);
    const trimmedAccount = overrideAccountId.trim();
    if (!trimmedAccount) {
      setOverrideError('Account ID is required.');
      return;
    }

    setSavingOverride(true);
    try {
      await invokeResolver<RoleOverride>('setRoleOverride', {
        accountId: trimmedAccount,
        displayName: overrideDisplayName.trim() || undefined,
        role: overrideRole,
      });
      setOverrideAccountId('');
      setOverrideDisplayName('');
      setOverrideRole('Manager');
      const rows = await invokeResolver<RoleOverride[]>('listRoleOverrides');
      setOverrides(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setOverrideError(err instanceof Error ? err.message : 'Unable to save Role override.');
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleRemoveOverride(accountId: string) {
    setOverrideError(null);
    try {
      await invokeResolver('removeRoleOverride', { accountId });
      const rows = await invokeResolver<RoleOverride[]>('listRoleOverrides');
      setOverrides(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setOverrideError(err instanceof Error ? err.message : 'Unable to remove Role override.');
    }
  }

  async function handleSaveWorkspace(event: FormEvent) {
    event.preventDefault();
    setWorkspaceError(null);
    const trimmedProject = workspaceProjectKey.trim().toUpperCase();
    const trimmedPath = workspaceRepoPath.trim();
    if (!trimmedProject) {
      setWorkspaceError('Project key is required.');
      return;
    }
    if (!trimmedPath) {
      setWorkspaceError('Repository workspace path is required.');
      return;
    }

    setSavingWorkspace(true);
    try {
      await invokeResolver<ProjectWorkspaceConfig>('setProjectWorkspace', {
        projectKey: trimmedProject,
        repoPath: trimmedPath,
      });
      setWorkspaceProjectKey('');
      setWorkspaceRepoPath('');
      const rows = await invokeResolver<ProjectWorkspaceConfig[]>('listProjectWorkspaces');
      setWorkspaces(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Unable to save workspace path.');
    } finally {
      setSavingWorkspace(false);
    }
  }

  async function handleRemoveWorkspace(projectKey: string) {
    setWorkspaceError(null);
    try {
      await invokeResolver('removeProjectWorkspace', { projectKey });
      const rows = await invokeResolver<ProjectWorkspaceConfig[]>('listProjectWorkspaces');
      setWorkspaces(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Unable to remove workspace path.');
    }
  }

  async function handleSeedDemoData() {
    setDemoBusy(true);
    setDemoError(null);
    setDemoMessage(null);
    try {
      const result = await invokeResolver<{
        runsSeeded: number;
        activeRunsSeeded: number;
        spendEntriesSeeded: number;
        budgetsSeeded: number;
      }>('seedDemoData');
      setDemoMessage(
        `Loaded demo dataset: ${result.spendEntriesSeeded} Spend Entries, ${result.activeRunsSeeded} Active Agent Runs, and ${result.budgetsSeeded} Budgets across 5 employees & 2 projects (KAN + PLAT).`
      );
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to load demo data.');
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleClearDemoData() {
    setDemoBusy(true);
    setDemoError(null);
    setDemoMessage(null);
    try {
      await invokeResolver('clearDemoData');
      setDemoMessage('Cleared all demo records. Your real runs and Budgets remain untouched.');
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to clear demo data.');
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="budgets-view" data-testid="admin-settings-view">
      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Gateway Connectivity Status</h2>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => void loadHealth()}
            disabled={checkingHealth}
          >
            {checkingHealth ? 'Checking...' : 'Refresh Status'}
          </button>
        </div>

        <p className="helper-text mb-8">
          Boolean configuration flags reported by Forge Remote <span className="mono">/health</span>.
          API keys and secrets are never displayed in Jira.
        </p>

        {loading && !health ? (
          <p className="loading-state">Checking gateway connectivity...</p>
        ) : health ? (
          <>
            <div className="totals-row" data-testid="gateway-health-badges">
              <span className="total-chip">
                Remote:{' '}
                <StatusBadge
                  enabled={health.reachable}
                  trueLabel="Reachable"
                  falseLabel="Unavailable"
                />
              </span>
              <span className="total-chip">
                LiteLLM:{' '}
                <StatusBadge
                  enabled={health.litellmConfigured}
                  trueLabel="Configured"
                  falseLabel="Not Configured"
                />
              </span>
              <span className="total-chip">
                Gemini:{' '}
                <StatusBadge
                  enabled={health.geminiConfigured}
                  trueLabel="Configured"
                  falseLabel="Not Configured"
                />
              </span>
              <span className="total-chip">
                Anthropic:{' '}
                <StatusBadge
                  enabled={health.anthropicConfigured}
                  trueLabel="Configured"
                  falseLabel="Not Configured"
                />
              </span>
              <span className="total-chip">
                OpenAI:{' '}
                <StatusBadge
                  enabled={health.openaiConfigured}
                  trueLabel="Configured"
                  falseLabel="Not Configured"
                />
              </span>
            </div>
            {health.message && (
              <p className="helper-text mt-8">{health.message}</p>
            )}
          </>
        ) : null}
      </section>

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Versioned Pricing Snapshots</h2>
        </div>
        <p className="helper-text mb-8">
          Publishing a new version archives the previous active rate table for that Backing Model.
          Historical Spend Entries remain immutable and retain the Pricing Snapshot referenced when
          they were recorded.
        </p>

        <form onSubmit={(e) => void handlePublishSnapshot(e)} className="run-form mb-8">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Backing Model</span>
              <input
                aria-label="Backing Model"
                type="text"
                value={backingModel}
                onChange={(e) => setBackingModel(e.target.value)}
                placeholder="e.g. gemini/gemini-2.5-flash"
                disabled={savingPricing}
              />
            </label>
            <label className="field">
              <span className="field__label">Input ($/1M tokens)</span>
              <input
                aria-label="Input ($/1M tokens)"
                type="number"
                step="0.0001"
                min="0"
                value={inputRate}
                onChange={(e) => setInputRate(e.target.value)}
                placeholder="0.15"
                disabled={savingPricing}
              />
            </label>
            <label className="field">
              <span className="field__label">Output ($/1M tokens)</span>
              <input
                aria-label="Output ($/1M tokens)"
                type="number"
                step="0.0001"
                min="0"
                value={outputRate}
                onChange={(e) => setOutputRate(e.target.value)}
                placeholder="0.60"
                disabled={savingPricing}
              />
            </label>
            <label className="field">
              <span className="field__label">Cached ($/1M tokens)</span>
              <input
                aria-label="Cached ($/1M tokens)"
                type="number"
                step="0.0001"
                min="0"
                value={cachedRate}
                onChange={(e) => setCachedRate(e.target.value)}
                placeholder="0.0375"
                disabled={savingPricing}
              />
            </label>
          </div>
          {pricingError && (
            <div className="alert alert--error" role="alert">
              {pricingError}
            </div>
          )}
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={savingPricing}>
              {savingPricing ? 'Publishing...' : 'Publish New Version'}
            </button>
          </div>
        </form>

        {loading && snapshots.length === 0 ? (
          <p className="loading-state">Loading Pricing Snapshots...</p>
        ) : snapshots.length === 0 ? (
          <p className="empty-state">No Pricing Snapshots found.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Backing Model</th>
                  <th>Version</th>
                  <th>Input / 1M</th>
                  <th>Output / 1M</th>
                  <th>Cached / 1M</th>
                  <th>Status</th>
                  <th>Created By</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((snap) => (
                  <tr key={snap.id} className={!snap.isActive ? 'row-inactive' : ''}>
                    <td className="mono">{snap.backingModel}</td>
                    <td className="mono">v{snap.version}</td>
                    <td className="mono">{formatRate(snap.inputPerMillionUsd)}</td>
                    <td className="mono">{formatRate(snap.outputPerMillionUsd)}</td>
                    <td className="mono">{formatRate(snap.cachedPerMillionUsd)}</td>
                    <td>
                      <StatusBadge
                        enabled={snap.isActive}
                        trueLabel="Active"
                        falseLabel="Archived"
                      />
                    </td>
                    <td className="mono muted">{snap.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Role Overrides</h2>
        </div>
        <p className="helper-text mb-8">
          Explicit Role overrides take precedence over Jira permission lookups. Changes are recorded
          as append-only Audit Events.
        </p>

        <form onSubmit={(e) => void handleAddOverride(e)} className="run-form mb-8">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Account ID</span>
              <input
                aria-label="Account ID"
                type="text"
                value={overrideAccountId}
                onChange={(e) => setOverrideAccountId(e.target.value)}
                placeholder="e.g. acc-grace"
                disabled={savingOverride}
              />
            </label>
            <label className="field">
              <span className="field__label">Display Name (optional)</span>
              <input
                aria-label="Display Name"
                type="text"
                value={overrideDisplayName}
                onChange={(e) => setOverrideDisplayName(e.target.value)}
                placeholder="e.g. Grace Hopper"
                disabled={savingOverride}
              />
            </label>
            <label className="field">
              <span className="field__label">Override Role</span>
              <select
                aria-label="Override Role"
                value={overrideRole}
                onChange={(e) => setOverrideRole(e.target.value as Role)}
                disabled={savingOverride}
              >
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="Member">Member</option>
              </select>
            </label>
          </div>
          {overrideError && (
            <div className="alert alert--error" role="alert">
              {overrideError}
            </div>
          )}
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={savingOverride}>
              {savingOverride ? 'Saving...' : 'Save Role Override'}
            </button>
          </div>
        </form>

        {overrides.length === 0 ? (
          <p className="empty-state">No Role overrides configured.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Role</th>
                  <th>Updated By</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {overrides.map((ov) => (
                  <tr key={ov.accountId}>
                    <td>
                      <div className="target-cell">
                        <strong>{ov.displayName ?? ov.accountId}</strong>
                        <span className="mono muted">{ov.accountId}</span>
                      </div>
                    </td>
                    <td>
                      <span className="role-pill">{ov.role}</span>
                    </td>
                    <td className="mono muted">{ov.updatedBy}</td>
                    <td>
                      <button
                        type="button"
                        className="link-button link-button--danger"
                        onClick={() => void handleRemoveOverride(ov.accountId)}
                      >
                        Remove Override
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Project Workspace Paths</h2>
        </div>
        <p className="helper-text mb-8">
          Optional local or git repository paths passed to Forge Remote for coding Agent Runs on
          each Jira Project.
        </p>

        <form onSubmit={(e) => void handleSaveWorkspace(e)} className="run-form mb-8">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Project Key</span>
              <input
                aria-label="Project Key"
                type="text"
                value={workspaceProjectKey}
                onChange={(e) => setWorkspaceProjectKey(e.target.value)}
                placeholder="e.g. PLAT"
                disabled={savingWorkspace}
              />
            </label>
            <label className="field">
              <span className="field__label">Repository Path</span>
              <input
                aria-label="Repository Path"
                type="text"
                value={workspaceRepoPath}
                onChange={(e) => setWorkspaceRepoPath(e.target.value)}
                placeholder="e.g. /workspaces/platform-api"
                disabled={savingWorkspace}
              />
            </label>
          </div>
          {workspaceError && (
            <div className="alert alert--error" role="alert">
              {workspaceError}
            </div>
          )}
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={savingWorkspace}>
              {savingWorkspace ? 'Saving...' : 'Save Workspace Path'}
            </button>
          </div>
        </form>

        {workspaces.length === 0 ? (
          <p className="empty-state">No project workspace paths configured.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Repository Path</th>
                  <th>Updated By</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {workspaces.map((ws) => (
                  <tr key={ws.projectKey}>
                    <td className="mono">{ws.projectKey}</td>
                    <td className="mono">{ws.repoPath}</td>
                    <td className="mono muted">{ws.updatedBy}</td>
                    <td>
                      <button
                        type="button"
                        className="link-button link-button--danger"
                        onClick={() => void handleRemoveWorkspace(ws.projectKey)}
                      >
                        Remove Path
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" data-testid="demo-dataset-section">
        <div className="section-header">
          <h2 className="section-title">Demo Dataset</h2>
        </div>
        <p className="muted mb-8">
          Populate realistic team activity (5 employees across <code>KAN</code> and{' '}
          <code>PLAT</code>, Actual / Estimated / Simulated runs, 2 active Agent Runs, and 2 Budget
          Alerts) for demos. Demo rows use dedicated <code>demo-</code> IDs and never remove your real
          records when cleared.
        </p>
        {demoMessage && (
          <div className="alert alert--success mb-8" role="status">
            {demoMessage}
          </div>
        )}
        {demoError && (
          <div className="alert alert--error mb-8" role="alert">
            {demoError}
          </div>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleSeedDemoData()}
            disabled={demoBusy}
          >
            {demoBusy ? 'Working...' : 'Load Demo Data'}
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => void handleClearDemoData()}
            disabled={demoBusy}
          >
            Clear Demo Data
          </button>
        </div>
      </section>
    </div>
  );
}
