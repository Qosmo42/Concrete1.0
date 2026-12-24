import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { ToastProvider } from './components/ui';
import { Layout } from './components/layout/Layout';
import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { StudentsPage } from './pages/students/StudentsPage';
import { AttendancePage } from './pages/attendance/AttendancePage';
import { AcademicsPage, AssessmentsPage } from './pages/academics/AcademicsPage';
import { FinancePage } from './pages/finance/FinancePage';
import {
  ResultsPage, AnnouncementsPage, LibraryPage,
  ReportsPage, UsersPage, SettingsPage, AdmissionsPage
} from './pages/modules/ModulePages';
import { SetupWizard } from './pages/setup/SetupWizard';
import { LoadingState } from './components/ui';

// Protected Route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-surface-dark">
        <LoadingState message="Loading ALI School..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Layout>{children}</Layout>;
}

// Public route (redirect if already logged in)
function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-surface-dark">
        <LoadingState />
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

// 404 Page
function NotFoundPage() {
  return (
    <Layout>
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
          <span className="text-3xl font-bold text-gray-400">404</span>
        </div>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Page Not Found</h2>
        <p className="text-gray-500 dark:text-gray-400 text-center max-w-md">
          The page you're looking for doesn't exist or you don't have permission to access it.
        </p>
      </div>
    </Layout>
  );
}

// Unauthorized Page
function UnauthorizedPage() {
  return (
    <Layout>
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-20 h-20 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center mb-4">
          <span className="text-3xl">🔒</span>
        </div>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Access Denied</h2>
        <p className="text-gray-500 dark:text-gray-400 text-center max-w-md">
          You don't have permission to access this page. Please contact your administrator if you believe this is an error.
        </p>
      </div>
    </Layout>
  );
}

// App routes
function AppRoutes() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={
        <PublicRoute><LoginPage /></PublicRoute>
      } />

      {/* Protected routes */}
      <Route path="/" element={
        <ProtectedRoute><DashboardPage /></ProtectedRoute>
      } />
      <Route path="/students" element={
        <ProtectedRoute><StudentsPage /></ProtectedRoute>
      } />
      <Route path="/students/:id" element={
        <ProtectedRoute><StudentsPage /></ProtectedRoute>
      } />
      <Route path="/students/:id/edit" element={
        <ProtectedRoute><StudentsPage /></ProtectedRoute>
      } />
      <Route path="/admissions" element={
        <ProtectedRoute><AdmissionsPage /></ProtectedRoute>
      } />
      <Route path="/attendance" element={
        <ProtectedRoute><AttendancePage /></ProtectedRoute>
      } />
      <Route path="/academics" element={
        <ProtectedRoute><AcademicsPage /></ProtectedRoute>
      } />
      <Route path="/assessments" element={
        <ProtectedRoute><AssessmentsPage /></ProtectedRoute>
      } />
      <Route path="/results" element={
        <ProtectedRoute><ResultsPage /></ProtectedRoute>
      } />
      <Route path="/finance" element={
        <ProtectedRoute><FinancePage /></ProtectedRoute>
      } />
      <Route path="/library" element={
        <ProtectedRoute><LibraryPage /></ProtectedRoute>
      } />
      <Route path="/announcements" element={
        <ProtectedRoute><AnnouncementsPage /></ProtectedRoute>
      } />
      <Route path="/reports" element={
        <ProtectedRoute><ReportsPage /></ProtectedRoute>
      } />
      <Route path="/users" element={
        <ProtectedRoute><UsersPage /></ProtectedRoute>
      } />
      <Route path="/settings" element={
        <ProtectedRoute><SettingsPage /></ProtectedRoute>
      } />
      <Route path="/profile" element={
        <ProtectedRoute><SettingsPage /></ProtectedRoute>
      } />
      <Route path="/setup" element={
        <ProtectedRoute><SetupWizard onComplete={() => window.location.href = '/'} /></ProtectedRoute>
      } />
      <Route path="/unauthorized" element={
        <ProtectedRoute><UnauthorizedPage /></ProtectedRoute>
      } />

      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

// Main App
export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
