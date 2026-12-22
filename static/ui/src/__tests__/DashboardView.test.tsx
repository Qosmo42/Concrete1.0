import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsSummary, EmployeeRankingRow } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { DashboardView, type TaskSpendRow } from '../components/DashboardView';

vi.mock('../bridge', () => ({
  invokeResolver: vi.fn(),
  getViewContext: vi.fn(),
}));

const mockedInvoke = vi.mocked(invokeResolver);

const realSummary: AnalyticsSummary = {
  totalRealSpendUsd: 10.5,
  totalSimulatedSpendUsd: 4.25,
  activeRunsCount: 2,
  totalRunsCount: 5,
  totalInputTokens: 200_000,
  totalOutputTokens: 50_000,
  totalCachedTokens: 100_000,
  estimatedCacheSavingsUsd: 0.45,
  activeBudgetAlertsCount: 1,
  byDate: [
    {
      date: '2026-04-10',
      actualUsd: 6.0,
      estimatedUsd: 1.5,
      simulatedUsd: 0,
      totalUsd: 7.5,
    },
    {
      date: '2026-04-11',
      actualUsd: 3.0,
      estimatedUsd: 0,
      simulatedUsd: 0,
      totalUsd: 3.0,
    },
  ],
  byAgent: [
    { agent: 'claude', spendUsd: 7.5, runsCount: 3, tokens: 220_000 },
    { agent: 'codex', spendUsd: 3.0, runsCount: 2, tokens: 130_000 },
  ],
  byBackingModel: [
    { backingModel: 'claude-sonnet-4-20250514', spendUsd: 7.5, runsCount: 3, tokens: 220_000 },
    { backingModel: 'gpt-4.1', spendUsd: 3.0, runsCount: 2, tokens: 130_000 },
  ],
  byProject: [
    { projectKey: 'PLAT', spendUsd: 8.0, runsCount: 4, tokens: 280_000 },
    { projectKey: 'CORE', spendUsd: 2.5, runsCount: 1, tokens: 70_000 },
  ],
  byCostBasis: [
    { costBasis: 'actual', spendUsd: 9.0, runsCount: 4 },
    { costBasis: 'estimated', spendUsd: 1.5, runsCount: 1 },
  ],
};

const withSimulatedSummary: AnalyticsSummary = {
  ...realSummary,
  totalRunsCount: 6,
  byDate: [
    ...realSummary.byDate,
    {
      date: '2026-04-12',
      actualUsd: 0,
      estimatedUsd: 0,
      simulatedUsd: 4.25,
      totalUsd: 4.25,
    },
  ],
  byCostBasis: [
    ...realSummary.byCostBasis,
    { costBasis: 'simulated', spendUsd: 4.25, runsCount: 1 },
  ],
};

const sampleRankings: EmployeeRankingRow[] = [
  {
    accountId: 'acc-ada',
    actorName: 'Ada Lovelace',
    rank: 1,
    totalSpendUsd: 8.0,
    runsCount: 3,
    uniqueIssuesCount: 2,
    avgCostPerIssueUsd: 4.0,
    budgetLimitUsd: 10.0,
    budgetUtilizationPct: 80,
  },
  {
    accountId: 'acc-grace',
    actorName: 'Grace Hopper',
    rank: 2,
    totalSpendUsd: 2.5,
    runsCount: 2,
    uniqueIssuesCount: 2,
    avgCostPerIssueUsd: 1.25,
    budgetLimitUsd: null,
    budgetUtilizationPct: null,
  },
];

const sampleTasks: TaskSpendRow[] = [
  {
    id: 'spd-1',
    runId: 'run-1',
    cloudId: 'cloud-1',
    accountId: 'acc-ada',
    actorName: 'Ada Lovelace',
    projectKey: 'PLAT',
    issueKey: 'PLAT-42',
    agent: 'claude',
    backingModel: 'claude-sonnet-4-20250514',
    inputTokens: 100_000,
    outputTokens: 25_000,
    cachedTokens: 50_000,
    costUsd: 6.0,
    costBasis: 'actual',
    pricingSnapshotId: null,
    createdAt: '2026-04-10T10:00:00.000Z',
    status: 'COMPLETED',
  },
];

const simulatedTask: TaskSpendRow = {
  id: 'spd-sim',
  runId: 'run-sim',
  cloudId: 'cloud-1',
  accountId: 'acc-alan',
  actorName: 'Alan Turing',
  projectKey: 'PLAT',
  issueKey: 'PLAT-99',
  agent: 'codex',
  backingModel: 'gemini/gemini-2.5-flash',
  inputTokens: 50_000,
  outputTokens: 10_000,
  cachedTokens: 5_000,
  costUsd: 4.25,
  costBasis: 'simulated',
  pricingSnapshotId: null,
  createdAt: '2026-04-12T08:00:00.000Z',
  status: 'COMPLETED',
};

