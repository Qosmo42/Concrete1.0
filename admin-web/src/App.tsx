import { lazy, Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { UserInfo, startBackendKeepAlive } from './lib/api';
import { ToastProvider } from './components/Toast';
import { SavingOverlay } from './components/SavingOverlay';
import { Layout, AdminNavKey } from './components/Layout';
import { LoginPage } from './pages/LoginPage';

// Lazy-load each module so the initial bundle stays small and switching
// sections only downloads the code it needs (Vite serves these from cache).
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CoursesPage = lazy(() => import('./pages/CoursesPage').then((m) => ({ default: m.CoursesPage })));
const QuestionBankPage = lazy(() => import('./pages/QuestionBankPage').then((m) => ({ default: m.QuestionBankPage })));
const AssessmentsPage = lazy(() => import('./pages/AssessmentsPage').then((m) => ({ default: m.AssessmentsPage })));
const EvaluationPage = lazy(() => import('./pages/EvaluationPage').then((m) => ({ default: m.EvaluationPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const MastersPage = lazy(() => import('./pages/MastersPage').then((m) => ({ default: m.MastersPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function PageLoader() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24">
      <Loader2 className="w-8 h-8 animate-spin text-[#0ea5e9]" />
      <div className="text-xs font-medium text-slate-400">Loading...</div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(() => {
    const raw = localStorage.getItem('lms_admin_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [activeNav, setActiveNav] = useState<AdminNavKey>('dashboard');

  // Keep the (free-plan) backend warm so clicks never hit a cold start.
  useEffect(() => startBackendKeepAlive(), []);

  function handleLogin(token: string, u: UserInfo) {
    localStorage.setItem('lms_admin_token', token);
    localStorage.setItem('lms_admin_user', JSON.stringify(u));
    setUser(u);
  }

  function handleLogout() {
    localStorage.removeItem('lms_admin_token');
    localStorage.removeItem('lms_admin_user');
    setUser(null);
  }

  return (
    <ToastProvider>
      <SavingOverlay />
      {!user ? (
        <LoginPage onLogin={handleLogin} />
      ) : (
        <Layout user={user} activeNav={activeNav} onNavigate={setActiveNav} onLogout={handleLogout}>
          <Suspense fallback={<PageLoader />}>
            {activeNav === 'dashboard' && <DashboardPage />}
            {activeNav === 'courses' && <CoursesPage />}
            {activeNav === 'questions' && <QuestionBankPage />}
            {activeNav === 'assessments' && <AssessmentsPage />}
            {activeNav === 'evaluation' && <EvaluationPage />}
            {activeNav === 'analytics' && <AnalyticsPage />}
            {activeNav === 'masters' && <MastersPage />}
            {activeNav === 'settings' && (
              <SettingsPage
                user={user}
                onUserUpdate={(u) => {
                  localStorage.setItem('lms_admin_user', JSON.stringify(u));
                  setUser(u);
                }}
              />
            )}
          </Suspense>
        </Layout>
      )}
    </ToastProvider>
  );
}