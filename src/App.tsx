import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  Download,
  LayoutDashboard,
  Mail,
  Map as MapIcon,
  Plus,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  api,
  getServerUrl,
  isNativeApp,
  resolveAssetUrl,
  setServerUrl,
} from './api';
import {
  type AppSettings,
  type DashboardStats,
  type EmployeeProfile,
  type Lead,
  type LeadStatus,
} from './types';
import { DashboardView } from './components/DashboardView';
import { LeadsView } from './components/LeadsView';
import { LeadMap } from './components/LeadMap';
import { LeadFormModal } from './components/LeadFormModal';
import { LeadDetailDrawer } from './components/LeadDetailDrawer';
import { SettingsView } from './components/SettingsView';
import { AttendanceView } from './components/AttendanceView';
import { CoursesView } from './components/CoursesView';
import { AdminPanelView } from './components/AdminPanelView';
import { EarningsView } from './components/EarningsView';
import { GmailLoginModal } from './components/GmailLoginModal';

type Tab =
  | 'dashboard'
  | 'leads'
  | 'map'
  | 'attendance'
  | 'earnings'
  | 'courses'
  | 'admin'
  | 'settings';

const INITIAL_SETTINGS: AppSettings = {
  agencyName: 'Big Boss Digital Marketing',
  logoUrl: '/logo.jpg',
  googleMapsApiKey: '',
  whatsappTemplate:
    'Hi {{name}}, this is Big Boss Digital Marketing following up regarding {{service}} for {{company}}. When is a good time for a quick call?',
  defaultCountryCode: '91',
  googleSheetId: '1Ni_6ru30heP9I5z5J738dzxGu0APxCqkuxg5yM3-c2o',
  googleSheetAutoSync: 'true',
  lastSheetSyncAt: '',
};

