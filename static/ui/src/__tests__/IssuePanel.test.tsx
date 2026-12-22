import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRun, IssuePanelData, SpendEntry } from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { IssuePanel } from '../components/IssuePanel';

vi.mock('../bridge', () => ({
  invokeResolver: vi.fn(),
  getViewContext: vi.fn(),
}));

const mockedInvoke = vi.mocked(invokeResolver);

const initialPanelData: IssuePanelData = {
  issue: {
    issueKey: 'PLAT-42',
    projectKey: 'PLAT',
    summary: 'Add webhook retry backoff',
    description: 'Implement exponential backoff with jitter.',
    comments: [{ id: 'c1', author: 'Grace', body: 'Cap retry delay at 60 seconds.' }],
  },
  role: 'Member',
  runs: [],
  spendEntries: [],
  applicableBudgets: [],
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
    {
      id: 'ps-claude-sonnet-4-20250514-v1',
      backingModel: 'claude-sonnet-4-20250514',
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      cachedPerMillionUsd: 0.3,
      version: 1,
      isActive: true,
      createdBy: 'system',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  warnings: [],
};

const completedRun: AgentRun = {
  id: 'run-123',
  cloudId: 'cloud-123',
  accountId: 'acc-ada',
  actorName: 'Ada Lovelace',
  projectKey: 'PLAT',
  issueKey: 'PLAT-42',
  agent: 'codex',
  backingModel: 'claude-sonnet-4-20250514',
  deliverableStyle: 'review',
  instructions: 'Check retry bounds.',
  executionMode: 'simulated',
  status: 'COMPLETED',
  remoteJobId: null,
  reservedUsd: 0,
  effectiveCeilingUsd: null,
  deliverable: '## Simulated Technical Review — PLAT-42\n- Confirm retry cap of 60s.',
  errorMessage: null,
  jiraCommentPosted: true,
  expiresAt: '2026-04-01T12:15:00.000Z',
  createdAt: '2026-04-01T12:00:00.000Z',
  completedAt: '2026-04-01T12:00:01.000Z',
};

const completedSpend: SpendEntry = {
  id: 'spd-123',
  runId: 'run-123',
  cloudId: 'cloud-123',
  accountId: 'acc-ada',
  actorName: 'Ada Lovelace',
  projectKey: 'PLAT',
  issueKey: 'PLAT-42',
  agent: 'codex',
  backingModel: 'claude-sonnet-4-20250514',
  inputTokens: 1450,
  outputTokens: 620,
  cachedTokens: 310,
  costUsd: 0.013743,
  costBasis: 'simulated',
  pricingSnapshotId: 'ps-claude-sonnet-4-20250514-v1',
  createdAt: '2026-04-01T12:00:01.000Z',
};

describe('IssuePanel', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('loads issue context, switches options, launches a Simulated run, and renders deliverable & Spend Entry', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      if (key === 'getIssuePanelData') return initialPanelData;
      if (key === 'startAgentRun') {
        return { ok: true, run: completedRun, spendEntry: completedSpend };
      }
      throw new Error(`Unexpected resolver call: ${key}`);
    });

    const user = userEvent.setup();
    render(<IssuePanel issueKey="PLAT-42" projectKey="PLAT" />);

    expect(await screen.findByText('Add webhook retry backoff')).toBeInTheDocument();
    expect(screen.getByText('PLAT-42')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Agent'), 'codex');
    await user.selectOptions(screen.getByLabelText('Backing Model'), 'claude-sonnet-4-20250514');
    await user.selectOptions(screen.getByLabelText('Deliverable Style'), 'review');
    await user.type(screen.getByLabelText('Instructions'), 'Check retry bounds.');

    await user.click(screen.getByRole('button', { name: /Run Agent/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('startAgentRun', {
        issueKey: 'PLAT-42',
        projectKey: 'PLAT',
        agent: 'codex',
        backingModel: 'claude-sonnet-4-20250514',
        deliverableStyle: 'review',
        instructions: 'Check retry bounds.',
        executionMode: 'simulated',
      });
    });

    expect(await screen.findByText(/Simulated Technical Review — PLAT-42/)).toBeInTheDocument();
    expect(screen.getByText('1,450')).toBeInTheDocument();
    expect(screen.getByText('620')).toBeInTheDocument();
    expect(screen.getByText('310')).toBeInTheDocument();
    expect(screen.getAllByText('$0.013743').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByTestId('cost-basis-badge-simulated').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Posted')).toBeInTheDocument();
  });
});
