import { CheckCircle2, Copy, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuthPage } from './pages/AuthPages';
import { BuildsPage } from './pages/BuildsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { DockerPage } from './pages/DockerPage';
import { GitHubPage } from './pages/GitHubPage';
import { HistoryPage } from './pages/HistoryPage';
import { LandingPage } from './pages/LandingPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PipelinesPage } from './pages/PipelinesPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SettingsPage } from './pages/SettingsPage';
import type {
  AnalyticsData,
  Build,
  BuildLogEntry,
  Deployment,
  IntegrationStatus,
  NotificationItem,
  PageRoute,
  Pipeline,
  Project,
  PublicUser,
  WebhookEvent,
} from './types';

export default function App() {
  const [route, setRoute] = useState<PageRoute>('landing');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [darkMode, setDarkMode] = useState(false);

  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [builds, setBuilds] = useState<Build[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEvent[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [liveLogs, setLiveLogs] = useState<Record<string, BuildLogEntry[]>>({});
  const [selectedBuildId, setSelectedBuildId] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [oauthSetupModal, setOauthSetupModal] = useState<{ callbackUrl: string; message: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((curr) => (curr === text ? null : curr)), 4000);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [meRes, prjRes, pipRes, bldRes, depRes, ntfRes, whRes, anRes] = await Promise.all([
        apiFetch<{ user: PublicUser }>('/api/auth/me'),
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ pipelines: Pipeline[] }>('/api/pipelines'),
        apiFetch<{ builds: Build[] }>('/api/builds'),
        apiFetch<{ deployments: Deployment[] }>('/api/deployments'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
        apiFetch<{ events: WebhookEvent[] }>('/api/webhooks/events'),
        apiFetch<AnalyticsData>('/api/analytics'),
      ]);
      setUser(meRes.user);
      setProjects(prjRes.projects);
      setPipelines(pipRes.pipelines);
      setBuilds(bldRes.builds);
      setDeployments(depRes.deployments);
      setNotifications(ntfRes.notifications);
      setWebhookEvents(whRes.events);
      setAnalytics(anRes);
    } catch {
      // Auth lost or transient failure
    }
  }, []);

  // Load integration status & restore OAuth cookie session if present
  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<IntegrationStatus>('/api/integrations/status').catch(() => null),
      apiFetch<{ authenticated: boolean; user?: PublicUser; token?: string }>('/api/auth/status').catch(
        (): { authenticated: boolean; user?: PublicUser; token?: string } => ({ authenticated: false }),
      ),
    ]).then(async ([intStatus, authStatus]) => {
      if (!active) return;
      if (intStatus) setIntegrationStatus(intStatus);
      if (authStatus.authenticated && authStatus.user) {
        if (authStatus.token) setAuthToken(authStatus.token);
        setUser(authStatus.user);
        setRoute('dashboard');
        await refreshWorkspace();
      }
      setAuthChecking(false);
    });
    return () => {
      active = false;
    };
  }, [refreshWorkspace]);

  // Connect live WebSocket stream when authenticated
  useEffect(() => {
    if (!user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    const token = getAuthToken();
    if (!token) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type: string; payload?: unknown };
        if (msg.type === 'auth:ok') {
          setWsConnected(true);
        } else if (msg.type === 'build:log' && msg.payload) {
          const entry = msg.payload as BuildLogEntry;
          setLiveLogs((prev) => {
            const list = prev[entry.buildId] || [];
            if (list.some((l) => l.id === entry.id)) return prev;
            return { ...prev, [entry.buildId]: [...list, entry] };
          });
        } else if (msg.type === 'build:updated' && msg.payload) {
          const updated = msg.payload as Build;
          setBuilds((prev) => {
            const exists = prev.some((b) => b.id === updated.id);
            if (!exists) return [updated, ...prev];
            return prev.map((b) => (b.id === updated.id ? updated : b));
          });
        } else if (msg.type === 'deployment:updated' && msg.payload) {
          const dep = msg.payload as Deployment;
          setDeployments((prev) => {
            const exists = prev.some((d) => d.id === dep.id);
            if (!exists) return [dep, ...prev];
            return prev.map((d) => (d.id === dep.id ? dep : d));
          });
          apiFetch<AnalyticsData>('/api/analytics').then(setAnalytics).catch(() => {});
        } else if (msg.type === 'notification:created' && msg.payload) {
          const ntf = msg.payload as NotificationItem;
          setNotifications((prev) => (prev.some((n) => n.id === ntf.id) ? prev : [ntf, ...prev]));
        } else if (msg.type === 'webhook:received' && msg.payload) {
          const ev = msg.payload as WebhookEvent;
          setWebhookEvents((prev) => (prev.some((w) => w.id === ev.id) ? prev : [ev, ...prev]));
        }
      } catch {
        // Ignore malformed message
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [user]);

  const handleAuthenticated = async (token: string, authedUser: PublicUser) => {
    setAuthToken(token);
    setUser(authedUser);
    setRoute('dashboard');
    await refreshWorkspace();
  };

  const handleEnterDemo = async () => {
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/demo', {
        method: 'POST',
      });
      await handleAuthenticated(res.token, res.user);
      showToast('Entered clearly labeled Demo Workspace.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start demo mode.');
    }
  };

  const handleGitHubAuthSuccess = async () => {
    try {
      const st = await apiFetch<{ authenticated: boolean; user?: PublicUser; token?: string }>('/api/auth/status');
      if (st.authenticated && st.user) {
        if (st.token) setAuthToken(st.token);
        setUser(st.user);
        setRoute(user ? 'github' : 'dashboard');
        await refreshWorkspace();
        showToast('GitHub account connected.');
      }
    } catch {
      showToast('GitHub connected. Refreshing workspace...');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setProjects([]);
    setPipelines([]);
    setBuilds([]);
    setDeployments([]);
    setNotifications([]);
    setLiveLogs({});
    setRoute('landing');
  };

  const handleTriggerPipeline = async (pipelineId: string) => {
    try {
      const res = await apiFetch<{ build: Build; message: string }>(`/api/pipelines/${pipelineId}/trigger`, {
        method: 'POST',
      });
      setSelectedBuildId(res.build.id);
      setRoute('builds');
      showToast(res.message);
      await refreshWorkspace();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not trigger pipeline.');
    }
  };

  const handleSelectBuild = (buildId: string) => {
    setSelectedBuildId(buildId);
    setRoute('builds');
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const oauthModal = oauthSetupModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            GitHub OAuth Setup Required
          </h3>
          <button
            type="button"
            onClick={() => setOauthSetupModal(null)}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close setup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {oauthSetupModal.message}
        </p>
        <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
          <p className="font-medium">1. Register this Authorization callback URL in GitHub Developer Settings:</p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
            <code className="font-mono truncate flex-1">{oauthSetupModal.callbackUrl}</code>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(oauthSetupModal.callbackUrl);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 1500);
              }}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Copy callback URL"
            >
              {copiedUrl ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <p className="font-medium pt-2">2. Add <code className="font-mono">GITHUB_CLIENT_ID</code> and <code className="font-mono">GITHUB_CLIENT_SECRET</code> in server Secrets.</p>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              setOauthSetupModal(null);
              handleEnterDemo();
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Explore Demo Workspace
          </button>
          <button
            type="button"
            onClick={() => setOauthSetupModal(null)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b1120] text-sm text-slate-500">
        Loading DeployFlow...
      </div>
    );
  }

  // Public routes (protected routes redirect to login if signed out)
  if (!user) {
    if (route === 'login' || route === 'register') {
      return (
        <>
          <AuthPage
            mode={route}
            onNavigate={setRoute}
            onAuthenticated={handleAuthenticated}
            onEnterDemo={handleEnterDemo}
            onGitHubAuthSuccess={handleGitHubAuthSuccess}
            onOAuthSetupNotice={(callbackUrl, message) => setOauthSetupModal({ callbackUrl, message })}
          />
          {oauthModal}
        </>
      );
    }
    return (
      <>
        <LandingPage
          onNavigate={setRoute}
          onEnterDemo={handleEnterDemo}
          onGitHubAuthSuccess={handleGitHubAuthSuccess}
          onOAuthSetupNotice={(callbackUrl, message) => setOauthSetupModal({ callbackUrl, message })}
        />
        {oauthModal}
      </>
    );
  }

  const effectiveRoute: PageRoute =
    route === 'landing' || route === 'login' || route === 'register' ? 'dashboard' : route;

  return (
    <>
      <AppShell
        activeRoute={effectiveRoute}
        onNavigate={setRoute}
        user={user}
        unreadNotifications={unreadCount}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        onLogout={handleLogout}
        wsConnected={wsConnected}
      >
        {effectiveRoute === 'dashboard' && (
          <DashboardPage
            analytics={analytics}
            projects={projects}
            pipelines={pipelines}
            builds={builds}
            deployments={deployments}
            darkMode={darkMode}
            onNavigate={setRoute}
            onSelectBuild={handleSelectBuild}
            onTriggerPipeline={handleTriggerPipeline}
          />
        )}
        {effectiveRoute === 'github' && (
          <GitHubPage
            user={user}
            integrationStatus={integrationStatus}
            webhookEvents={webhookEvents}
            onRefreshAll={refreshWorkspace}
            onOAuthSetupNotice={(callbackUrl, message) => setOauthSetupModal({ callbackUrl, message })}
          />
        )}
        {effectiveRoute === 'projects' && (
          <ProjectsPage projects={projects} onRefresh={refreshWorkspace} />
        )}
        {effectiveRoute === 'pipelines' && (
          <PipelinesPage
            pipelines={pipelines}
            projects={projects}
            builds={builds}
            onRefresh={refreshWorkspace}
            onTriggerPipeline={handleTriggerPipeline}
            onSelectBuild={handleSelectBuild}
          />
        )}
        {effectiveRoute === 'builds' && (
          <BuildsPage
            builds={builds}
            initialSelectedBuildId={selectedBuildId}
            liveLogs={liveLogs}
            onClearSelectedBuild={() => setSelectedBuildId(null)}
          />
        )}
        {effectiveRoute === 'deployments' && (
          <DeploymentsPage
            projects={projects}
            builds={builds}
            deployments={deployments}
            integrationStatus={integrationStatus}
            onRefresh={refreshWorkspace}
          />
        )}
        {effectiveRoute === 'history' && (
          <HistoryPage deployments={deployments} projects={projects} onRefresh={refreshWorkspace} />
        )}
        {effectiveRoute === 'docker' && <DockerPage />}
        {effectiveRoute === 'analytics' && (
          <AnalyticsPage analytics={analytics} darkMode={darkMode} />
        )}
        {effectiveRoute === 'notifications' && (
          <NotificationsPage
            notifications={notifications}
            onRefresh={refreshWorkspace}
            onSelectBuild={handleSelectBuild}
          />
        )}
        {effectiveRoute === 'settings' && (
          <SettingsPage
            user={user}
            projects={projects}
            integrationStatus={integrationStatus}
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((prev) => !prev)}
            onRefreshUser={refreshWorkspace}
          />
        )}
      </AppShell>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-slate-700 bg-[#0f172a] px-4 py-3 text-xs text-slate-100 shadow-lg"
        >
          {toast}
        </div>
      )}
      {oauthModal}
    </>
  );
}
