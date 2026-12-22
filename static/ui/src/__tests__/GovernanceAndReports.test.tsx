import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsSummary, SpendReportResult } from '../../../../src/shared/types';
import { App } from '../App';
import { getViewContext, invokeResolver } from '../bridge';
import { PublishReportModal } from '../components/PublishReportModal';

vi.mock('../bridge', () => ({
  invokeResolver: vi.fn(),
  getViewContext: vi.fn(),
}));

const mockedInvoke = vi.mocked(invokeResolver);
const mockedGetContext = vi.mocked(getViewContext);

const emptySummary: AnalyticsSummary = {
  totalRealSpendUsd: 12.5,
  totalSimulatedSpendUsd: 0,
  activeRunsCount: 1,
  totalRunsCount: 4,
  totalInputTokens: 10000,
  totalOutputTokens: 2500,
  totalCachedTokens: 3000,
  estimatedCacheSavingsUsd: 0.45,
  activeBudgetAlertsCount: 0,
  byDate: [],
  byAgent: [],
  byBackingModel: [],
  byProject: [],
  byCostBasis: [],
};

describe('PublishReportModal & App Navigation', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    mockedGetContext.mockReset();
  });

  it('loads Confluence spaces, defaults Include Simulated to OFF, publishes report, and displays direct clickable link', async () => {
    const published: SpendReportResult = {
      pageId: 'pg-99',
      title: 'Q2 AI Spend Report',
      url: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/pg-99',
      spaceId: 'sp-eng',
      publishedAt: '2026-04-15T10:00:00.000Z',
    };

    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'listConfluenceSpaces') {
        return [
          { id: 'sp-eng', key: 'ENG', name: 'Engineering' },
          { id: 'sp-fin', key: 'FIN', name: 'Finance' },
        ];
      }
      if (key === 'publishSpendReport') {
        return published;
      }
      return null;
    });

    const user = userEvent.setup();
    render(
      <PublishReportModal
        isOpen={true}
        onClose={vi.fn()}
        role="Admin"
        defaultStartDate="2026-04-01"
        defaultEndDate="2026-04-30"
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Engineering (ENG)' })).toBeInTheDocument();
    });

    const simCheckbox = screen.getByTestId('report-include-simulated-checkbox') as HTMLInputElement;
    expect(simCheckbox.checked).toBe(false);

    await user.type(screen.getByLabelText('Report Title'), 'Q2 AI Spend Report');
    await user.selectOptions(screen.getByLabelText('Confluence Space'), 'sp-fin');
    await user.click(simCheckbox);
    await user.click(screen.getByTestId('confirm-publish-report-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('published-report-link')).toBeInTheDocument();
    });

    const link = screen.getByTestId('published-report-link') as HTMLAnchorElement;
    expect(link.href).toBe('https://acme.atlassian.net/wiki/spaces/ENG/pages/pg-99');
    expect(link.target).toBe('_blank');

    expect(mockedInvoke).toHaveBeenCalledWith('publishSpendReport', {
      title: 'Q2 AI Spend Report',
      spaceId: 'sp-fin',
      spaceKey: 'FIN',
      projectKey: null,
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      includeSimulated: true,
    });
  });

  it('displays API error alert when publishing fails', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'listConfluenceSpaces') {
        return [{ id: 'sp-eng', key: 'ENG', name: 'Engineering' }];
      }
      if (key === 'publishSpendReport') {
        throw new Error('Failed to create Confluence page (HTTP 403): Forbidden');
      }
      return null;
    });

    const user = userEvent.setup();
    render(
      <PublishReportModal
        isOpen={true}
        onClose={vi.fn()}
        role="Manager"
        projectKey="PLAT"
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Engineering (ENG)' })).toBeInTheDocument();
    });

    expect(screen.getByDisplayValue('Project PLAT')).toBeDisabled();

    await user.click(screen.getByTestId('confirm-publish-report-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('publish-error-alert')).toHaveTextContent('HTTP 403');
    });
  });

  it('renders Global Dashboard tabs defaulting to Dashboard with resolved Admin role and opens PublishReportModal', async () => {
    mockedGetContext.mockResolvedValue({
      cloudId: 'cloud-1',
      accountId: 'acc-admin',
      extension: { type: 'jira:globalPage' },
    });
    mockedInvoke.mockImplementation(async (key) => {
      switch (key) {
        case 'getAppBootstrap':
          return {
            cloudId: 'cloud-1',
            accountId: 'acc-admin',
            actorName: 'Ada Admin',
            role: 'Admin',
            moduleType: 'jira:globalPage',
            issueKey: null,
            projectKey: null,
          };
        case 'getAnalyticsSummary':
          return emptySummary;
        case 'getTaskSpendTable':
        case 'getEmployeeRankings':
        case 'listBudgetStatuses':
        case 'listAuditEvents':
        case 'listAllPricingSnapshots':
        case 'listRoleOverrides':
        case 'listProjectWorkspaces':
          return [];
        case 'getGatewayHealth':
          return {
            reachable: true,
            status: 'ok',
            litellmConfigured: true,
            geminiConfigured: true,
            anthropicConfigured: false,
            openaiConfigured: false,
            checkedAt: '2026-04-15T10:00:00.000Z',
          };
        case 'listConfluenceSpaces':
          return [{ id: 'sp-eng', key: 'ENG', name: 'Engineering' }];
        default:
          return null;
      }
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-view')).toBeInTheDocument();
    });

    expect(screen.getByTestId('resolved-role-pill')).toHaveTextContent('Admin');
    expect(screen.getByTestId('tab-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('tab-budgets')).toBeInTheDocument();
    expect(screen.getByTestId('tab-audit-events')).toHaveTextContent('Audit Events');
    expect(screen.getByTestId('tab-settings')).toHaveTextContent('Settings');

    // Open Publish Report modal from Dashboard
    await user.click(screen.getByTestId('publish-report-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('publish-report-modal')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Close modal' }));

    // Switch to Audit Events and Settings
    await user.click(screen.getByTestId('tab-audit-events'));
    await waitFor(() => {
      expect(screen.getByTestId('audit-log-view')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('tab-settings'));
    await waitFor(() => {
      expect(screen.getByTestId('admin-settings-view')).toBeInTheDocument();
    });
  });

  it('renders Project Dashboard scoped to projectKey with Dashboard and Budgets tabs only', async () => {
    mockedGetContext.mockResolvedValue({
      cloudId: 'cloud-1',
      accountId: 'acc-mgr',
      extension: { type: 'jira:projectPage', project: { key: 'PLAT' } },
    });
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'getAppBootstrap') {
        return {
          cloudId: 'cloud-1',
          accountId: 'acc-mgr',
          actorName: 'Grace Manager',
          role: 'Manager',
          moduleType: 'jira:projectPage',
          issueKey: null,
          projectKey: 'PLAT',
        };
      }
      if (key === 'getAnalyticsSummary') return emptySummary;
      if (key === 'listConfluenceSpaces') return [{ id: 'sp-eng', key: 'ENG', name: 'Engineering' }];
      return [];
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-view')).toBeInTheDocument();
    });

    expect(screen.getByText('PLAT AI Spend Console')).toBeInTheDocument();
    expect(screen.getByTestId('project-scope-pill')).toHaveTextContent('Scoped: PLAT');
    expect(screen.getByTestId('tab-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('tab-budgets')).toBeInTheDocument();
    expect(screen.queryByTestId('tab-audit-events')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-settings')).not.toBeInTheDocument();

    // Open Publish Report modal pre-scoped to PLAT
    await user.click(screen.getByTestId('publish-report-btn'));
    await waitFor(() => {
      expect(screen.getByDisplayValue('Project PLAT')).toBeDisabled();
    });
  });
});
