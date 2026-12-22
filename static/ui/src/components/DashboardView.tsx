import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AgentType,
  AnalyticsFilter,
  AnalyticsSummary,
  CostBasis,
  EmployeeRankingRow,
  Role,
  RunStatus,
  SpendEntry,
} from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { CostBasisBadge } from './CostBasisBadge';

export interface DashboardViewProps {
  projectKey?: string | null;
  role: Role;
  onOpenPublishReport?: () => void;
}

export interface TaskSpendRow extends SpendEntry {
  status: RunStatus | null;
}

type DatePreset = '7d' | '30d' | '90d' | 'custom';

const PRESET_DAYS: Record<Exclude<DatePreset, 'custom'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const AGENT_LABELS: Record<AgentType, string> = {
  claude: 'Claude',
  codex: 'Codex',
};

const RUN_STATUSES: RunStatus[] = ['RUNNING', 'COMPLETED', 'FAILED', 'CAPPED', 'EXPIRED'];

const CHART_COLORS = {
  actual: '#216e4e',
  estimated: '#d9a008',
  simulated: '#7e6bd6',
} as const;

function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getPresetRange(preset: Exclude<DatePreset, 'custom'>): {
  startDate: string;
  endDate: string;
} {
  const end = new Date();
  const start = new Date(end.getTime());
  start.setUTCDate(start.getUTCDate() - (PRESET_DAYS[preset] - 1));
  return {
    startDate: toUtcDateString(start),
    endDate: toUtcDateString(end),
  };
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (Math.abs(value) > 0 && Math.abs(value) < 0.01) {
    return `$${value.toFixed(4)}`;
  }
  return `$${value.toFixed(2)}`;
}

function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString('en-US');
}

function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function shortDateLabel(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr.slice(5); // MM-DD
  }
  return dateStr;
}

function statusPillClass(status: RunStatus | null): string {
  const key = (status ?? 'completed').toLowerCase();
  return `status-pill status-pill--${key}`;
}

function utilizationFillClass(pct: number): string {
  if (pct >= 100) return 'progress-fill progress-fill--exhausted';
  if (pct >= 80) return 'progress-fill progress-fill--warning';
  return 'progress-fill progress-fill--ok';
}

const kpiGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
  gap: '10px',
};

const breakdownGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: '12px',
};

const kpiValueStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: 700,
  color: 'var(--text)',
  marginTop: '4px',
  lineHeight: 1.2,
};

const kpiMetaStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--text-muted)',
  marginTop: '4px',
};

const legendRowStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '12px',
  fontSize: '12px',
  color: 'var(--text-muted)',
};

const swatchStyle = (color: string): React.CSSProperties => ({
  display: 'inline-block',
  width: '10px',
  height: '10px',
  borderRadius: '2px',
  background: color,
  marginRight: '5px',
});

const breakdownListStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
};

