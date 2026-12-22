import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BudgetStatus, IssuePanelData } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { BudgetsView } from '../components/BudgetsView';
import { IssuePanel } from '../components/IssuePanel';

vi.mock('../bridge', () => ({
  invokeResolver: vi.fn(),
  getViewContext: vi.fn(),
}));

const mockedInvoke = vi.mocked(invokeResolver);

const sampleBudgetStatus: BudgetStatus = {
  budget: {
    id: 'bdg-1',
    cloudId: 'cloud-123',
    scope: 'issue',
    scopeKey: 'PLAT-42',
    label: 'Issue Cap',
    limitUsd: 2,
    warningThresholdPct: 80,
    hardCap: true,
    isActive: true,
    createdBy: 'acc-ada',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
  },
  period: 'lifetime',
  periodSpendUsd: 1.7,
  activeHoldsUsd: 0.1,
  availableUsd: 0.2,
  utilizationPct: 90,
  isWarning: true,
  isExhausted: false,
};

describe('BudgetsView & IssuePanel budget UX', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('lists Budgets and allows creating a new Budget across scopes', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'listBudgetStatuses') return [sampleBudgetStatus];
      if (key === 'createBudget') return sampleBudgetStatus.budget;
      throw new Error(`Unexpected resolver call: ${key}`);
    });

    const user = userEvent.setup();
    render(<BudgetsView />);

    expect(await screen.findByText('Issue Cap')).toBeInTheDocument();
    expect(screen.getByText('Warning')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Budget Scope'), 'project');
    await user.clear(screen.getByLabelText('Target Key'));
    await user.type(screen.getByLabelText('Target Key'), 'PLAT');
    await user.clear(screen.getByLabelText('Limit (USD)'));
    await user.type(screen.getByLabelText('Limit (USD)'), '50');
    await user.click(screen.getByRole('button', { name: /Create Budget/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('createBudget', {
        scope: 'project',
        scopeKey: 'PLAT',
        label: undefined,
        limitUsd: 50,
        warningThresholdPct: 80,
        hardCap: true,
      });
    });
  });

  it('shows soft warning banner and BUDGET_BLOCKED alert naming blocking Budget Scope on IssuePanel', async () => {
    const panelData: IssuePanelData = {
      issue: {
        issueKey: 'PLAT-42',
        projectKey: 'PLAT',
        summary: 'Add webhook retry backoff',
        description: 'Backoff details',
        comments: [],
      },
      role: 'Admin',
      runs: [],
      spendEntries: [],
      applicableBudgets: [sampleBudgetStatus],
      activeModels: [
        {
          id: 'ps-gemini-2-5-flash-v1',
          backingModel: 'gemini/gemini-2.5-flash',
          inputPerMillionUsd: 0.15,
          outputPerMillionUsd: 0.6,
          cachedPerMillionUsd: 0.0375,
          version: 1,
          isActive: true,
          createdBy: 'system',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      warnings: [sampleBudgetStatus],
    };

    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'getIssuePanelData') return panelData;
      if (key === 'startAgentRun') {
        return {
          ok: false,
          run: null,
          spendEntry: null,
          errorCode: 'BUDGET_BLOCKED',
          error: "Blocked by Jira Issue Budget 'Issue Cap' (PLAT-42): $0.00 available of $2.00.",
          blockingBudget: { ...sampleBudgetStatus, availableUsd: 0, utilizationPct: 100, isExhausted: true },
        };
      }
      throw new Error(`Unexpected resolver call: ${key}`);
    });

    const user = userEvent.setup();
    render(<IssuePanel issueKey="PLAT-42" projectKey="PLAT" />);

    expect(await screen.findByTestId('budget-warning-banner')).toHaveTextContent('90%');

    await user.selectOptions(screen.getByLabelText('Execution Mode'), 'live');
    await user.click(screen.getByRole('button', { name: /Run Agent/i }));

    const alert = await screen.findByTestId('run-error-alert');
    expect(alert).toHaveTextContent('Budget Blocked (Jira Issue Scope):');
    expect(alert).toHaveTextContent('Issue Cap');
  });

  it('Bug #3: does not duplicate scope prefix when Budget label already starts with scope label', async () => {
    const prefixedStatus: BudgetStatus = {
      ...sampleBudgetStatus,
      budget: {
        ...sampleBudgetStatus.budget,
        id: 'bdg-prefixed',
        scope: 'issue',
        scopeKey: 'KAN-3',
        label: 'Jira Issue: KAN-3',
      },
    };
    const panelData: IssuePanelData = {
      issue: {
        issueKey: 'KAN-3',
        projectKey: 'KAN',
        summary: 'Build Task List UI',
        description: 'Details',
        comments: [],
      },
      role: 'Admin',
      runs: [],
      spendEntries: [],
      applicableBudgets: [prefixedStatus],
      activeModels: [],
      warnings: [],
    };
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'listBudgetStatuses') return [prefixedStatus];
      if (key === 'getIssuePanelData') return panelData;
      throw new Error(`Unexpected resolver call: ${key}`);
    });

    const { container: panelContainer } = render(<IssuePanel issueKey="KAN-3" projectKey="KAN" />);
    await screen.findByTestId('budgets-section');
    expect(panelContainer.textContent).not.toContain('Jira Issue: Jira Issue:');
    expect(panelContainer.textContent).toContain('Jira Issue: KAN-3');
  });
});
