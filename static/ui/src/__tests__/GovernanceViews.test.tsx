import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AuditEvent,
  PricingSnapshot,
  ProjectWorkspaceConfig,
  RoleOverride,
} from '../../../../src/shared/types';
import { invokeResolver } from '../bridge';
import { AdminSettingsView, type GatewayHealthStatus } from '../components/AdminSettingsView';
import { AuditLogView } from '../components/AuditLogView';

vi.mock('../bridge', () => ({
  invokeResolver: vi.fn(),
  getViewContext: vi.fn(),
}));

const mockedInvoke = vi.mocked(invokeResolver);

const sampleHealth: GatewayHealthStatus = {
  reachable: true,
  status: 'ok',
  litellmConfigured: true,
  geminiConfigured: true,
  anthropicConfigured: false,
  openaiConfigured: true,
  checkedAt: '2026-04-12T10:00:00.000Z',
};

const sampleSnapshots: PricingSnapshot[] = [
  {
    id: 'ps-flash-v1',
    backingModel: 'gemini/gemini-2.5-flash',
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    cachedPerMillionUsd: 0.0375,
    version: 1,
    isActive: true,
    createdBy: 'system',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const sampleOverrides: RoleOverride[] = [
  {
    accountId: 'acc-grace',
    displayName: 'Grace Hopper',
    role: 'Manager',
    updatedBy: 'acc-admin',
    updatedAt: '2026-04-10T10:00:00.000Z',
  },
];

const sampleWorkspaces: ProjectWorkspaceConfig[] = [
  {
    projectKey: 'PLAT',
    repoPath: '/workspaces/platform',
    updatedBy: 'acc-admin',
    updatedAt: '2026-04-10T10:00:00.000Z',
  },
];

const sampleAuditEvents: AuditEvent[] = [
  {
    id: 'evt-1',
    cloudId: 'cloud-1',
    actorAccountId: 'acc-admin',
    actorName: 'Ada Admin',
    eventType: 'pricing.updated',
    projectKey: 'PLAT',
    issueKey: 'PLAT-42',
    summary: 'Published Pricing Snapshot v2 for gemini/gemini-2.5-flash',
    metadataJson: JSON.stringify({ version: 2, backingModel: 'gemini/gemini-2.5-flash' }),
    createdAt: '2026-04-12T08:00:00.000Z',
  },
];

describe('Governance UI views (AdminSettingsView & AuditLogView)', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('blocks non-Admin users from AdminSettingsView', () => {
    const { rerender } = render(<AdminSettingsView role="Member" />);
    expect(screen.getByTestId('admin-access-required')).toHaveTextContent('Admin access required');
    expect(mockedInvoke).not.toHaveBeenCalled();

    rerender(<AdminSettingsView role="Manager" />);
    expect(screen.getByTestId('admin-access-required')).toHaveTextContent('Current Role: Manager');
    expect(mockedInvoke).not.toHaveBeenCalled();
  });

  it('allows Admins to publish a Pricing Snapshot version, manage Role overrides, and set workspace paths', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      switch (key) {
        case 'getGatewayHealth':
          return sampleHealth;
        case 'listAllPricingSnapshots':
          return sampleSnapshots;
        case 'createPricingSnapshotVersion':
          return { ...sampleSnapshots[0], id: 'ps-flash-v2', version: 2 };
        case 'listRoleOverrides':
          return sampleOverrides;
        case 'setRoleOverride':
          return { accountId: 'acc-linus', displayName: 'Linus', role: 'Admin', updatedBy: 'acc-admin', updatedAt: '2026-04-12T10:00:00.000Z' };
        case 'removeRoleOverride':
          return { removed: true };
        case 'listProjectWorkspaces':
          return sampleWorkspaces;
        case 'setProjectWorkspace':
          return { projectKey: 'FIN', repoPath: '/repos/fin', updatedBy: 'acc-admin', updatedAt: '2026-04-12T10:00:00.000Z' };
        default:
          throw new Error(`Unexpected resolver call: ${key}`);
      }
    });

    const user = userEvent.setup();
    render(<AdminSettingsView role="Admin" />);

    expect(await screen.findByTestId('gateway-health-badges')).toHaveTextContent('Reachable');
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getByText('/workspaces/platform')).toBeInTheDocument();

    // Publish new Pricing Snapshot version
    await user.type(screen.getByLabelText('Backing Model'), 'gemini/gemini-2.5-flash');
    await user.type(screen.getByLabelText('Input ($/1M tokens)'), '0.25');
    await user.type(screen.getByLabelText('Output ($/1M tokens)'), '1.0');
    await user.clear(screen.getByLabelText('Cached ($/1M tokens)'));
    await user.type(screen.getByLabelText('Cached ($/1M tokens)'), '0.05');
    await user.click(screen.getByRole('button', { name: /Publish New Version/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('createPricingSnapshotVersion', {
        backingModel: 'gemini/gemini-2.5-flash',
        inputPerMillionUsd: 0.25,
        outputPerMillionUsd: 1.0,
        cachedPerMillionUsd: 0.05,
      });
    });

    // Add Role override
    await user.type(screen.getByLabelText('Account ID'), 'acc-linus');
    await user.type(screen.getByLabelText('Display Name'), 'Linus');
    await user.selectOptions(screen.getByLabelText('Override Role'), 'Admin');
    await user.click(screen.getByRole('button', { name: /Save Role Override/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('setRoleOverride', {
        accountId: 'acc-linus',
        displayName: 'Linus',
        role: 'Admin',
      });
    });

    // Remove existing Role override
    await user.click(screen.getByRole('button', { name: /Remove Override/i }));
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('removeRoleOverride', {
        accountId: 'acc-grace',
      });
    });

    // Set project workspace path
    await user.type(screen.getByLabelText('Project Key'), 'fin');
    await user.type(screen.getByLabelText('Repository Path'), '/repos/fin');
    await user.click(screen.getByRole('button', { name: /Save Workspace Path/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('setProjectWorkspace', {
        projectKey: 'FIN',
        repoPath: '/repos/fin',
      });
    });
  });

  it('blocks non-Admin users from AuditLogView', () => {
    const { rerender } = render(<AuditLogView role="Member" />);
    expect(screen.getByTestId('audit-access-required')).toHaveTextContent('Admin access required');
    expect(mockedInvoke).not.toHaveBeenCalled();

    rerender(<AuditLogView role="Manager" />);
    expect(screen.getByTestId('audit-access-required')).toHaveTextContent('Current Role: Manager');
    expect(mockedInvoke).not.toHaveBeenCalled();
  });

  it('allows Admins to filter Audit Events and expand metadata JSON', async () => {
    mockedInvoke.mockResolvedValue(sampleAuditEvents);

    const user = userEvent.setup();
    render(<AuditLogView role="Admin" />);

    expect(
      await screen.findByText('Published Pricing Snapshot v2 for gemini/gemini-2.5-flash')
    ).toBeInTheDocument();

    // Expand JSON metadata
    await user.click(screen.getByRole('button', { name: /View JSON/i }));
    expect(screen.getByTestId('audit-metadata-evt-1')).toHaveTextContent('"version": 2');

    // Apply filters
    await user.type(screen.getByLabelText('Actor'), 'Ada');
    await user.selectOptions(screen.getByLabelText('Event Type'), 'pricing.updated');
    await user.type(screen.getByLabelText('Start Date'), '2026-04-01');
    await user.type(screen.getByLabelText('End Date'), '2026-04-30');
    await user.type(screen.getByLabelText('Project Key'), 'plat');
    await user.type(screen.getByLabelText('Jira Issue Key'), 'plat-42');
    await user.click(screen.getByRole('button', { name: /Apply Filters/i }));

    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('listAuditEvents', {
        limit: 200,
        actor: 'Ada',
        eventType: 'pricing.updated',
        startDate: '2026-04-01',
        endDate: '2026-04-30',
        projectKey: 'PLAT',
        issueKey: 'PLAT-42',
      });
    });
  });

  it('allows Admins to load and clear the Demo Dataset from AdminSettingsView', async () => {
    mockedInvoke.mockImplementation(async (key) => {
      switch (key) {
        case 'getGatewayHealth':
          return sampleHealth;
        case 'listAllPricingSnapshots':
          return sampleSnapshots;
        case 'listRoleOverrides':
          return sampleOverrides;
        case 'listProjectWorkspaces':
          return sampleWorkspaces;
        case 'seedDemoData':
          return {
            runsSeeded: 18,
            activeRunsSeeded: 2,
            spendEntriesSeeded: 16,
            budgetsSeeded: 6,
            auditEventsSeeded: 6,
          };
        case 'clearDemoData':
          return { cleared: true };
        default:
          throw new Error(`Unexpected resolver call: ${key}`);
      }
    });

    const user = userEvent.setup();
    render(<AdminSettingsView role="Admin" />);

    const demoSection = await screen.findByTestId('demo-dataset-section');
    await user.click(screen.getByRole('button', { name: /Load Demo Data/i }));
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('seedDemoData');
    });
    expect(demoSection).toHaveTextContent('16 Spend Entries, 2 Active Agent Runs, and 6 Budgets');

    await user.click(screen.getByRole('button', { name: /Clear Demo Data/i }));
    await waitFor(() => {
      expect(mockedInvoke).toHaveBeenCalledWith('clearDemoData');
    });
    expect(demoSection).toHaveTextContent('Cleared all demo records');
  });
});
