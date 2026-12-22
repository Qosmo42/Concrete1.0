import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { ProtectedRoute } from '@/layouts/ProtectedRoute';
import { Skeleton } from '@/components/ui/Primitives';

// 路由级代码分割（React.lazy + Suspense），减小首屏 JS 体积
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'));
const BudgetsPage = lazy(() => import('@/pages/BudgetsPage'));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

const fallbackNode = (
  <div className="space-y-4">
    <Skeleton className="h-32 rounded-card" />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Skeleton className="h-64 rounded-card" />
      <Skeleton className="h-64 rounded-card" />
    </div>
  </div>
);

const load = (node: ReactNode) => <Suspense fallback={fallbackNode}>{node}</Suspense>;

export const router = createBrowserRouter(
  [
    { path: '/login', element: load(<AuthPage mode="login" />) },
    { path: '/register', element: load(<AuthPage mode="register" />) },
    {
      element: <ProtectedRoute />,
      children: [
        {
          element: <AppLayout />,
          children: [
            { index: true, element: <Navigate to="/dashboard" replace /> },
            { path: '/dashboard', element: load(<DashboardPage />) },
            { path: '/transactions', element: load(<TransactionsPage />) },
            { path: '/budgets', element: load(<BudgetsPage />) },
            { path: '/analytics', element: load(<AnalyticsPage />) },
            { path: '/settings', element: load(<SettingsPage />) },
          ],
        },
      ],
    },
    { path: '*', element: <Navigate to="/dashboard" replace /> },
  ],
  { basename: import.meta.env.BASE_URL },
);
