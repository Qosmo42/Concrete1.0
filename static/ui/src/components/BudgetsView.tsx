import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { BudgetScope, BudgetStatus } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';

export interface BudgetsViewProps {
  projectKey?: string | null;
}

const SCOPE_LABELS: Record<BudgetScope, string> = {
  issue: 'Jira Issue',
  employee: 'Employee',
  agent: 'Agent',
  project: 'Project',
};

const SCOPE_PLACEHOLDERS: Record<BudgetScope, string> = {
  issue: 'e.g. PLAT-42',
  employee: 'e.g. acc-ada',
  agent: 'claude or codex',
  project: 'e.g. PLAT',
};

function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

function getBudgetRowState(status: BudgetStatus): 'exhausted' | 'warning' | 'ok' {
  if (status.isExhausted) return 'exhausted';
  if (status.isWarning) return 'warning';
  return 'ok';
}

export function BudgetsView({ projectKey }: BudgetsViewProps) {
  const [statuses, setStatuses] = useState<BudgetStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [scopeFilter, setScopeFilter] = useState<'all' | BudgetScope>('all');
  const [showInactive, setShowInactive] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [scope, setScope] = useState<BudgetScope>(projectKey ? 'project' : 'issue');
  const [scopeKey, setScopeKey] = useState(projectKey ?? '');
  const [label, setLabel] = useState('');
  const [limitUsd, setLimitUsd] = useState('10');
  const [warningThresholdPct, setWarningThresholdPct] = useState('80');
  const [hardCap, setHardCap] = useState(true);

  const loadBudgets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        includeInactive: showInactive,
      };
      if (scopeFilter !== 'all') {
        payload.scope = scopeFilter;
      }
      const rows = await invokeResolver<BudgetStatus[]>('listBudgetStatuses', payload);
      setStatuses(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Budgets.');
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, showInactive]);

  useEffect(() => {
    void loadBudgets();
  }, [loadBudgets]);

  function resetForm() {
    setEditingId(null);
    setScope(projectKey ? 'project' : 'issue');
    setScopeKey(projectKey ?? '');
    setLabel('');
    setLimitUsd('10');
    setWarningThresholdPct('80');
    setHardCap(true);
    setFormError(null);
  }

  function startEdit(status: BudgetStatus) {
    setEditingId(status.budget.id);
    setScope(status.budget.scope);
    setScopeKey(status.budget.scopeKey);
    setLabel(status.budget.label);
    setLimitUsd(String(status.budget.limitUsd));
    setWarningThresholdPct(String(status.budget.warningThresholdPct));
    setHardCap(status.budget.hardCap);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsedLimit = Number(limitUsd);
    const parsedWarn = Number(warningThresholdPct);
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setFormError('USD limit must be greater than 0.');
      return;
    }
    if (!Number.isFinite(parsedWarn) || parsedWarn < 1 || parsedWarn > 100) {
      setFormError('Warning threshold must be between 1 and 100%.');
      return;
    }
    if (!editingId && !scopeKey.trim()) {
      setFormError('Target Scope Key is required.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await invokeResolver('updateBudget', {
          id: editingId,
          patch: {
            label: label.trim() || undefined,
            limitUsd: parsedLimit,
            warningThresholdPct: parsedWarn,
            hardCap,
          },
        });
      } else {
        await invokeResolver('createBudget', {
          scope,
          scopeKey: scopeKey.trim(),
          label: label.trim() || undefined,
          limitUsd: parsedLimit,
          warningThresholdPct: parsedWarn,
          hardCap,
        });
      }
      resetForm();
      await loadBudgets();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save Budget.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(id: string) {
    setError(null);
    try {
      await invokeResolver('deactivateBudget', { id });
      if (editingId === id) resetForm();
      await loadBudgets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to deactivate Budget.');
    }
  }

  async function handleToggleHardCap(status: BudgetStatus) {
    setError(null);
    try {
      await invokeResolver('updateBudget', {
        id: status.budget.id,
        patch: { hardCap: !status.budget.hardCap },
      });
      await loadBudgets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Budget cap mode.');
    }
  }

  const visibleStatuses = projectKey
    ? statuses.filter(
        (s) =>
          s.budget.scope !== 'project' ||
          s.budget.scopeKey === projectKey
      )
    : statuses;

  return (
    <div className="budgets-view">
      <section className="card">
        <div className="section-header">
          <h2 className="section-title">
            {editingId ? 'Edit Budget' : 'Create Budget'}
          </h2>
          {editingId && (
            <button type="button" className="link-button" onClick={resetForm}>
              Cancel edit
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="run-form">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Budget Scope</span>
              <select
                aria-label="Budget Scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as BudgetScope)}
                disabled={Boolean(editingId) || saving}
              >
                <option value="issue">Jira Issue (lifetime)</option>
                <option value="employee">Employee (monthly UTC)</option>
                <option value="agent">Agent (monthly UTC)</option>
                <option value="project">Project (monthly UTC)</option>
              </select>
            </label>

            <label className="field">
              <span className="field__label">Target Key</span>
              <input
                aria-label="Target Key"
                type="text"
                value={scopeKey}
                onChange={(e) => setScopeKey(e.target.value)}
                placeholder={SCOPE_PLACEHOLDERS[scope]}
                disabled={Boolean(editingId) || saving}
              />
            </label>

            <label className="field">
              <span className="field__label">Label (optional)</span>
              <input
                aria-label="Label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Q2 Platform Cap"
                disabled={saving}
              />
            </label>

            <label className="field">
              <span className="field__label">Limit (USD)</span>
              <input
                aria-label="Limit (USD)"
                type="number"
                step="0.01"
                min="0.01"
                value={limitUsd}
                onChange={(e) => setLimitUsd(e.target.value)}
                disabled={saving}
              />
            </label>

            <label className="field">
              <span className="field__label">Warning Threshold (%)</span>
              <input
                aria-label="Warning Threshold (%)"
                type="number"
                min="1"
                max="100"
                step="1"
                value={warningThresholdPct}
                onChange={(e) => setWarningThresholdPct(e.target.value)}
                disabled={saving}
              />
            </label>
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={hardCap}
              onChange={(e) => setHardCap(e.target.checked)}
              disabled={saving}
            />
            <span>Enforce hard cap (blocks new Agent Runs when available USD reaches $0)</span>
          </label>

          {formError && (
            <div className="alert alert--error" role="alert">
              {formError}
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Save Budget' : 'Create Budget'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadBudgets()}
              disabled={loading || saving}
            >
              Refresh
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Active Budgets ({visibleStatuses.length})</h2>
          <div className="filter-row">
            <select
              aria-label="Filter by Budget Scope"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | BudgetScope)}
              className="compact-select"
            >
              <option value="all">All Scopes</option>
              <option value="issue">Jira Issue</option>
              <option value="employee">Employee</option>
              <option value="agent">Agent</option>
              <option value="project">Project</option>
            </select>
            <label className="checkbox-field checkbox-field--inline">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              <span>Show inactive</span>
            </label>
          </div>
        </div>

        {error && (
          <div className="alert alert--error mb-8" role="alert">
            {error}
          </div>
        )}

        {loading && visibleStatuses.length === 0 ? (
          <p className="loading-state">Loading Budgets...</p>
        ) : visibleStatuses.length === 0 ? (
          <p className="empty-state">
            No Budgets configured yet. Create a Budget above across Jira Issue, Employee, Agent, or Project scopes.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Scope</th>
                  <th>Target</th>
                  <th>Period</th>
                  <th>Limit</th>
                  <th>Spent</th>
                  <th>Holds</th>
                  <th>Available</th>
                  <th>Utilization</th>
                  <th>Warn %</th>
                  <th>Hard Cap</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleStatuses.map((status) => {
                  const rowState = getBudgetRowState(status);
                  const pct = Math.min(100, Math.max(0, status.utilizationPct));
                  return (
                    <tr key={status.budget.id} className={!status.budget.isActive ? 'row-inactive' : ''}>
                      <td>{SCOPE_LABELS[status.budget.scope]}</td>
                      <td>
                        <div className="target-cell">
                          <strong>
                            {status.budget.label.startsWith(`${SCOPE_LABELS[status.budget.scope]}: `)
                              ? status.budget.label.slice(SCOPE_LABELS[status.budget.scope].length + 2)
                              : status.budget.label}
                          </strong>
                          <span className="mono muted">{status.budget.scopeKey}</span>
                        </div>
                      </td>
                      <td className="mono">{status.period}</td>
                      <td className="mono">{formatUsd(status.budget.limitUsd)}</td>
                      <td className="mono">{formatUsd(status.periodSpendUsd)}</td>
                      <td className="mono">{formatUsd(status.activeHoldsUsd)}</td>
                      <td className="mono">{formatUsd(status.availableUsd)}</td>
                      <td>
                        <div className="util-cell">
                          <div className="progress-track" aria-label={`${status.utilizationPct}% utilized`}>
                            <div
                              className={`progress-fill progress-fill--${rowState}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="mono">{status.utilizationPct.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td>{status.budget.warningThresholdPct}%</td>
                      <td>
                        <button
                          type="button"
                          className={`cap-toggle ${status.budget.hardCap ? 'cap-toggle--on' : ''}`}
                          onClick={() => void handleToggleHardCap(status)}
                          disabled={!status.budget.isActive}
                        >
                          {status.budget.hardCap ? 'Hard' : 'Soft'}
                        </button>
                      </td>
                      <td>
                        {!status.budget.isActive ? (
                          <span className="budget-status-badge budget-status-badge--inactive">
                            Inactive
                          </span>
                        ) : rowState === 'exhausted' ? (
                          <span className="budget-status-badge budget-status-badge--exhausted">
                            Exhausted
                          </span>
                        ) : rowState === 'warning' ? (
                          <span className="budget-status-badge budget-status-badge--warning">
                            Warning
                          </span>
                        ) : (
                          <span className="budget-status-badge budget-status-badge--ok">
                            OK
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="action-links">
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => startEdit(status)}
                          >
                            Edit
                          </button>
                          {status.budget.isActive && (
                            <button
                              type="button"
                              className="link-button link-button--danger"
                              onClick={() => void handleDeactivate(status.budget.id)}
                            >
                              Deactivate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
