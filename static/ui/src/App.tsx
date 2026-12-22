import { useEffect, useState } from 'react';
import type { Role } from '../../../src/shared/types';
import { getViewContext, invokeResolver, type ForgeViewContext } from './bridge';
import { AdminSettingsView } from './components/AdminSettingsView';
import { AuditLogView } from './components/AuditLogView';
import { BudgetsView } from './components/BudgetsView';
import { DashboardView } from './components/DashboardView';
import { IssuePanel } from './components/IssuePanel';
import { PublishReportModal } from './components/PublishReportModal';

type PageTab = 'Dashboard' | 'Budgets' | 'Audit Events' | 'Settings';

const GLOBAL_TABS: PageTab[] = ['Dashboard', 'Budgets', 'Audit Events', 'Settings'];
const PROJECT_TABS: PageTab[] = ['Dashboard', 'Budgets'];
const ADMIN_ONLY_TABS = new Set<PageTab>(['Audit Events', 'Settings']);

interface AppBootstrapData {
  cloudId: string;
  accountId: string;
  actorName: string;
  role: Role;
  moduleType: string;
  issueKey: string | null;
  projectKey: string | null;
}

function ConsoleShell({
  title,
  subtitle,
  tabs,
  role,
  actorName,
  projectKey,
}: {
  title: string;
  subtitle: string;
  tabs: PageTab[];
  role: Role;
  actorName?: string;
  projectKey?: string | null;
}) {
  const [activeTab, setActiveTab] = useState<PageTab>('Dashboard');
  const [reportModalOpen, setReportModalOpen] = useState(false);

  return (
    <div className="page-shell">
      <header className="card">
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="issue-key-pill">SlopWatcher</span>
            <span className="role-pill" data-testid="resolved-role-pill">
              {role}
            </span>
            {actorName ? <span className="helper-text">{actorName}</span> : null}
          </div>
        </div>
        <h1 className="panel-title mt-8">{title}</h1>
        <p className="muted mt-8">{subtitle}</p>
        <nav className="tab-bar mt-12" aria-label="SlopWatcher navigation">
          {tabs.map((tab) => {
            const isAdminOnly = ADMIN_ONLY_TABS.has(tab);
            const isRestricted = isAdminOnly && role !== 'Admin';
            return (
              <button
                key={tab}
                type="button"
                className={`tab-button ${activeTab === tab ? 'tab-button--active' : ''} ${
                  isRestricted ? 'tab-button--restricted' : ''
                }`}
                onClick={() => setActiveTab(tab)}
                data-testid={`tab-${tab.toLowerCase().replace(/\s+/g, '-')}`}
              >
                {tab}
                {isRestricted ? ' (Admin)' : ''}
              </button>
            );
          })}
        </nav>
      </header>

      {activeTab === 'Dashboard' ? (
        <DashboardView
          projectKey={projectKey}
          role={role}
          onOpenPublishReport={
            role !== 'Member' ? () => setReportModalOpen(true) : undefined
          }
        />
      ) : activeTab === 'Budgets' ? (
        <BudgetsView projectKey={projectKey} />
      ) : activeTab === 'Audit Events' ? (
        <AuditLogView role={role} />
      ) : (
        <AdminSettingsView role={role} />
      )}

      <PublishReportModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        role={role}
        projectKey={projectKey}
      />
    </div>
  );
}

export function App() {
  const [context, setContext] = useState<ForgeViewContext | null>(null);
  const [bootstrap, setBootstrap] = useState<AppBootstrapData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const [ctx, boot] = await Promise.all([
          getViewContext(),
          invokeResolver<AppBootstrapData>('getAppBootstrap').catch(() => null),
        ]);
        setContext(ctx);
        if (boot) {
          setBootstrap(boot);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to read Forge view context.');
      }
    })();
  }, []);

  if (error) {
    return (
      <div className="panel-shell">
        <div className="card alert alert--error" role="alert">
          {error}
        </div>
      </div>
    );
  }

  if (!context) {
    return (
      <div className="panel-shell">
        <div className="card loading-state">Initializing SlopWatcher...</div>
      </div>
    );
  }

  const moduleType =
    bootstrap?.moduleType ?? context.extension?.type ?? context.moduleKey ?? 'jira:issuePanel';
  const role: Role = bootstrap?.role ?? 'Member';
  const actorName = bootstrap?.actorName;

  if (moduleType === 'jira:globalPage' || moduleType === 'slopwatcher-global-page') {
    return (
      <ConsoleShell
        title="Organization AI Spend Console"
        subtitle="Monitor AI spend, trends, Employee Rankings, Budgets, Audit Events, and Confluence Spend Reports across your Jira organization."
        tabs={GLOBAL_TABS}
        role={role}
        actorName={actorName}
      />
    );
  }

  if (moduleType === 'jira:projectPage' || moduleType === 'slopwatcher-project-page') {
    const projectKey = bootstrap?.projectKey ?? context.extension?.project?.key ?? 'Project';
    return (
      <ConsoleShell
        title={`${projectKey} AI Spend Console`}
        subtitle="Project-scoped spend analytics, Budget controls, and Confluence Spend Reports."
        tabs={PROJECT_TABS}
        role={role}
        actorName={actorName}
        projectKey={projectKey}
      />
    );
  }

  const issueKey = bootstrap?.issueKey ?? context.extension?.issue?.key ?? 'DEMO-1';
  const projectKey =
    bootstrap?.projectKey ??
    context.extension?.project?.key ??
    (issueKey.includes('-') ? issueKey.split('-')[0] : 'DEMO');

  return <IssuePanel issueKey={issueKey} projectKey={projectKey} />;
}

export default App;
