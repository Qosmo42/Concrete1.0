import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { getRoleDashboardPath } from './types';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import {
  AdminDashboard,
  OfficerDashboard,
  ReviewerDashboard,
  StudentDashboard,
  FinancialAidDashboard,
} from './pages/RoleDashboards';
import { ProgramsPage } from './pages/ProgramsPage';
import { ApplicantProfilePage } from './pages/ApplicantProfilePage';
import { ApplicationFormPage } from './pages/ApplicationFormPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ReviewerPage } from './pages/ReviewerPage';
import { DecisionsPage } from './pages/DecisionsPage';
import { EnrollmentsPage } from './pages/EnrollmentsPage';
import { ScholarshipsPage } from './pages/ScholarshipsPage';
import { EventsPage } from './pages/EventsPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { CommunicationsPage } from './pages/CommunicationsPage';
import { ChatbotPage } from './pages/ChatbotPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children, roles }: { children: React.ReactNode; roles?: string[] }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-600 dark:text-slate-300">
        Restoring portal session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={getRoleDashboardPath(user.role)} replace />;
  }
  return <>{children}</>;
}

function DashboardRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getRoleDashboardPath(user.role)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/dashboard" element={<DashboardRedirect />} />

          <Route path="/dashboard/admin" element={<ProtectedRoute roles={['Admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/officer" element={<ProtectedRoute roles={['Admission Officer', 'Admin']}><OfficerDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/reviewer" element={<ProtectedRoute roles={['Reviewer / Faculty', 'Admin']}><ReviewerDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/student" element={<ProtectedRoute roles={['Student / Applicant', 'Admin']}><StudentDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/financial-aid" element={<ProtectedRoute roles={['Financial Aid Officer', 'Admin']}><FinancialAidDashboard /></ProtectedRoute>} />

          <Route path="/programs" element={<ProtectedRoute><ProgramsPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ApplicantProfilePage /></ProtectedRoute>} />
          <Route path="/apply" element={<ProtectedRoute><ApplicationFormPage /></ProtectedRoute>} />
          <Route path="/applications" element={<ProtectedRoute><ApplicationsPage /></ProtectedRoute>} />
          <Route path="/documents" element={<ProtectedRoute><DocumentsPage /></ProtectedRoute>} />
          <Route path="/reviewer" element={<ProtectedRoute roles={['Admin', 'Admission Officer', 'Reviewer / Faculty']}><ReviewerPage /></ProtectedRoute>} />
          <Route path="/decisions" element={<ProtectedRoute><DecisionsPage /></ProtectedRoute>} />
          <Route path="/enrollments" element={<ProtectedRoute><EnrollmentsPage /></ProtectedRoute>} />
          <Route path="/scholarships" element={<ProtectedRoute><ScholarshipsPage /></ProtectedRoute>} />
          <Route path="/events" element={<ProtectedRoute><EventsPage /></ProtectedRoute>} />
          <Route path="/campaigns" element={<ProtectedRoute roles={['Admin', 'Admission Officer']}><CampaignsPage /></ProtectedRoute>} />
          <Route path="/communications" element={<ProtectedRoute><CommunicationsPage /></ProtectedRoute>} />
          <Route path="/chatbot" element={<ProtectedRoute><ChatbotPage /></ProtectedRoute>} />
          <Route path="/analytics" element={<ProtectedRoute roles={['Admin', 'Admission Officer', 'Financial Aid Officer', 'Reviewer / Faculty']}><AnalyticsPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