describe('DashboardView', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('renders Global Dashboard KPIs, chart, breakdowns, CostBasisBadges, and rankings', async () => {
    const onOpenPublishReport = vi.fn();
    mockedInvoke.mockImplementation(async (key, payload) => {
      const includeSimulated = Boolean(payload?.includeSimulated);
      if (key === 'getAnalyticsSummary') return includeSimulated ? withSimulatedSummary : realSummary;
      if (key === 'getTaskSpendTable') return includeSimulated ? [...sampleTasks, simulatedTask] : sampleTasks;
      if (key === 'getEmployeeRankings') return sampleRankings;
      throw new Error(`Unexpected resolver: ${key}`);
    });

    const user = userEvent.setup();
    render(<DashboardView role="Admin" onOpenPublishReport={onOpenPublishReport} />);

    expect(await screen.findByText('Global Spend Dashboard')).toBeInTheDocument();

    // KPI cards
    expect(within(screen.getByTestId('kpi-real-spend')).getByText('$10.50')).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-real-spend')).getByText(/Simulated \(\$4\.25\) excluded/)).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-active-runs')).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-total-tokens')).getByText('350.0k')).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-cache-savings')).getByText('$0.45')).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-budget-alerts')).getByText('1')).toBeInTheDocument();

    // Chart and hover tooltip
    expect(screen.getByTestId('spending-trend-svg')).toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByTestId('chart-bar-2026-04-10'));
    expect(await screen.findByTestId('chart-hover-tooltip')).toHaveTextContent('$7.50');

    // CostBasisBadge present for Actual & Estimated, not Simulated initially
    const basisCard = screen.getByTestId('breakdown-cost-basis');
    expect(within(basisCard).getByTestId('cost-basis-badge-actual')).toBeInTheDocument();
    expect(within(basisCard).getByTestId('cost-basis-badge-estimated')).toBeInTheDocument();
    expect(within(basisCard).queryByTestId('cost-basis-badge-simulated')).not.toBeInTheDocument();

    // Rankings and task table
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('80% of $10.00')).toBeInTheDocument();
    expect(screen.getByText('PLAT-42')).toBeInTheDocument();
    expect(screen.getByTestId('publish-report-btn')).toBeInTheDocument();

    // Privacy notice should NOT appear for Admin
    expect(screen.queryByTestId('member-privacy-notice')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('publish-report-btn'));
    expect(onOpenPublishReport).toHaveBeenCalledTimes(1);

    // Toggle Include Simulated ON -> re-queries with includeSimulated: true
    await user.click(screen.getByTestId('include-simulated-toggle'));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        'getAnalyticsSummary',
        expect.objectContaining({ includeSimulated: true })
      );
      expect(mockedInvoke).toHaveBeenCalledWith(
        'getTaskSpendTable',
        expect.objectContaining({ includeSimulated: true })
      );
      expect(mockedInvoke).toHaveBeenCalledWith(
        'getEmployeeRankings',
        expect.objectContaining({ includeSimulated: true })
      );
    });

    expect(await within(basisCard).findByTestId('cost-basis-badge-simulated')).toBeInTheDocument();
    expect(await screen.findByText('PLAT-99')).toBeInTheDocument();
  });

  it('scopes Project Dashboard to active projectKey and hides Project dropdown', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'getAnalyticsSummary') return realSummary;
      if (key === 'getTaskSpendTable') return sampleTasks;
      if (key === 'getEmployeeRankings') return sampleRankings;
      throw new Error(`Unexpected resolver: ${key}`);
    });

    render(<DashboardView projectKey="PLAT" role="Manager" />);

    expect(await screen.findByText('PLAT Project Dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('project-scope-pill')).toHaveTextContent('Scoped: PLAT');
    expect(screen.queryByLabelText('Project Filter')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith(
        'getAnalyticsSummary',
        expect.objectContaining({ projectKey: 'PLAT', includeSimulated: false })
      );
    });
  });

  it('shows Member privacy notice and hides Publish Report button for Member', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'getAnalyticsSummary') return realSummary;
      if (key === 'getTaskSpendTable') return sampleTasks;
      if (key === 'getEmployeeRankings') return [sampleRankings[1]];
      throw new Error(`Unexpected resolver: ${key}`);
    });

    render(<DashboardView role="Member" onOpenPublishReport={() => {}} />);

    expect(await screen.findByTestId('member-privacy-notice')).toHaveTextContent(
      'Showing your personal rank only'
    );
    expect(screen.queryByTestId('publish-report-btn')).not.toBeInTheDocument();
  });
});
