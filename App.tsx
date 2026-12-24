import React, { useState, useEffect, Suspense, lazy } from 'react';
import Sidebar from './components/Sidebar.tsx';
import Dashboard from './components/Dashboard.tsx';
import Leads from './components/Leads.tsx';
import Pipeline from './components/Pipeline.tsx';
import PatientPipeline from './components/PatientPipeline.tsx';
import AIInsights from './components/AIInsights.tsx';
import Tasks from './components/Tasks.tsx';
import Reports from './components/Reports.tsx';
import Settings from './components/Settings.tsx';
import FieldRoutes from './components/FieldRoutes.tsx';
import Inventory from './components/Inventory.tsx';
import Expenses from './components/Expenses.tsx';
import LeadAutomation from './components/LeadAutomation.tsx';
import ClinicalBridge from './components/ClinicalBridge.tsx';
import InternationalTravel from './components/InternationalTravel.tsx';
import CommunicationHub from './components/CommunicationHub.tsx';
import LogisticsHub from './components/LogisticsHub.tsx';
import DigitalVault from './components/DigitalVault.tsx';
import TravelManagement from './components/TravelManagement.tsx';
import ConsentManagement from './components/ConsentManagement.tsx';
import DisputeManagement from './components/DisputeManagement.tsx';
import FinanceModule from './components/FinanceModule.tsx';
import AgreementModule from './components/AgreementModule.tsx';
import PatientLeads from './components/PatientLeads.tsx';
import PatientDocumentUpload from './components/PatientDocumentUpload.tsx';
import VilPublicForm from './components/VilPublicForm.tsx';
import QuotationChoicePage from './components/QuotationChoicePage';
import ForgotPasswordPage from './components/login/ForgotPasswordPage';
import ResetPasswordPage from './components/login/ResetPasswordPage';
import { RECOVERY_LINK } from './lib/recoveryLink';
// SignuDoc is code-split so the PDF tooling only loads when the module or a signing link is opened.
const SignuDocModule = lazy(() => import('./components/signudoc/SignuDocModule'));
const SignuDocSignPage = lazy(() => import('./components/signudoc/SignuDocSignPage'));
const SignuDocVerifyPage = lazy(() => import('./components/signudoc/SignuDocVerifyPage'));
const SignuDocFallback = (
  <div className="min-h-[40vh] flex items-center justify-center text-slate-500 font-bold">Loading…</div>
);
import Hospitals from './components/Hospitals.tsx';
import Doctors from './components/Doctors.tsx';
import AdminLogin from './components/AdminLogin.tsx';
import Quotations from './components/quotations/Quotations.tsx';
import WhatsAppIntegration from './components/WhatsAppIntegration.tsx';
import CrmUserManagement from './components/admin/CrmUserManagement.tsx';
import { canAccessRoute, CrmRole, getMyCrmAccess } from './services/roles';
import { NAVIGATION } from './constants.tsx';
import { ShieldCheck } from 'lucide-react';
import Topbar from './components/shell/Topbar';
import { supabase } from './integrations/supabase/client';


const AccessDenied: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
    <div className="p-5 bg-red-50 text-red-600 rounded-2xl mb-4">
      <ShieldCheck size={48} />
    </div>
    <h2 className="text-2xl font-black text-slate-800">Access Restricted</h2>
    <p className="text-slate-500 mt-2 max-w-md">Your CRM role does not have permission to access this module.</p>
    <a href="#/" className="mt-8 px-6 py-3 bg-teal-600 text-white rounded-xl hover:bg-teal-700 font-bold">Back to Dashboard</a>
  </div>
);

