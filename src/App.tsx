/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ShellLayout } from './components/ShellLayout';
import { TapRippleLayer } from './components/TapRippleLayer';
import { WisteriaCanopyBg } from './components/WisteriaCanopyBg';
import { LifeOSProvider, useLifeOS } from './context/LifeOSContext';
import { AuthOnboardingScreen } from './screens/AuthOnboardingScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { HabitsGoalsScreen } from './screens/HabitsGoalsScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TasksScreen } from './screens/TasksScreen';
import { RouteId } from './types';

const VALID_ROUTES: Set<RouteId> = new Set([
  'overview',
  'calendar',
  'tasks',
  'projects',
  'finance',
  'insights',
  'habits-and-goals',
  'notifications',
  'settings',
]);

const PORTAL_DURATION_MS = 2650;

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { state, authChecking, passwordRecoveryMode } = useLifeOS();
  const showAuth = !state.isAuthenticated || passwordRecoveryMode;

  const [sceneReady, setSceneReady] = useState(false);
  const [ctaHover, setCtaHover] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [portalActive, setPortalActive] = useState(false);

  const wasOnAuthRef = useRef(false);
  const portalTimerRef = useRef<number | null>(null);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Safety reveal in case WebGL is slow on first frame
  useEffect(() => {
    if (!showAuth || sceneReady) return;
    const t = window.setTimeout(() => setSceneReady(true), 600);
    return () => window.clearTimeout(t);
  }, [showAuth, sceneReady]);

  // Trigger continuous canopy fly-through strictly when moving from Auth -> Workspace
  useEffect(() => {
    if (authChecking) return;

    if (showAuth) {
      wasOnAuthRef.current = true;
      setPortalActive(false);
      if (portalTimerRef.current) {
        window.clearTimeout(portalTimerRef.current);
        portalTimerRef.current = null;
      }
      return;
    }

    if (wasOnAuthRef.current) {
      wasOnAuthRef.current = false;
      setCtaHover(false);
      if (prefersReduced) return;

      setPortalActive(true);
      portalTimerRef.current = window.setTimeout(() => {
        setPortalActive(false);
        portalTimerRef.current = null;
      }, PORTAL_DURATION_MS);
    }
  }, [authChecking, showAuth, prefersReduced]);

  useEffect(() => {
    return () => {
      if (portalTimerRef.current) {
        window.clearTimeout(portalTimerRef.current);
      }
    };
  }, []);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
        <div className="fy-card px-8 py-7 flex flex-col items-center gap-3.5">
          <div className="w-8 h-8 rounded-full border-2 border-[var(--fy-100)] border-t-[var(--fy-700)] animate-spin" />
          <p className="text-sm font-medium text-muted-foreground">Loading your workspace…</p>
        </div>
      </div>
    );
  }

  // Keep canopy mounted seamlessly on the exact frame auth succeeds (zero flicker)
  const enteringThisFrame = !showAuth && wasOnAuthRef.current && !prefersReduced;
  const isEntering = portalActive || enteringThisFrame;
  const showCanopy = showAuth || isEntering;
  const firstName = state.profile.firstName?.trim();

  return (
    <>
      {/* 1. Workspace emerges smoothly beneath the parting canopy */}
      {!showAuth && (
        <>
          <TapRippleLayer variant="workspace" />
          <motion.div
            key="workspace-entry"
            initial={isEntering ? { opacity: 0, scale: 0.945 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              duration: isEntering ? 1.45 : 0.25,
              delay: isEntering ? 0.85 : 0,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="min-h-screen w-full origin-center"
          >
            {children}
          </motion.div>
        </>
      )}

      {/* 2. Continuous 3D Wisteria Canopy shared across Auth -> post-login fly-through */}
      {showCanopy && (
        <motion.div
          key="wisteria-canopy-host"
          aria-hidden="true"
          initial={false}
          animate={
            isEntering
              ? { opacity: [1, 1, 0], scale: [1, 1.03, 1.12] }
              : { opacity: 1, scale: 1 }
          }
          transition={
            isEntering
              ? { duration: 2.6, times: [0, 0.48, 1], ease: [0.22, 1, 0.36, 1] }
              : { duration: 0.3 }
          }
          className={`fixed inset-0 pointer-events-none ${isEntering ? 'z-[60]' : 'z-0'}`}
        >
          <WisteriaCanopyBg
            dispersing={showAuth && ctaHover}
            entering={isEntering}
            soundEnabled={soundEnabled}
            onReady={() => setSceneReady(true)}
          />
        </motion.div>
      )}

      {/* 3. Auth UI renders over the canopy when signed out */}
      {showAuth && (
        <>
          <TapRippleLayer variant="auth" />
          <AuthOnboardingScreen
            hideBackground
            externalSceneReady={sceneReady}
            onDispersingChange={setCtaHover}
            externalSoundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((s) => !s)}
          />
        </>
      )}

      {/* 4. Luminous radial bloom & arrival crest during post-login entry */}
      <AnimatePresence>
        {isEntering && (
          <motion.div
            key="portal-entry-overlay"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="fixed inset-0 z-[65] pointer-events-none flex items-center justify-center overflow-hidden"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.45 }}
              animate={{ opacity: [0, 0.62, 0.45, 0], scale: [0.45, 1.2, 2.35, 2.9] }}
              transition={{ duration: 2.5, times: [0, 0.38, 0.68, 1], ease: [0.22, 1, 0.36, 1] }}
              className="w-[62vmax] h-[62vmax] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,244,228,0.85) 0%, rgba(220,200,255,0.58) 28%, rgba(111,209,156,0.34) 56%, rgba(29,115,71,0) 78%)',
              }}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 12 }}
              animate={{
                opacity: [0, 1, 1, 0],
                scale: [0.88, 1, 1.04, 1.16],
                y: [12, 0, -2, -16],
              }}
              transition={{ duration: 2.0, times: [0, 0.22, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-[#f5efe2]"
            >
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-[#f5efe2]/45 bg-[rgba(9,7,13,0.45)] shadow-[0_0_40px_rgba(220,200,255,0.38)]">
                <svg
                  viewBox="0 0 32 32"
                  className="h-7 w-7 text-[#f5efe2]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3.5" y="3.5" width="25" height="25" rx="8.5" />
                  <path d="M16 23.5v-9" />
                  <path d="M16 16c0-4.2 2.9-6.9 7-6.9 0 4.2-2.9 6.9-7 6.9Z" />
                  <path d="M16 19c0-3.3-2.3-5.4-5.6-5.4 0 3.3 2.3 5.4 5.6 5.4Z" />
                </svg>
              </div>
              <p className="font-['Antonio',sans-serif] text-[clamp(38px,7vw,68px)] leading-[0.96] tracking-[-0.01em] drop-shadow-[0_4px_24px_rgba(9,7,13,0.8)]">
                {firstName ? `Welcome, ${firstName}` : 'Entering LifeOS'}
              </p>
              <p className="mt-3 font-['Manrope',sans-serif] text-[12px] font-medium uppercase tracking-[0.22em] text-[#f5efe2]/85 drop-shadow-[0_2px_12px_rgba(9,7,13,0.8)]">
                Opening your workspace
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function LifeOSRouter() {
  const { state, activeRoute, setActiveRoute } = useLifeOS();

  useEffect(() => {
    const pathRoute = window.location.pathname.replace(/^\//, '') as RouteId;
    if (state.isAuthenticated && VALID_ROUTES.has(pathRoute)) {
      setActiveRoute(pathRoute);
    }
  }, [state.isAuthenticated, setActiveRoute]);

  useEffect(() => {
    if (!state.isAuthenticated) {
      if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
        window.history.replaceState(null, '', '/login');
      }
      return;
    }
    const targetPath = `/${activeRoute}`;
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, [state.isAuthenticated, activeRoute]);

  const renderScreen = () => {
    switch (activeRoute) {
      case 'overview':
        return <DashboardScreen />;
      case 'calendar':
        return <CalendarScreen />;
      case 'tasks':
        return <TasksScreen />;
      case 'projects':
        return <ProjectsScreen />;
      case 'finance':
        return <FinanceScreen />;
      case 'insights':
        return <InsightsScreen />;
      case 'habits-and-goals':
        return <HabitsGoalsScreen />;
      case 'notifications':
        return <NotificationsScreen />;
      case 'settings':
        return <SettingsScreen />;
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <ProtectedRoute>
      <ShellLayout>{renderScreen()}</ShellLayout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LifeOSProvider>
        <LifeOSRouter />
      </LifeOSProvider>
    </MotionConfig>
  );
}