export function DashboardView({
  projectKey,
  role,
  onOpenPublishReport,
}: DashboardViewProps) {
  const initialRange = useMemo(() => getPresetRange('30d'), []);

  const [preset, setPreset] = useState<DatePreset>('30d');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [includeSimulated, setIncludeSimulated] = useState(false);

  const [selectedProject, setSelectedProject] = useState<string>(projectKey ?? '');
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [selectedCostBasis, setSelectedCostBasis] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');

  const [knownProjects, setKnownProjects] = useState<string[]>([]);
  const [knownModels, setKnownModels] = useState<string[]>([]);

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [taskRows, setTaskRows] = useState<TaskSpendRow[]>([]);
  const [rankings, setRankings] = useState<EmployeeRankingRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  useEffect(() => {
    setSelectedProject(projectKey ?? '');
  }, [projectKey]);

  const effectiveProjectKey = projectKey || selectedProject || undefined;

  const activeFilter: AnalyticsFilter = useMemo(() => {
    const filter: AnalyticsFilter = {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      includeSimulated,
    };
    if (effectiveProjectKey) filter.projectKey = effectiveProjectKey;
    if (selectedAgent) filter.agent = selectedAgent as AgentType;
    if (selectedModel) filter.backingModel = selectedModel;
    if (selectedCostBasis) filter.costBasis = selectedCostBasis as CostBasis;
    if (selectedStatus) filter.status = selectedStatus as RunStatus;
    return filter;
  }, [
    startDate,
    endDate,
    includeSimulated,
    effectiveProjectKey,
    selectedAgent,
    selectedModel,
    selectedCostBasis,
    selectedStatus,
  ]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = activeFilter as unknown as Record<string, unknown>;
      const [summaryRes, tableRes, rankingsRes] = await Promise.all([
        invokeResolver<AnalyticsSummary>('getAnalyticsSummary', payload),
        invokeResolver<TaskSpendRow[]>('getTaskSpendTable', payload),
        invokeResolver<EmployeeRankingRow[]>('getEmployeeRankings', payload),
      ]);

      setSummary(summaryRes ?? null);
      setTaskRows(Array.isArray(tableRes) ? tableRes : []);
      setRankings(Array.isArray(rankingsRes) ? rankingsRes : []);

      if (summaryRes) {
        setKnownProjects((prev) => {
          const next = new Set(prev);
          for (const item of summaryRes.byProject) next.add(item.projectKey);
          return Array.from(next).sort();
        });
        setKnownModels((prev) => {
          const next = new Set(prev);
          for (const item of summaryRes.byBackingModel) next.add(item.backingModel);
          return Array.from(next).sort();
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  function handlePresetClick(nextPreset: DatePreset) {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = getPresetRange(nextPreset);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  }

  function handleToggleSimulated(checked: boolean) {
    setIncludeSimulated(checked);
    if (!checked && selectedCostBasis === 'simulated') {
      setSelectedCostBasis('');
    }
  }

  const totalTokens = summary
    ? summary.totalInputTokens + summary.totalOutputTokens + summary.totalCachedTokens
    : 0;

  const hoveredPoint = useMemo(() => {
    if (!hoveredDate || !summary) return null;
    return summary.byDate.find((d) => d.date === hoveredDate) ?? null;
  }, [hoveredDate, summary]);

  const chartData = summary?.byDate ?? [];
  const maxChartTotal = useMemo(() => {
    if (chartData.length === 0) return 0;
    return Math.max(...chartData.map((d) => d.totalUsd), 0);
  }, [chartData]);

  const title = projectKey ? `${projectKey} Project Dashboard` : 'Global Spend Dashboard';

  const projectOptions = useMemo(() => {
    const set = new Set(knownProjects);
    if (selectedProject) set.add(selectedProject);
    return Array.from(set).sort();
  }, [knownProjects, selectedProject]);

  const modelOptions = useMemo(() => {
    const set = new Set(knownModels);
    if (selectedModel) set.add(selectedModel);
    return Array.from(set).sort();
  }, [knownModels, selectedModel]);

  const breakdownMax = (items: Array<{ spendUsd: number }>) =>
    items.length > 0 ? Math.max(...items.map((i) => i.spendUsd), 0.000001) : 1;

  return (
    <div className="budgets-view" data-testid="dashboard-view">
      {/* Header & Controls */}
      <section className="card">
        <div className="section-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 className="panel-title" style={{ margin: 0 }}>
                {title}
              </h2>
              {projectKey ? (
                <span className="issue-key-pill" data-testid="project-scope-pill">
                  Scoped: {projectKey}
                </span>
              ) : null}
              <span className="role-pill">{role}</span>
            </div>
            <p className="helper-text mt-8">
              Track AI spend, token efficiency, Budget utilization, and employee activity across
              Agents and Backing Models.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <label
              className="checkbox-field checkbox-field--inline"
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: includeSimulated ? 'var(--sim-bg)' : 'var(--bg)',
                color: includeSimulated ? 'var(--sim-text)' : 'var(--text)',
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={includeSimulated}
                onChange={(e) => handleToggleSimulated(e.target.checked)}
                data-testid="include-simulated-toggle"
              />
              Include Simulated
            </label>

            {onOpenPublishReport && role !== 'Member' ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={onOpenPublishReport}
                data-testid="publish-report-btn"
              >
                Publish Report
              </button>
            ) : null}
          </div>
        </div>

        {/* Date Range Presets */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginTop: '10px',
          }}
        >
          <div className="tab-bar" role="group" aria-label="Date Range Presets">
            {(['7d', '30d', '90d', 'custom'] as DatePreset[]).map((option) => (
              <button
                key={option}
                type="button"
                className={`tab-button ${preset === option ? 'tab-button--active' : ''}`}
                onClick={() => handlePresetClick(option)}
                data-testid={`preset-${option}`}
              >
                {option === 'custom' ? 'Custom' : option}
              </button>
            ))}
          </div>

          {preset === 'custom' ? (
            <div className="filter-row">
              <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: '6px' }}>
                <span className="field__label">Start</span>
                <input
                  type="date"
                  className="compact-select"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="Start Date"
                />
              </label>
              <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: '6px' }}>
                <span className="field__label">End</span>
                <input
                  type="date"
                  className="compact-select"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="End Date"
                />
              </label>
            </div>
          ) : (
            <span className="helper-text">
              {startDate} to {endDate} (UTC)
            </span>
          )}
        </div>

        {/* Filter Bar */}
        <div
          className="filter-row mt-12"
          style={{
            paddingTop: '10px',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          {!projectKey ? (
            <label className="field">
              <span className="field__label">Project</span>
              <select
                className="compact-select"
                aria-label="Project Filter"
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
              >
                <option value="">All Projects</option>
                {projectOptions.map((pk) => (
                  <option key={pk} value={pk}>
                    {pk}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="field">
            <span className="field__label">Agent</span>
            <select
              className="compact-select"
              aria-label="Agent Filter"
              value={selectedAgent}
              onChange={(e) => setSelectedAgent(e.target.value)}
            >
              <option value="">All Agents</option>
              <option value="claude">Claude</option>
              <option value="codex">Codex</option>
            </select>
          </label>

          <label className="field">
            <span className="field__label">Backing Model</span>
            <select
              className="compact-select"
              aria-label="Backing Model Filter"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
            >
              <option value="">All Backing Models</option>
              {modelOptions.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Cost Basis</span>
            <select
              className="compact-select"
              aria-label="Cost Basis Filter"
              value={selectedCostBasis}
              onChange={(e) => setSelectedCostBasis(e.target.value)}
            >
              <option value="">All Real Bases</option>
              <option value="actual">Actual</option>
              <option value="estimated">Estimated</option>
              {includeSimulated ? <option value="simulated">Simulated</option> : null}
            </select>
          </label>

          <label className="field">
            <span className="field__label">Run Status</span>
            <select
              className="compact-select"
              aria-label="Run Status Filter"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <option value="">All Statuses</option>
              {RUN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error ? (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      ) : null}

      {loading && !summary ? (
        <section className="card">
          <p className="loading-state">Loading dashboard analytics…</p>
        </section>
      ) : null}

      {summary ? (
        <>
          {/* KPI Summary Cards */}
          <section style={kpiGridStyle} aria-label="KPI Summary">
            <div className="card" data-testid="kpi-real-spend">
              <span className="summary-label">Total Real Spend</span>
              <div className="kpi-value" style={kpiValueStyle}>
                {formatUsd(summary.totalRealSpendUsd)}
              </div>
              <div style={kpiMetaStyle}>
                {includeSimulated ? (
                  <span className="total-chip total-chip--simulated">
                    + {formatUsd(summary.totalSimulatedSpendUsd)} Simulated
                  </span>
                ) : summary.totalSimulatedSpendUsd > 0 ? (
                  <span>Simulated ({formatUsd(summary.totalSimulatedSpendUsd)}) excluded</span>
                ) : (
                  <span>Actual + Estimated</span>
                )}
              </div>
            </div>

            <div className="card" data-testid="kpi-active-runs">
              <span className="summary-label">Active Agent Runs</span>
              <div style={kpiValueStyle}>{summary.activeRunsCount}</div>
              <div style={kpiMetaStyle}>{summary.totalRunsCount} total runs in range</div>
            </div>

            <div className="card" data-testid="kpi-total-tokens">
              <span className="summary-label">Total Tokens</span>
              <div style={kpiValueStyle}>{formatCompactNumber(totalTokens)}</div>
              <div style={kpiMetaStyle}>
                In {formatCompactNumber(summary.totalInputTokens)} · Out{' '}
                {formatCompactNumber(summary.totalOutputTokens)} · Cached{' '}
                {formatCompactNumber(summary.totalCachedTokens)}
              </div>
            </div>

            <div className="card" data-testid="kpi-cache-savings">
              <span className="summary-label">Estimated Cache Savings</span>
              <div style={{ ...kpiValueStyle, color: 'var(--success-text)' }}>
                {formatUsd(summary.estimatedCacheSavingsUsd)}
              </div>
              <div style={kpiMetaStyle}>vs. uncached input rates</div>
            </div>

            <div className="card" data-testid="kpi-budget-alerts">
              <span className="summary-label">Active Budget Alerts</span>
              <div
                style={{
                  ...kpiValueStyle,
                  color:
                    summary.activeBudgetAlertsCount > 0
                      ? 'var(--danger-text)'
                      : 'var(--text)',
                }}
              >
                {summary.activeBudgetAlertsCount}
              </div>
              <div style={kpiMetaStyle}>
                {summary.activeBudgetAlertsCount > 0
                  ? 'Warning or exhausted Budgets'
                  : 'All Budgets healthy'}
              </div>
            </div>
          </section>

          {/* Interactive Spending Trend Chart */}
          <section className="card" data-testid="trend-chart-card">
            <div className="section-header">
              <h3 className="section-title">Spending Trend</h3>
              <div style={legendRowStyle}>
                <span>
                  <span style={swatchStyle(CHART_COLORS.actual)} />
                  Actual
                </span>
                <span>
                  <span style={swatchStyle(CHART_COLORS.estimated)} />
                  Estimated
                </span>
                {includeSimulated ? (
                  <span>
                    <span style={swatchStyle(CHART_COLORS.simulated)} />
                    Simulated
                  </span>
                ) : null}
              </div>
            </div>

            {hoveredPoint ? (
              <div
                className="totals-row mb-8"
                style={{ fontSize: '12px' }}
                data-testid="chart-hover-tooltip"
              >
                <span className="total-chip">
                  <strong>{hoveredPoint.date}</strong>: {formatUsd(hoveredPoint.totalUsd)}
                </span>
                <span className="total-chip">Actual: {formatUsd(hoveredPoint.actualUsd)}</span>
                <span className="total-chip">
                  Estimated: {formatUsd(hoveredPoint.estimatedUsd)}
                </span>
                {includeSimulated ? (
                  <span className="total-chip total-chip--simulated">
                    Simulated: {formatUsd(hoveredPoint.simulatedUsd)}
                  </span>
                ) : null}
              </div>
            ) : null}

            {chartData.length === 0 ? (
              <p className="empty-state">No spending data for the selected filters.</p>
            ) : (
              <div className="table-wrap">
                {(() => {
                  const svgWidth = Math.max(520, chartData.length * 44 + 60);
                  const svgHeight = 190;
                  const padLeft = 48;
                  const padRight = 16;
                  const padTop = 14;
                  const padBottom = 28;
                  const innerW = svgWidth - padLeft - padRight;
                  const innerH = svgHeight - padTop - padBottom;
                  const safeMax = maxChartTotal > 0 ? maxChartTotal : 1;
                  const slotW = innerW / chartData.length;
                  const barW = Math.min(32, Math.max(10, slotW * 0.65));

                  return (
                    <svg
                      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                      style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '220px' }}
                      role="img"
                      aria-label="Daily spending trend stacked bar chart"
                      data-testid="spending-trend-svg"
                    >
                      {/* Horizontal gridlines */}
                      {[0, 0.5, 1].map((frac) => {
                        const y = padTop + innerH * (1 - frac);
                        return (
                          <g key={frac}>
                            <line
                              x1={padLeft}
                              y1={y}
                              x2={svgWidth - padRight}
                              y2={y}
                              stroke="#ebecf0"
                              strokeDasharray={frac === 0 ? undefined : '3 3'}
                            />
                            <text
                              x={padLeft - 6}
                              y={y + 4}
                              textAnchor="end"
                              fontSize="10"
                              fill="#5e6c84"
                            >
                              {formatUsd(safeMax * frac)}
                            </text>
                          </g>
                        );
                      })}

                      {/* Stacked bars */}
                      {chartData.map((point, idx) => {
                        const x = padLeft + idx * slotW + (slotW - barW) / 2;
                        const actualH = (point.actualUsd / safeMax) * innerH;
                        const estH = (point.estimatedUsd / safeMax) * innerH;
                        const simH = includeSimulated ? (point.simulatedUsd / safeMax) * innerH : 0;

                        const actualY = padTop + innerH - actualH;
                        const estY = actualY - estH;
                        const simY = estY - simH;

                        const showLabel =
                          chartData.length <= 12 || idx % Math.ceil(chartData.length / 10) === 0;

                        const tooltipText = includeSimulated
                          ? `${point.date} — Total ${formatUsd(point.totalUsd)} (Actual ${formatUsd(point.actualUsd)}, Estimated ${formatUsd(point.estimatedUsd)}, Simulated ${formatUsd(point.simulatedUsd)})`
                          : `${point.date} — Total ${formatUsd(point.totalUsd)} (Actual ${formatUsd(point.actualUsd)}, Estimated ${formatUsd(point.estimatedUsd)})`;

                        return (
                          <g
                            key={point.date}
                            onMouseEnter={() => setHoveredDate(point.date)}
                            onMouseLeave={() => setHoveredDate(null)}
                            style={{ cursor: 'pointer' }}
                            data-testid={`chart-bar-${point.date}`}
                          >
                            <title>{tooltipText}</title>
                            <rect
                              x={padLeft + idx * slotW}
                              y={padTop}
                              width={slotW}
                              height={innerH}
                              fill={hoveredDate === point.date ? '#f7f8f9' : 'transparent'}
                            />
                            {actualH > 0 ? (
                              <rect
                                x={x}
                                y={actualY}
                                width={barW}
                                height={actualH}
                                fill={CHART_COLORS.actual}
                                rx="2"
                              />
                            ) : null}
                            {estH > 0 ? (
                              <rect
                                x={x}
                                y={estY}
                                width={barW}
                                height={estH}
                                fill={CHART_COLORS.estimated}
                                rx="2"
                              />
                            ) : null}
                            {simH > 0 ? (
                              <rect
                                x={x}
                                y={simY}
                                width={barW}
                                height={simH}
                                fill={CHART_COLORS.simulated}
                                rx="2"
                              />
                            ) : null}
                            {showLabel ? (
                              <text
                                x={x + barW / 2}
                                y={svgHeight - 8}
                                textAnchor="middle"
                                fontSize="10"
                                fill="#5e6c84"
                              >
                                {shortDateLabel(point.date)}
                              </text>
                            ) : null}
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>
            )}
          </section>

          {/* Breakdown Cards */}
          <section style={breakdownGridStyle} aria-label="Spend Breakdowns">
            {/* By Agent */}
            <div className="card" data-testid="breakdown-agent">
              <h3 className="section-title">Spend by Agent</h3>
              {summary.byAgent.length === 0 ? (
                <p className="empty-state">No Agent spend in range.</p>
              ) : (
                <div style={breakdownListStyle}>
                  {summary.byAgent.map((item) => {
                    const pct = (item.spendUsd / breakdownMax(summary.byAgent)) * 100;
                    return (
                      <div key={item.agent} className="budget-bar-item">
                        <div className="budget-bar-item__top">
                          <strong>{AGENT_LABELS[item.agent] ?? item.agent}</strong>
                          <span>
                            {formatUsd(item.spendUsd)}{' '}
                            <span className="muted">
                              ({item.runsCount} runs · {formatCompactNumber(item.tokens)} tok)
                            </span>
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill progress-fill--ok"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* By Backing Model */}
            <div className="card" data-testid="breakdown-model">
              <h3 className="section-title">Spend by Backing Model</h3>
              {summary.byBackingModel.length === 0 ? (
                <p className="empty-state">No Backing Model spend in range.</p>
              ) : (
                <div style={breakdownListStyle}>
                  {summary.byBackingModel.map((item) => {
                    const pct = (item.spendUsd / breakdownMax(summary.byBackingModel)) * 100;
                    return (
                      <div key={item.backingModel} className="budget-bar-item">
                        <div className="budget-bar-item__top">
                          <span className="mono" style={{ fontWeight: 600 }}>
                            {item.backingModel}
                          </span>
                          <span>
                            {formatUsd(item.spendUsd)}{' '}
                            <span className="muted">({item.runsCount} runs)</span>
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill progress-fill--ok"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* By Project */}
            <div className="card" data-testid="breakdown-project">
              <h3 className="section-title">Spend by Project</h3>
              {summary.byProject.length === 0 ? (
                <p className="empty-state">No Project spend in range.</p>
              ) : (
                <div style={breakdownListStyle}>
                  {summary.byProject.map((item) => {
                    const pct = (item.spendUsd / breakdownMax(summary.byProject)) * 100;
                    return (
                      <div key={item.projectKey} className="budget-bar-item">
                        <div className="budget-bar-item__top">
                          <span className="issue-key-pill">{item.projectKey}</span>
                          <span>
                            {formatUsd(item.spendUsd)}{' '}
                            <span className="muted">
                              ({item.runsCount} runs · {formatCompactNumber(item.tokens)} tok)
                            </span>
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill progress-fill--ok"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* By Cost Basis */}
            <div className="card" data-testid="breakdown-cost-basis">
              <h3 className="section-title">Spend by Cost Basis</h3>
              {summary.byCostBasis.length === 0 ? (
                <p className="empty-state">No Cost Basis data in range.</p>
              ) : (
                <div style={breakdownListStyle}>
                  {summary.byCostBasis.map((item) => {
                    const pct = (item.spendUsd / breakdownMax(summary.byCostBasis)) * 100;
                    const fillColor = CHART_COLORS[item.costBasis] ?? '#0c66e4';
                    return (
                      <div key={item.costBasis} className="budget-bar-item">
                        <div className="budget-bar-item__top">
                          <CostBasisBadge costBasis={item.costBasis} />
                          <span>
                            {formatUsd(item.spendUsd)}{' '}
                            <span className="muted">({item.runsCount} entries)</span>
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.max(2, pct)}%`, background: fillColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Employee Rankings Leaderboard */}
          <section className="card" data-testid="employee-rankings-card">
            <div className="section-header">
              <h3 className="section-title">Employee Rankings</h3>
              {role === 'Member' ? (
                <span className="helper-text" data-testid="member-privacy-notice">
                  Showing your personal rank only
                </span>
              ) : null}
            </div>

            {rankings.length === 0 ? (
              <p className="empty-state">No ranked employee spend for the selected filters.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Employee</th>
                      <th>Total Spend</th>
                      <th>Runs</th>
                      <th>Avg Cost / Issue</th>
                      <th>Budget Utilization</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankings.map((row) => (
                      <tr key={row.accountId}>
                        <td>
                          <strong>#{row.rank}</strong>
                        </td>
                        <td>{row.actorName}</td>
                        <td>{formatUsd(row.totalSpendUsd)}</td>
                        <td>{row.runsCount}</td>
                        <td>
                          {formatUsd(row.avgCostPerIssueUsd)}{' '}
                          <span className="muted">({row.uniqueIssuesCount} issues)</span>
                        </td>
                        <td>
                          {row.budgetLimitUsd !== null && row.budgetUtilizationPct !== null ? (
                            <div className="util-cell">
                              <div className="progress-track" style={{ width: '90px' }}>
                                <div
                                  className={utilizationFillClass(row.budgetUtilizationPct)}
                                  style={{
                                    width: `${Math.min(100, Math.max(2, row.budgetUtilizationPct))}%`,
                                  }}
                                />
                              </div>
                              <span>
                                {Math.round(row.budgetUtilizationPct)}% of {formatUsd(row.budgetLimitUsd)}
                              </span>
                            </div>
                          ) : (
                            <span className="muted">No Budget</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Task-Level Spending Table */}
          <section className="card" data-testid="task-spend-table-card">
            <div className="section-header">
              <h3 className="section-title">Task-Level Spending</h3>
              <span className="helper-text">{taskRows.length} Spend Entries</span>
            </div>

            {taskRows.length === 0 ? (
              <p className="empty-state">No Spend Entries match the current filters.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Jira Issue</th>
                      <th>Agent</th>
                      <th>Backing Model</th>
                      <th>Input / Output / Cached</th>
                      <th>Status</th>
                      <th>Cost (USD)</th>
                      <th>Cost Basis</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taskRows.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <span className="issue-key-pill">{entry.issueKey}</span>
                        </td>
                        <td>{AGENT_LABELS[entry.agent] ?? entry.agent}</td>
                        <td className="mono">{entry.backingModel}</td>
                        <td>
                          {formatCompactNumber(entry.inputTokens)} /{' '}
                          {formatCompactNumber(entry.outputTokens)} /{' '}
                          {formatCompactNumber(entry.cachedTokens)}
                        </td>
                        <td>
                          <span className={statusPillClass(entry.status)}>
                            {entry.status ?? 'UNKNOWN'}
                          </span>
                        </td>
                        <td>
                          <strong>{formatUsd(entry.costUsd)}</strong>
                        </td>
                        <td>
                          <CostBasisBadge costBasis={entry.costBasis} />
                        </td>
                        <td className="muted">{formatTimestamp(entry.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
