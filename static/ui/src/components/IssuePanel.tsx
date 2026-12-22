import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  AgentRun,
  AgentType,
  BudgetScope,
  BudgetStatus,
  DeliverableStyle,
  ExecutionMode,
  IssuePanelData,
  RunStartInput,
  SpendEntry,
} from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { CostBasisBadge } from './CostBasisBadge';

interface RunStartResponse {
  ok: boolean;
  run: AgentRun | null;
  spendEntry: SpendEntry | null;
  error?: string;
  errorCode?: string;
  blockingBudget?: BudgetStatus | null;
  applicableBudgets?: BudgetStatus[];
  warnings?: BudgetStatus[];
}

interface RunStatusResponse {
  run: AgentRun;
  spendEntry: SpendEntry | null;
}

export interface IssuePanelProps {
  issueKey: string;
  projectKey: string;
}

const SCOPE_LABELS: Record<BudgetScope, string> = {
  issue: 'Jira Issue',
  employee: 'Employee',
  agent: 'Agent',
  project: 'Project',
};

function formatUsd(value: number): string {
  return `$${value.toFixed(6)}`;
}

function formatBudgetUsd(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatAgentLabel(agent: AgentType): string {
  return agent === 'claude' ? 'Claude' : 'Codex';
}

export function IssuePanel({ issueKey, projectKey }: IssuePanelProps) {
  const [data, setData] = useState<IssuePanelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [agent, setAgent] = useState<AgentType>('claude');
  const [backingModel, setBackingModel] = useState('');
  const [deliverableStyle, setDeliverableStyle] = useState<DeliverableStyle>('plan');
  const [executionMode, setExecutionMode] = useState<ExecutionMode>('simulated');
  const [instructions, setInstructions] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [blockingBudget, setBlockingBudget] = useState<BudgetStatus | null>(null);
  const [activeRun, setActiveRun] = useState<AgentRun | null>(null);
  const [activeSpend, setActiveSpend] = useState<SpendEntry | null>(null);
  const [showContextDetails, setShowContextDetails] = useState(false);

  const [showQuickBudget, setShowQuickBudget] = useState(false);
  const [quickBudgetLimit, setQuickBudgetLimit] = useState('2.00');
  const [quickBudgetSaving, setQuickBudgetSaving] = useState(false);
  const [quickBudgetError, setQuickBudgetError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await invokeResolver<IssuePanelData>('getIssuePanelData', {
        issueKey,
        projectKey,
      });
      setData(result);
      setBackingModel((current) => {
        if (current && result.activeModels.some((m) => m.backingModel === current)) {
          return current;
        }
        return result.activeModels[0]?.backingModel ?? '';
      });
      if (result.runs.length > 0) {
        const latest = result.runs[0];
        setActiveRun((prev) => prev ?? latest);
        const matchingSpend = result.spendEntries.find((s) => s.runId === latest.id) ?? null;
        setActiveSpend((prev) => prev ?? matchingSpend);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load Issue Panel data.');
    } finally {
      setLoading(false);
    }
  }, [issueKey, projectKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll status if the active run is still RUNNING.
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'RUNNING') return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const status = await invokeResolver<RunStatusResponse | null>('getAgentRunStatus', {
            runId: activeRun.id,
          });
          if (!status) return;
          setActiveRun(status.run);
          if (status.spendEntry) {
            setActiveSpend(status.spendEntry);
          }
          if (status.run.status !== 'RUNNING') {
            await loadData();
          }
        } catch {
          // Keep current state on transient polling failure.
        }
      })();
    }, 2000);
    return () => clearInterval(timer);
  }, [activeRun, loadData]);

  const totals = useMemo(() => {
    const entries = data?.spendEntries ?? [];
    let realUsd = 0;
    let simulatedUsd = 0;
    for (const entry of entries) {
      if (entry.costBasis === 'simulated') {
        simulatedUsd += entry.costUsd;
      } else {
        realUsd += entry.costUsd;
      }
    }
    return { realUsd, simulatedUsd };
  }, [data]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!backingModel) {
      setRunError('Select a Backing Model before launching an Agent Run.');
      return;
    }
    setSubmitting(true);
    setRunError(null);
    setBlockingBudget(null);

    try {
      const payload: RunStartInput = {
        issueKey,
        projectKey,
        agent,
        backingModel,
        deliverableStyle,
        instructions: instructions.trim(),
        executionMode,
      };
      const result = await invokeResolver<RunStartResponse>('startAgentRun', { ...payload });
      if (!result.ok || !result.run) {
        setRunError(result.error ?? 'Agent Run failed to start.');
        if (result.errorCode === 'BUDGET_BLOCKED' && result.blockingBudget) {
          setBlockingBudget(result.blockingBudget);
        }
        return;
      }

      setActiveRun(result.run);
      setActiveSpend(result.spendEntry);

      // Update local state immediately and keep ledger in sync.
      setData((prev) => {
        if (!prev) return prev;
        const nextRuns = [result.run!, ...prev.runs.filter((r) => r.id !== result.run!.id)];
        const nextSpend = result.spendEntry
          ? [result.spendEntry, ...prev.spendEntries.filter((s) => s.id !== result.spendEntry!.id)]
          : prev.spendEntries;
        return {
          ...prev,
          runs: nextRuns,
          spendEntries: nextSpend,
          applicableBudgets: result.applicableBudgets?.length
            ? result.applicableBudgets
            : prev.applicableBudgets,
          warnings: result.warnings ?? prev.warnings,
        };
      });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Unexpected error starting Agent Run.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickTaskBudget(event: FormEvent) {
    event.preventDefault();
    setQuickBudgetError(null);
    const parsed = Number(quickBudgetLimit);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQuickBudgetError('Enter a positive USD amount.');
      return;
    }

    setQuickBudgetSaving(true);
    try {
      await invokeResolver('createBudget', {
        scope: 'issue',
        scopeKey: issueKey,
        label: `Task cap (${issueKey})`,
        limitUsd: parsed,
        warningThresholdPct: 80,
        hardCap: true,
      });
      setShowQuickBudget(false);
      await loadData();
    } catch (err) {
      setQuickBudgetError(err instanceof Error ? err.message : 'Unable to create task Budget.');
    } finally {
      setQuickBudgetSaving(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="panel-shell">
        <div className="card loading-state">Loading SlopWatcher for {issueKey}...</div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="panel-shell">
        <div className="card alert alert--error" role="alert">
          <strong>Could not load issue context:</strong> {loadError}
          <div className="mt-8">
            <button type="button" className="btn btn--secondary" onClick={() => void loadData()}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const issue = data?.issue;
  const activeModels = data?.activeModels ?? [];
  const spendEntries = data?.spendEntries ?? [];
  const runs = data?.runs ?? [];
  const applicableBudgets = data?.applicableBudgets ?? [];
  const warnings = data?.warnings ?? [];

  return (
    <div className="panel-shell">
      <header className="panel-header card">
        <div className="panel-header__top">
          <div>
            <span className="issue-key-pill">{issue?.issueKey ?? issueKey}</span>
            <h1 className="panel-title">{issue?.summary ?? 'Jira Issue'}</h1>
          </div>
          <span className="role-pill">{data?.role ?? 'Member'}</span>
        </div>

        <div className="issue-meta-row">
          <span className="muted">
            Project: <strong>{issue?.projectKey ?? projectKey}</strong>
          </span>
          <span className="muted">
            Comments: <strong>{issue?.comments.length ?? 0}</strong>
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => setShowContextDetails((v) => !v)}
          >
            {showContextDetails ? 'Hide issue context' : 'View issue context'}
          </button>
        </div>

        {showContextDetails && issue && (
          <div className="context-drawer">
            <div className="context-section">
              <h3>Description</h3>
              <p>{issue.description || 'No description provided.'}</p>
            </div>
            {issue.comments.length > 0 && (
              <div className="context-section">
                <h3>Recent Comments</h3>
                <ul className="comment-list">
                  {issue.comments.slice(0, 5).map((comment, idx) => (
                    <li key={comment.id ?? idx}>
                      <strong>{comment.author}:</strong> {comment.body}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </header>

      <section className="card" data-testid="budgets-section">
        <div className="section-header">
          <h2 className="section-title">Applicable Budgets ({applicableBudgets.length})</h2>
          <button
            type="button"
            className="link-button"
            onClick={() => setShowQuickBudget((v) => !v)}
          >
            {showQuickBudget ? 'Cancel' : 'Set Task Budget'}
          </button>
        </div>

        {warnings.length > 0 && (
          <div className="alert alert--warning mb-8" role="status" data-testid="budget-warning-banner">
            <strong>Budget warning:</strong>{' '}
            {warnings
              .map(
                (w) =>
                  `${SCOPE_LABELS[w.budget.scope]} Budget '${w.budget.label}' is at ${w.utilizationPct.toFixed(0)}% (${formatBudgetUsd(w.availableUsd)} available)`
              )
              .join(' • ')}
          </div>
        )}

        {showQuickBudget && (
          <form onSubmit={(e) => void handleQuickTaskBudget(e)} className="quick-budget-form mb-8">
            <label className="field">
              <span className="field__label">Task lifetime limit (USD) for {issueKey}</span>
              <input
                aria-label="Task Budget Limit (USD)"
                type="number"
                step="0.01"
                min="0.01"
                value={quickBudgetLimit}
                onChange={(e) => setQuickBudgetLimit(e.target.value)}
                disabled={quickBudgetSaving}
              />
            </label>
            <button type="submit" className="btn btn--primary" disabled={quickBudgetSaving}>
              {quickBudgetSaving ? 'Saving...' : 'Save Cap'}
            </button>
            {quickBudgetError && (
              <span className="inline-error">{quickBudgetError}</span>
            )}
          </form>
        )}

        {applicableBudgets.length === 0 ? (
          <p className="empty-state">
            No active Budgets govern this Jira Issue yet. Use &ldquo;Set Task Budget&rdquo; or open the Budgets console.
          </p>
        ) : (
          <div className="budget-bars">
            {applicableBudgets.map((status) => {
              const rowState = status.isExhausted
                ? 'exhausted'
                : status.isWarning
                  ? 'warning'
                  : 'ok';
              const pct = Math.min(100, Math.max(0, status.utilizationPct));
              return (
                <div key={status.budget.id} className="budget-bar-item">
                  <div className="budget-bar-item__top">
                    <span>
                      <strong>{SCOPE_LABELS[status.budget.scope]}</strong>:{' '}
                      {status.budget.label.startsWith(`${SCOPE_LABELS[status.budget.scope]}: `)
                        ? status.budget.label.slice(SCOPE_LABELS[status.budget.scope].length + 2)
                        : status.budget.label}{' '}
                      <span className="muted mono">({status.period})</span>
                    </span>
                    <span className="mono">
                      {formatBudgetUsd(status.periodSpendUsd)} spent
                      {status.activeHoldsUsd > 0
                        ? ` + ${formatBudgetUsd(status.activeHoldsUsd)} held`
                        : ''}{' '}
                      / {formatBudgetUsd(status.budget.limitUsd)}
                      {status.budget.hardCap ? ' [Hard Cap]' : ' [Soft]'}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill progress-fill--${rowState}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="budget-bar-item__meta">
                    <span className="muted">
                      Available: <strong>{formatBudgetUsd(status.availableUsd)}</strong>
                    </span>
                    <span className={`budget-status-badge budget-status-badge--${rowState}`}>
                      {status.isExhausted
                        ? 'Exhausted'
                        : status.isWarning
                          ? `Warning (${status.utilizationPct.toFixed(0)}%)`
                          : `${status.utilizationPct.toFixed(0)}% used`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">Launch Agent Run</h2>
        <form onSubmit={(e) => void handleSubmit(e)} className="run-form">
          <div className="form-grid">
            <label className="field">
              <span className="field__label">Agent</span>
              <select
                aria-label="Agent"
                value={agent}
                onChange={(e) => setAgent(e.target.value as AgentType)}
                disabled={submitting}
              >
                <option value="claude">Claude</option>
                <option value="codex">Codex</option>
              </select>
            </label>

            <label className="field">
              <span className="field__label">Backing Model</span>
              <select
                aria-label="Backing Model"
                value={backingModel}
                onChange={(e) => setBackingModel(e.target.value)}
                disabled={submitting}
              >
                {activeModels.map((model) => (
                  <option key={model.id} value={model.backingModel}>
                    {model.backingModel}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field__label">Deliverable Style</span>
              <select
                aria-label="Deliverable Style"
                value={deliverableStyle}
                onChange={(e) => setDeliverableStyle(e.target.value as DeliverableStyle)}
                disabled={submitting}
              >
                <option value="plan">Implementation Plan</option>
                <option value="diff">Code Diff</option>
                <option value="review">Technical Review</option>
              </select>
            </label>

            <label className="field">
              <span className="field__label">Execution Mode</span>
              <select
                aria-label="Execution Mode"
                value={executionMode}
                onChange={(e) => setExecutionMode(e.target.value as ExecutionMode)}
                disabled={submitting}
              >
                <option value="simulated">Simulated</option>
                <option value="live">Live</option>
              </select>
            </label>
          </div>

          <p className="helper-text">
            {executionMode === 'simulated'
              ? 'Simulated mode runs a deterministic dry-run with synthetic token counts isolated from real spend totals and Budgets.'
              : 'Live mode enforces active Budgets with a temporary Budget Hold and executes asynchronously on Forge Remote.'}
          </p>

          <label className="field">
            <span className="field__label">Instructions (optional)</span>
            <textarea
              aria-label="Instructions"
              rows={2}
              placeholder="Add constraints, target files, or focus areas for the Agent Run..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={submitting}
            />
          </label>

          {runError && (
            <div className="alert alert--error" role="alert" data-testid="run-error-alert">
              {blockingBudget ? (
                <>
                  <strong>
                    Budget Blocked ({SCOPE_LABELS[blockingBudget.budget.scope]} Scope):
                  </strong>{' '}
                  {runError}
                </>
              ) : (
                runError
              )}
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Running Agent...' : 'Run Agent'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void loadData()}
              disabled={loading || submitting}
            >
              Refresh
            </button>
          </div>
        </form>
      </section>

      {activeRun && (
        <section className="card" data-testid="latest-run-section">
          <div className="section-header">
            <h2 className="section-title">Latest Agent Run</h2>
            <div className="badge-row">
              {activeRun.status === 'RUNNING' && activeRun.reservedUsd > 0 && (
                <span className="hold-badge" data-testid="budget-hold-badge">
                  Budget Hold: {formatBudgetUsd(activeRun.reservedUsd)}
                </span>
              )}
              <span className={`status-pill status-pill--${activeRun.status.toLowerCase()}`}>
                {activeRun.status}
              </span>
              {activeSpend && <CostBasisBadge costBasis={activeSpend.costBasis} />}
            </div>
          </div>

          <div className="run-summary-grid">
            <div>
              <span className="summary-label">Run ID</span>
              <span className="summary-value mono">{activeRun.id}</span>
            </div>
            <div>
              <span className="summary-label">Agent</span>
              <span className="summary-value">{formatAgentLabel(activeRun.agent)}</span>
            </div>
            <div>
              <span className="summary-label">Backing Model</span>
              <span className="summary-value mono">{activeRun.backingModel}</span>
            </div>
            {activeRun.effectiveCeilingUsd !== null && (
              <div>
                <span className="summary-label">Effective Ceiling</span>
                <span className="summary-value mono">
                  {formatBudgetUsd(activeRun.effectiveCeilingUsd)}
                </span>
              </div>
            )}
            {activeSpend && (
              <>
                <div>
                  <span className="summary-label">Tokens (In / Out / Cached)</span>
                  <span className="summary-value">
                    {activeSpend.inputTokens} / {activeSpend.outputTokens} /{' '}
                    {activeSpend.cachedTokens}
                  </span>
                </div>
                <div>
                  <span className="summary-label">Cost</span>
                  <span className="summary-value mono">{formatUsd(activeSpend.costUsd)}</span>
                </div>
              </>
            )}
            <div>
              <span className="summary-label">Jira Comment</span>
              <span className="summary-value">
                {activeRun.jiraCommentPosted ? 'Posted' : 'Not posted'}
              </span>
            </div>
          </div>

          {activeRun.errorMessage && (
            <div className="alert alert--error mt-8" role="alert">
              {activeRun.errorMessage}
            </div>
          )}

          {activeRun.deliverable && (
            <div className="deliverable-box mt-12">
              <div className="deliverable-box__header">Deliverable</div>
              <pre className="deliverable-box__body">{activeRun.deliverable}</pre>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <div className="section-header">
          <h2 className="section-title">Task Spend Entries ({spendEntries.length})</h2>
          <div className="totals-row">
            <span className="total-chip">
              Real Spend: <strong>{formatUsd(totals.realUsd)}</strong>
            </span>
            <span className="total-chip total-chip--simulated">
              Simulated: <strong>{formatUsd(totals.simulatedUsd)}</strong>
            </span>
          </div>
        </div>

        {spendEntries.length === 0 ? (
          <p className="empty-state">
            No Spend Entries recorded for this Jira Issue yet. Launch a Simulated Agent Run above.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Backing Model</th>
                  <th>Input</th>
                  <th>Output</th>
                  <th>Cached</th>
                  <th>Cost (USD)</th>
                  <th>Cost Basis</th>
                </tr>
              </thead>
              <tbody>
                {spendEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatAgentLabel(entry.agent)}</td>
                    <td className="mono">{entry.backingModel}</td>
                    <td>{entry.inputTokens.toLocaleString()}</td>
                    <td>{entry.outputTokens.toLocaleString()}</td>
                    <td>{entry.cachedTokens.toLocaleString()}</td>
                    <td className="mono">{formatUsd(entry.costUsd)}</td>
                    <td>
                      <CostBasisBadge costBasis={entry.costBasis} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {runs.length > 0 && (
        <section className="card">
          <h2 className="section-title">Agent Run History ({runs.length})</h2>
          <ul className="history-list">
            {runs.map((run) => (
              <li
                key={run.id}
                className="history-item"
                onClick={() => {
                  setActiveRun(run);
                  setActiveSpend(spendEntries.find((s) => s.runId === run.id) ?? null);
                }}
              >
                <div className="history-item__main">
                  <strong>{formatAgentLabel(run.agent)}</strong>
                  <span className="mono muted">{run.backingModel}</span>
                  <span className="muted">({run.deliverableStyle})</span>
                </div>
                <div className="history-item__meta">
                  {run.status === 'RUNNING' && run.reservedUsd > 0 && (
                    <span className="hold-badge">Hold {formatBudgetUsd(run.reservedUsd)}</span>
                  )}
                  <span className={`status-pill status-pill--${run.status.toLowerCase()}`}>
                    {run.status}
                  </span>
                  <span className="muted">{new Date(run.createdAt).toLocaleString()}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