// Patient email links look like  https://<site>/?go=/patient-documents/<leadId>
// The route lives in the query string (not only in the #hash) because some mail clients and
// link trackers drop the #fragment, which sent patients to the CRM login instead of the upload box.
// Old-style  /#/patient-documents/<leadId>  links still work.
const PUBLIC_PATIENT_ROUTE = /^\/(patient-documents|vil-form|quotation-choice|signudoc-sign|signudoc-verify)\/[^\s]+$/;
const resolveInitialHash = (): string => {
  try {
    const params = new URLSearchParams(window.location.search);
    const go = params.get('go');
    if (go && PUBLIC_PATIENT_ROUTE.test(go)) {
      params.delete('go');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}#${go}`);
      return `#${go}`;
    }
  } catch { /* fall through to the normal hash */ }
  const hash = window.location.hash;
  return (hash === '' || hash === '#') ? '#/' : hash;
};

const App: React.FC = () => {
  const [currentHash, setCurrentHash] = useState(resolveInitialHash);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // Password-recovery link opened: show the reset page instead of treating the recovery session as a normal login.
  const [recoveryActive, setRecoveryActive] = useState(RECOVERY_LINK.isRecovery);
  const [recoveryError, setRecoveryError] = useState<string | null>(RECOVERY_LINK.error);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [currentRole, setCurrentRole] = useState<CrmRole | null>(null);
  const [currentRoles, setCurrentRoles] = useState<CrmRole[]>([]);
  const [currentPermissions, setCurrentPermissions] = useState<Record<string, boolean>>({});

  // Check authentication on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        // During a password-recovery link the session only exists to set a new password; the role gate and
        // auto sign-out must not run, or the recovery session would be destroyed before it can be used.
        if (session && !RECOVERY_LINK.isRecovery) {
          const access = await getMyCrmAccess(session.user.id);
          if (access.primaryRole) {
            setIsAuthenticated(true);
            setAdminUser(session.user);
            setCurrentRoles(access.roles);
            setCurrentRole(access.primaryRole);
            setCurrentPermissions(access.permissions);
          } else {
            await supabase.auth.signOut();
          }
        }
      } catch (error) {
        console.error('Auth check error:', error);
      } finally {
        setIsCheckingAuth(false);
      }
    };

    checkAuth();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'TOKEN_REFRESHED') {
        console.log('Supabase token refreshed');
      }
      if (event === 'SIGNED_OUT') {
        setIsAuthenticated(false);
        setAdminUser(null);
        setCurrentRole(null);
        setCurrentRoles([]);
        setCurrentPermissions({});
        // Redirect to login on signout
        if (window.location.hash !== '#/login') {
          window.location.hash = '#/login';
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryActive(true);
        window.location.hash = '#/reset-password';
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const finishRecovery = () => {
    setRecoveryActive(false);
    setRecoveryError(null);
    window.location.hash = '#/login';
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      const normalized = (hash === '' || hash === '#') ? '#/' : hash;
      setCurrentHash(normalized);
    };

    window.addEventListener('hashchange', handleHashChange);
    if (!window.location.hash) {
      window.location.hash = '#/';
    }
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // When the tab comes back to the foreground, make sure the token is fresh.
  // Browsers throttle timers in background tabs, so the auto-refresh can be missed.
  useEffect(() => {
    if (!isAuthenticated) return;
    const onVisible = async () => {
      if (document.visibilityState !== 'visible') return;
      const { data: { session } } = await supabase.auth.getSession();
      const expiresAtMs = (session?.expires_at ?? 0) * 1000;
      if (session && expiresAtMs - Date.now() < 5 * 60 * 1000) {
        await supabase.auth.refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isAuthenticated]);

  // Auto-logout after 10 minutes of inactivity
  useEffect(() => {
    if (!isAuthenticated) return;

    let timeoutId: NodeJS.Timeout;

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        console.log('Session expired due to inactivity');
        handleLogout();
      }, 10 * 60 * 1000); // 10 minutes
    };

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    events.forEach(event => document.addEventListener(event, resetTimer));

    resetTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach(event => document.removeEventListener(event, resetTimer));
    };
  }, [isAuthenticated]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsAuthenticated(false);
    setAdminUser(null);
    setCurrentRole(null);
        setCurrentRoles([]);
        setCurrentPermissions({});
    window.location.hash = '#/login';
  };

  const handleLoginSuccess = () => {
    setIsAuthenticated(true);
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const access = await getMyCrmAccess(user.id);
      if (!access.primaryRole) {
        await supabase.auth.signOut();
        setIsAuthenticated(false);
        setAdminUser(null);
        setCurrentRoles([]);
        setCurrentRole(null);
        setCurrentPermissions({});
        window.location.hash = '#/login';
        return;
      }
      setAdminUser(user);
      setCurrentRoles(access.roles);
      setCurrentRole(access.primaryRole);
      setCurrentPermissions(access.permissions);
      window.location.hash = '#/';
    })();
  };

  const handleBackToLogin = () => {
    window.location.hash = '#/';
  };

  // Password recovery / reset (public). Checked before the auth gate: a recovery link creates a
  // session, and without this the app would open the dashboard instead of asking for a new password.
  if (recoveryActive || currentHash === '#/reset-password') {
    return <ResetPasswordPage linkError={recoveryError} onFinished={finishRecovery} />;
  }
  if (currentHash === '#/forgot-password') {
    return <ForgotPasswordPage />;
  }

  // SignuDoc public pages (signing link + document verification). No CRM login; checked before the auth gate.
  const signudocSignMatch = currentHash.match(/^#\/signudoc-sign\/([A-Za-z0-9_-]{20,100})$/);
  if (signudocSignMatch) {
    return <Suspense fallback={SignuDocFallback}><SignuDocSignPage token={signudocSignMatch[1]} /></Suspense>;
  }
  const signudocVerifyMatch = currentHash.match(/^#\/signudoc-verify(?:\/([A-Fa-f0-9]{12}))?$/);
  if (signudocVerifyMatch) {
    return <Suspense fallback={SignuDocFallback}><SignuDocVerifyPage initialCode={signudocVerifyMatch[1] ?? ''} /></Suspense>;
  }

  // Public quotation choice page: opened from the options email, no login.
  // Checked BEFORE the auth gate so patients never see the CRM loading screen.
  const quotationChoiceMatch = currentHash.match(/^#\/quotation-choice\/([^/?]+)/);
  if (quotationChoiceMatch) {
    const chooseId = new URLSearchParams(currentHash.split('?')[1] || '').get('choose');
    return <QuotationChoicePage token={decodeURIComponent(quotationChoiceMatch[1])} initialChoice={chooseId} />;
  }

  // Public patient pages: opened from emails, no login. Checked BEFORE the auth gate
  // so patients never see the CRM loading screen or login page.
  const patientDocumentMatch = currentHash.match(/^#\/patient-documents\/([^/?]+)/);
  if (patientDocumentMatch) {
    return <PatientDocumentUpload leadId={decodeURIComponent(patientDocumentMatch[1])} />;
  }

  const vilFormMatch = currentHash.match(/^#\/vil-form\/([^/?]+)/);
  if (vilFormMatch) {
    return <VilPublicForm leadId={decodeURIComponent(vilFormMatch[1])} />;
  }

  // Show loading while checking auth
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-teal-900 to-slate-900">
        <div className="flex flex-col items-center gap-4">
          <div className="w-24 h-24 mb-4 flex items-center justify-center animate-pulse">
            <img src="/logo.png" alt="Loading..." className="w-full h-full object-contain" />
          </div>
          <p className="text-white/80 font-medium">Loading WaruWenJo Admin...</p>
        </div>
      </div>
    );
  }

  // Show login page if not authenticated or on login route
  if (currentHash === '#/login' || !isAuthenticated) {
    return (
      <AdminLogin
        onLoginSuccess={handleLoginSuccess}
        onBack={handleBackToLogin}
      />
    );
  }

  const renderView = () => {
    if (currentHash === '#/crm-users') {
      if (!currentRoles.some(role => role.key === 'super_admin')) {
        return <AccessDenied />;
      }
      return <CrmUserManagement />;
    }

    if (!canAccessRoute(currentRoles, currentPermissions, currentHash)) {
      return <AccessDenied />;
    }

    switch (currentHash) {
      case '#/':
        return <Dashboard />;
      case '#/hospitals':
        return <Hospitals />;
      case '#/doctors':
        return <Doctors />;
      case '#/patient-leads':
        return <PatientLeads roles={currentRoles} />;
      case '#/automation':
        return <LeadAutomation />;
      case '#/bridge':
        return <ClinicalBridge />;
      case '#/communications':
        return <CommunicationHub />;
      case '#/whatsapp':
        return <WhatsAppIntegration />;
      case '#/vault':
        return <DigitalVault />;
      case '#/travel-mgmt':
        return <TravelManagement />;
      case '#/consent':
        return <ConsentManagement />;
      case '#/disputes':
        return <DisputeManagement />;
      case '#/finance':
        return <FinanceModule />;
      case '#/agreements':
        return <AgreementModule />;
      case '#/signudoc':
        return <Suspense fallback={SignuDocFallback}><SignuDocModule /></Suspense>;
      case '#/quotations':
        return <Quotations />;
      case '#/travel':
        return <InternationalTravel />;
      case '#/logistics':
        return <LogisticsHub />;
      case '#/routes':
        return <FieldRoutes />;
      case '#/leads':
        return <Leads roles={currentRoles} />;
      case '#/pipeline':
        return <Pipeline />;
      case '#/patients':
        return <PatientPipeline />;
      case '#/inventory':
        return <Inventory />;
      case '#/expenses':
        return <Expenses />;
      case '#/insights':
        return <AIInsights />;
      case '#/tasks':
        return <Tasks />;
      case '#/reports':
        return <Reports />;
      case '#/settings':
        return <Settings />;
      default:
        return (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center animate-in fade-in duration-500">
            <div className="p-5 bg-teal-50 text-teal-700 rounded-2xl mb-4 shadow-sm">
              <ShieldCheck size={48} className="animate-pulse" />
            </div>
            <h2 className="text-2xl font-black text-slate-800 tracking-tight">Access Restricted</h2>
            <p className="text-slate-500 mt-2 max-w-sm">The module you're trying to reach is either restricted for your role or under system synchronization.</p>
            <a href="#/" className="mt-8 px-8 py-3 bg-teal-600 text-white rounded-xl hover:bg-teal-700 font-black shadow-xl shadow-teal-500/20 transition-all hover:-translate-y-1">
              Back to Operations
            </a>
          </div>
        );
    }
  };

  const userDisplayName: string = adminUser?.user_metadata?.full_name || adminUser?.email?.split('@')[0] || 'CRM User';
  const pageTitle: string =
    currentHash === '#/crm-users'
      ? 'User & Role Management'
      : NAVIGATION.find((n) => n.path === currentHash.split('?')[0])?.name || 'WaruWenJo CRM';

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900 selection:bg-teal-100 selection:text-teal-900">
      <Sidebar
        currentPath={currentHash}
        roles={currentRoles}
        permissions={currentPermissions}
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        user={{ name: userDisplayName, email: adminUser?.email || '', roleName: currentRole?.name || 'CRM User' }}
        onLogout={handleLogout}
      />

      {/* Content column: header pinned, only the scroll area scrolls */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Topbar
          title={pageTitle}
          navOpen={mobileNavOpen}
          onOpenNav={() => setMobileNavOpen(true)}
          canSearch={canAccessRoute(currentRoles, currentPermissions, '#/patient-leads')}
          user={{ name: userDisplayName, roleName: currentRole?.name || 'CRM User', avatarUrl: adminUser?.user_metadata?.avatar_url }}
          onLogout={handleLogout}
        />

        {/* Scroll area — ONLY this region scrolls, no transform wrapper */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden scroll-smooth">
          <div className="p-8 max-w-[1600px] mx-auto">
            {renderView()}
          </div>
        </div>

      </div>
    </div>
  );
};

export default App;