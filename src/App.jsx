import { lazy, Suspense } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import Layout from './components/Layout';
import OnboardingWizard from './components/OnboardingWizard';
import AuthModal from './components/AuthModal';
import Dashboard from './views/Dashboard';

const AIStudyRoom = lazy(() => import('./views/AIStudyRoom'));
const GroupStudy = lazy(() => import('./views/GroupStudy'));
const CGPARoadmap = lazy(() => import('./views/CGPARoadmap'));
const DailyTracker = lazy(() => import('./views/DailyTracker'));
const PYQBank = lazy(() => import('./views/PYQBank'));
const SourcesVault = lazy(() => import('./views/SourcesVault'));
const Settings = lazy(() => import('./views/Settings'));

function ViewFallback() {
  return (
    <div
      className="flex min-h-[320px] items-center justify-center bg-[var(--bg-app)] text-[13px] text-[var(--text-muted)]"
      role="status"
      aria-live="polite"
    >
      Loading view...
    </div>
  );
}

function AppShell() {
  const { profile, activeView } = useApp();

  if (!profile.onboardingComplete) {
    return (
      <>
        <OnboardingWizard />
        <AuthModal />
      </>
    );
  }

  let viewContent;
  switch (activeView) {
    case 'study-room':
      viewContent = <AIStudyRoom />;
      break;
    case 'group-study':
      viewContent = <GroupStudy />;
      break;
    case 'cgpa-roadmap':
      viewContent = <CGPARoadmap />;
      break;
    case 'daily-tracker':
      viewContent = <DailyTracker />;
      break;
    case 'pyq-bank':
      viewContent = <PYQBank />;
      break;
    case 'sources':
      viewContent = <SourcesVault />;
      break;
    case 'settings':
      viewContent = <Settings />;
      break;
    case 'dashboard':
    default:
      viewContent = <Dashboard />;
      break;
  }

  return (
    <>
      <Layout>
        <Suspense fallback={<ViewFallback />}>{viewContent}</Suspense>
      </Layout>
      <AuthModal />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