export function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [visitShopId, setVisitShopId] = useState<string>('');
  const [gmailModalOpen, setGmailModalOpen] = useState(false);
  const [currentEmployee, setCurrentEmployee] =
    useState<EmployeeProfile | null>(() => {
      try {
        const raw = localStorage.getItem('bb_employee');
        return raw ? (JSON.parse(raw) as EmployeeProfile) : null;
      } catch {
        return null;
      }
    });
  const [toast, setToast] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [serverUrlDraft, setServerUrlDraft] = useState<string>(() =>
    getServerUrl()
  );
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    return () =>
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  }, []);

  const handleInstallWebApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      setInstallPrompt(null);
      showToast('Big Boss Web App installed!');
    }
  };

  const handleEmployeeChange = (emp: EmployeeProfile | null) => {
    setCurrentEmployee(emp);
    if (emp) {
      localStorage.setItem('bb_employee', JSON.stringify(emp));
      localStorage.setItem('bb_staff_name', emp.name);
      if (emp.role === 'admin') {
        sessionStorage.setItem('bb_admin_unlocked', '1');
        setTab('admin');
      } else {
        sessionStorage.removeItem('bb_admin_unlocked');
        if (tab === 'admin' || tab === 'settings' || tab === 'dashboard') {
          setTab('earnings');
        }
      }
    } else {
      localStorage.removeItem('bb_employee');
      sessionStorage.removeItem('bb_admin_unlocked');
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  };

  const refreshData = useCallback(async () => {
    try {
      const [leadsRes, statsRes, settingsRes] = await Promise.all([
        api.getLeads({
          q: searchQuery,
          status: statusFilter,
          priority: priorityFilter,
        }),
        api.getStats(),
        api.getSettings(),
      ]);
      setLeads(leadsRes.leads);
      setStats(statsRes);
      setSettings(settingsRes.settings);

      if (selectedLead) {
        const updated = leadsRes.leads.find((l) => l.id === selectedLead.id);
        if (updated) setSelectedLead(updated);
      }
      setConnectionError(null);
    } catch (err: any) {
      console.error('Failed to load CRM data:', err);
      const target = getServerUrl() || window.location.origin;
      setConnectionError(
        `Cannot reach server at ${target}. Make sure the server is running and reachable on Wi-Fi.`
      );
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, priorityFilter, selectedLead?.id]);

  useEffect(() => {
    refreshData();
    const timer = window.setInterval(() => {
      refreshData();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [refreshData]);

  // Auto-prompt Google One-Tap when googleClientId is set & user is not signed in
  useEffect(() => {
    const clientId = settings.googleClientId?.trim();
    if (!clientId || currentEmployee) return;

    const triggerOneTap = () => {
      const gAccounts = (window as any).google?.accounts?.id;
      if (!gAccounts) return;
      gAccounts.initialize({
        client_id: clientId,
        auto_select: true,
        callback: async (resp: { credential?: string }) => {
          if (!resp.credential) return;
          const res = await api.googleJoinEmployee({
            credential: resp.credential,
          });
          handleEmployeeChange(res.employee);
          showToast(`Signed in automatically as ${res.employee.email}`);
        },
      });
      gAccounts.prompt();
    };

    if (document.getElementById('google-gsi-sdk')) {
      triggerOneTap();
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-sdk';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = triggerOneTap;
    document.head.appendChild(script);
  }, [settings.googleClientId, currentEmployee]);

  const handleSaveLead = async (payload: Partial<Lead>, leadId?: string) => {
    if (leadId) {
      const res = await api.updateLead(leadId, payload);
      setSelectedLead(res.lead);
      showToast(`Updated lead: ${res.lead.name}`);
    } else {
      const res = await api.createLead(payload);
      showToast(`Added new lead: ${res.lead.name}`);
    }
    await refreshData();
  };

  const handleDeleteLead = async (lead: Lead) => {
    await api.deleteLead(lead.id);
    setSelectedLead(null);
    showToast(`Deleted lead: ${lead.name}`);
    await refreshData();
  };

  const handleStatusChange = async (lead: Lead, status: LeadStatus) => {
    const res = await api.updateLead(lead.id, { status });
    setSelectedLead(res.lead);
    showToast(`${lead.name} moved to ${status}`);
    await refreshData();
  };

  const handleCallLead = async (lead: Lead) => {
    try {
      await api.logActivity(lead.id, {
        type: 'call',
        summary: `Called ${lead.phone}`,
      });
      await refreshData();
    } catch {
      // non-blocking
    }
  };

  const handleWhatsAppLead = async (lead: Lead) => {
    try {
      await api.logActivity(lead.id, {
        type: 'whatsapp',
        summary: `WhatsApp message to ${lead.whatsapp || lead.phone}`,
      });
      await refreshData();
    } catch {
      // non-blocking
    }
  };

  const handleTabChange = (nextTab: Tab) => {
    setTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isEmployeeOnly = currentEmployee?.role === 'employee';

  const allNavItems: { id: Tab; label: string; icon: typeof LayoutDashboard }[] =
    [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'leads', label: 'Leads', icon: Users },
      { id: 'map', label: 'Google Map', icon: MapIcon },
      { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
      { id: 'earnings', label: 'Earnings', icon: Wallet },
      { id: 'courses', label: 'Courses', icon: BookOpen },
      { id: 'admin', label: 'Admin Panel', icon: ShieldCheck },
    ];

  const navItems = isEmployeeOnly
    ? allNavItems.filter(
        (i) => i.id !== 'dashboard' && i.id !== 'admin'
      )
    : allNavItems;

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0B2545] text-white shadow-xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white p-1">
            <img
              src={resolveAssetUrl(settings.logoUrl || '/logo.jpg')}
              alt={settings.agencyName}
              onError={(e) => {
                e.currentTarget.src = '/logo.jpg';
              }}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight">
              BIG BOSS
            </p>
            <p className="truncate text-[10px] font-medium uppercase tracking-wider text-sky-300">
              {isEmployeeOnly ? 'Employee Panel' : 'Admin & CRM Panel'}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#1E88E5] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          {currentEmployee ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleTabChange('earnings')}
                className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/20"
              >
                <span className="truncate font-semibold">
                  {currentEmployee.name}
                </span>
                <span className="font-mono font-extrabold text-emerald-300">
                  ₹{currentEmployee.balanceDue.toLocaleString('en-IN')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setGmailModalOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-white/10"
              >
                <Mail className="h-3 w-3" />
                Switch Google Account
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setGmailModalOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-white/20"
            >
              <Mail className="h-3.5 w-3.5" />
              Google Login / Sign Up
            </button>
          )}
          {installPrompt && !isNativeApp() && (
            <button
              type="button"
              onClick={handleInstallWebApp}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-100 hover:bg-sky-500/30"
            >
              <Download className="h-3.5 w-3.5" />
              Install Web App
            </button>
          )}
          {!isEmployeeOnly && (
            <button
              type="button"
              onClick={() => {
                setEditingLead(null);
                setFormOpen(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0B2545] shadow-sm hover:bg-sky-50"
            >
              <Plus className="h-4 w-4" />
              Add New Lead
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs md:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src={resolveAssetUrl(settings.logoUrl || '/logo.jpg')}
              alt={settings.agencyName}
              onError={(e) => {
                e.currentTarget.src = '/logo.jpg';
              }}
              className="h-9 w-9 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
            />
            <div>
              <p className="text-xs font-extrabold text-[#0B2545]">
                {settings.agencyName}
              </p>
              <p className="text-[10px] text-slate-500">Lead Tracker</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {installPrompt && !isNativeApp() && (
              <button
                type="button"
                onClick={handleInstallWebApp}
                title="Install Web App"
                className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-[#0B2545]"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}
            {currentEmployee ? (
              <button
                type="button"
                onClick={() => handleTabChange('earnings')}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-extrabold text-emerald-700"
              >
                <Wallet className="h-3.5 w-3.5" />
                ₹{currentEmployee.balanceDue.toLocaleString('en-IN')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setGmailModalOpen(true)}
              title="Google Login / Switch Account"
              className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-blue-700"
            >
              <Mail className="h-3.5 w-3.5" />
              {currentEmployee ? 'Switch' : 'Google'}
            </button>
            {!isEmployeeOnly && (
              <>
                <button
                  type="button"
                  onClick={() => handleTabChange('admin')}
                  title="Admin Panel"
                  aria-label="Open Admin Panel"
                  className={`rounded-xl border p-2 ${
                    tab === 'admin'
                      ? 'border-[#1E88E5] bg-sky-50 text-[#1E88E5]'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingLead(null);
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#0B2545] px-3 py-2 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Lead
                </button>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-4 sm:p-6">
          {connectionError && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-xs">
              <p className="font-bold">Server Connection Issue</p>
              <p className="mt-0.5 text-amber-800">{connectionError}</p>
              {(isNativeApp() || getServerUrl()) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    value={serverUrlDraft}
                    onChange={(e) => setServerUrlDraft(e.target.value)}
                    placeholder="http://192.168.31.210:4000"
                    className="min-w-[210px] flex-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setServerUrl(serverUrlDraft);
                      refreshData();
                      showToast('Server URL updated, reconnecting...');
                    }}
                    className="rounded-xl bg-[#0B2545] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#133866]"
                  >
                    Save &amp; Retry
                  </button>
                </div>
              )}
            </div>
          )}
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm font-medium text-slate-500">
              Loading Big Boss Lead CRM...
            </div>
          ) : tab === 'dashboard' ? (
            <DashboardView
              stats={stats}
              settings={settings}
              onAddLead={() => {
                setEditingLead(null);
                setFormOpen(true);
              }}
              onOpenMap={() => setTab('map')}
              onOpenLeads={(st) => {
                if (st) setStatusFilter(st);
                setTab('leads');
              }}
            />
          ) : tab === 'leads' ? (
            <LeadsView
              leads={leads}
              settings={settings}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              priorityFilter={priorityFilter}
              onPriorityFilterChange={setPriorityFilter}
              onAddLead={() => {
                setEditingLead(null);
                setFormOpen(true);
              }}
              onEditLead={(lead) => {
                setEditingLead(lead);
                setFormOpen(true);
              }}
              onSelectLead={(lead) => setSelectedLead(lead)}
              onQuickStatusChange={handleStatusChange}
              onCallLead={handleCallLead}
              onWhatsAppLead={handleWhatsAppLead}
              onMarkShopVisit={(lead) => {
                setVisitShopId(lead.id);
                handleTabChange('attendance');
              }}
            />
          ) : tab === 'map' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-extrabold text-slate-900">
                    All Leads on Map
                  </h1>
                  <p className="text-xs text-slate-500">
                    Tap any pin to call, WhatsApp, get Google Maps directions, or modify the lead.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingLead(null);
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-4 py-2 text-xs font-bold text-white hover:bg-[#133866]"
                >
                  <Plus className="h-4 w-4" />
                  Add Lead with Pin
                </button>
              </div>
              <LeadMap
                leads={leads}
                settings={settings}
                onSelectLead={(lead) => setSelectedLead(lead)}
                onCallLead={handleCallLead}
                onWhatsAppLead={handleWhatsAppLead}
                onOpenSettings={() => setTab('settings')}
              />
            </div>
          ) : tab === 'attendance' ? (
            <AttendanceView
              leads={leads}
              preselectedShopId={visitShopId}
              currentEmployee={currentEmployee}
              onToast={showToast}
            />
          ) : tab === 'earnings' ? (
            <EarningsView
              leads={leads}
              settings={settings}
              currentEmployee={currentEmployee}
              onEmployeeChange={handleEmployeeChange}
              onDataRefresh={refreshData}
              onToast={showToast}
            />
          ) : tab === 'courses' ? (
            <CoursesView />
          ) : tab === 'admin' ? (
            <AdminPanelView
              settings={settings}
              stats={stats}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                showToast('Admin settings updated');
              }}
              onDataRefresh={refreshData}
              onAddLead={() => {
                setEditingLead(null);
                setFormOpen(true);
              }}
              onNavigateTab={(t) => handleTabChange(t)}
              onToast={showToast}
            />
          ) : (
            <SettingsView
              settings={settings}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                showToast('Brand & app settings updated');
              }}
              onSyncCompleted={refreshData}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className={`fixed bottom-0 inset-x-0 z-30 grid border-t border-slate-200 bg-white md:hidden ${
          isEmployeeOnly ? 'grid-cols-5' : 'grid-cols-6'
        }`}
      >
        {navItems
          .filter((item) => item.id !== 'admin' && item.id !== 'settings')
          .map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabChange(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold ${
                active ? 'text-[#1E88E5]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Add / Modify Lead Modal */}
      <LeadFormModal
        open={formOpen}
        editingLead={editingLead}
        settings={settings}
        onClose={() => {
          setFormOpen(false);
          setEditingLead(null);
        }}
        onSave={handleSaveLead}
      />

      {/* Lead Detail Drawer */}
      <LeadDetailDrawer
        lead={selectedLead}
        settings={settings}
        onClose={() => setSelectedLead(null)}
        onEdit={(lead) => {
          setEditingLead(lead);
          setFormOpen(true);
        }}
        onDelete={handleDeleteLead}
        onStatusChange={handleStatusChange}
        onActivityLogged={refreshData}
      />

      {/* Gmail Automatic Authentication Modal */}
      <GmailLoginModal
        open={gmailModalOpen}
        settings={settings}
        onClose={() => setGmailModalOpen(false)}
        onSuccess={handleEmployeeChange}
        onToast={showToast}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 right-4 z-50 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-semibold text-white shadow-lg md:bottom-6">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
