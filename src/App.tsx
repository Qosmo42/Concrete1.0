import { useCallback, useEffect, useRef, useState } from 'react';
import { Layout } from './components/Layout';
import { ToastNotice } from './components/SharedUI';
import { apiRequest, setAuthToken } from './lib/api';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { CaseWorkspacePage, CasesListPage, NewCasePage } from './pages/CasesPages';
import { EvidenceDetailPage, EvidenceVaultPage } from './pages/EvidencePages';
import { AiCommandPage } from './pages/AiCommandPage';
import { GraphPage } from './pages/GraphPage';
import { FinancialPage } from './pages/FinancialPage';
import { ThreatIntelPage, TimelinePage } from './pages/ThreatTimelinePages';
import { CommunicationsPage, CrossCasePage, ScamCampaignsPage } from './pages/CorrelationPages';
import { ReportsPage } from './pages/ReportsPage';
import {
  AgenciesPage,
  AuditCenterPage,
  LegalRequestsPage,
  SettingsPage,
  TasksPage,
  UsersPage,
} from './pages/OperationsPages';
import type { NotificationItem, PageId, PublicUser } from './types/sentrix';

export default function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('case-001');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>('ev-001');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadNotifications = useCallback(() => {
    apiRequest<{ notifications: NotificationItem[] }>('/api/v1/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) loadNotifications();
  }, [user, loadNotifications]);

  const handleAuthenticated = (authenticatedUser: PublicUser) => {
    setUser(authenticatedUser);
    setActivePage('overview');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    setAuthToken('');
    setUser(null);
    setNotifications([]);
    setToast(null);
  };

  const handleOpenCase = (caseId: string) => {
    setSelectedCaseId(caseId);
    setActivePage('case-workspace');
  };

  const handleOpenEvidence = (evidenceId: string) => {
    setSelectedEvidenceId(evidenceId);
    setActivePage('evidence-detail');
  };

  const handleMarkNotificationsRead = async () => {
    await apiRequest('/api/v1/notifications/read-all', { method: 'POST' }).catch(() => {});
    loadNotifications();
  };

  if (!user) {
    return <LoginPage onAuthenticated={handleAuthenticated} />;
  }

  const breadcrumbSuffix =
    activePage === 'case-workspace'
      ? selectedCaseId
      : activePage === 'evidence-detail'
        ? selectedEvidenceId
        : undefined;

  return (
    <>
      <Layout
        user={user}
        activePage={activePage}
        onNavigate={setActivePage}
        onOpenCase={handleOpenCase}
        onLogout={handleLogout}
        notifications={notifications}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        breadcrumbSuffix={breadcrumbSuffix}
      >
        {activePage === 'overview' && (
          <OverviewPage onNavigate={setActivePage} onOpenCase={handleOpenCase} />
        )}
        {activePage === 'cases' && (
          <CasesListPage onOpenCase={handleOpenCase} onNavigate={setActivePage} />
        )}
        {activePage === 'new-case' && (
          <NewCasePage onCreated={handleOpenCase} onCancel={() => setActivePage('cases')} />
        )}
        {activePage === 'case-workspace' && (
          <CaseWorkspacePage
            caseId={selectedCaseId}
            onBack={() => setActivePage('cases')}
            onOpenEvidence={handleOpenEvidence}
            onNavigate={setActivePage}
            onNotify={notify}
          />
        )}
        {activePage === 'evidence' && (
          <EvidenceVaultPage
            initialEvidenceId={selectedEvidenceId}
            onOpenCase={handleOpenCase}
            onNotify={notify}
          />
        )}
        {activePage === 'evidence-detail' && (
          <EvidenceDetailPage
            evidenceId={selectedEvidenceId}
            onBack={() => setActivePage('evidence')}
            onOpenCase={handleOpenCase}
            onNotify={notify}
          />
        )}
        {activePage === 'ai-command' && <AiCommandPage onNotify={notify} />}
        {activePage === 'identity-graph' && <GraphPage onOpenCase={handleOpenCase} />}
        {activePage === 'financial' && <FinancialPage onNotify={notify} />}
        {activePage === 'threat-intel' && <ThreatIntelPage onNotify={notify} />}
        {activePage === 'timeline' && <TimelinePage onOpenEvidence={handleOpenEvidence} />}
        {activePage === 'cross-case' && <CrossCasePage onOpenCase={handleOpenCase} />}
        {activePage === 'campaigns' && <ScamCampaignsPage onOpenCase={handleOpenCase} />}
        {activePage === 'communications' && <CommunicationsPage onOpenEvidence={handleOpenEvidence} />}
        {activePage === 'reports' && <ReportsPage onNotify={notify} />}
        {activePage === 'tasks' && <TasksPage onNotify={notify} />}
        {activePage === 'legal-requests' && <LegalRequestsPage onNotify={notify} />}
        {activePage === 'audit' && <AuditCenterPage />}
        {activePage === 'agencies' && <AgenciesPage />}
        {activePage === 'users' && <UsersPage />}
        {activePage === 'settings' && <SettingsPage onNotify={notify} />}
      </Layout>

      {toast && (
        <ToastNotice
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}
    </>
  );
}
