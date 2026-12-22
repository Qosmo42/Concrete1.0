import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AvatarImg } from '../components/AvatarImg';
import { useLifeOS } from '../context/LifeOSContext';
import { deleteUserFile, isStorageFilePath, uploadUserFile } from '../lib/supabaseStorage';
import { AppSettings, CurrencyCode } from '../types';

type SettingsTab =
  | 'profile'
  | 'preferences'
  | 'notifications'
  | 'integrations'
  | 'privacy'
  | 'security';

const TABS: {
  id: SettingsTab;
  label: string;
  subtitle: string;
  icon: string;
  activeBg: string;
  iconBg: string;
  headerBg: string;
  topBar: string;
  accentText: string;
}[] = [
  {
    id: 'profile',
    label: 'Profile & Account',
    subtitle: 'Photo & personal info',
    icon: 'person',
    activeBg:
      'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100',
    iconBg: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300',
    headerBg: 'bg-emerald-600 text-white',
    topBar: 'from-emerald-400 to-emerald-600',
    accentText: 'text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'preferences',
    label: 'Preferences',
    subtitle: 'Region, currency & theme',
    icon: 'tune',
    activeBg:
      'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700 text-blue-900 dark:text-blue-100',
    iconBg: 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300',
    headerBg: 'bg-blue-600 text-white',
    topBar: 'from-blue-400 to-blue-600',
    accentText: 'text-blue-700 dark:text-blue-300',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    subtitle: 'Alerts & quiet hours',
    icon: 'notifications',
    activeBg:
      'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100',
    iconBg: 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300',
    headerBg: 'bg-amber-500 text-white',
    topBar: 'from-amber-400 to-orange-500',
    accentText: 'text-amber-700 dark:text-amber-300',
  },
  {
    id: 'integrations',
    label: 'Integrations',
    subtitle: 'Connected apps & sync',
    icon: 'hub',
    activeBg:
      'bg-violet-50 dark:bg-violet-950/50 border-violet-300 dark:border-violet-700 text-violet-900 dark:text-violet-100',
    iconBg: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300',
    headerBg: 'bg-violet-600 text-white',
    topBar: 'from-violet-400 to-purple-600',
    accentText: 'text-violet-700 dark:text-violet-300',
  },
  {
    id: 'privacy',
    label: 'Data & Privacy',
    subtitle: 'Exports & workspace data',
    icon: 'shield',
    activeBg:
      'bg-teal-50 dark:bg-teal-950/50 border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-100',
    iconBg: 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300',
    headerBg: 'bg-teal-600 text-white',
    topBar: 'from-teal-400 to-cyan-600',
    accentText: 'text-teal-700 dark:text-teal-300',
  },
  {
    id: 'security',
    label: 'Security',
    subtitle: 'Password, 2FA & session',
    icon: 'lock',
    activeBg:
      'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-100',
    iconBg: 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300',
    headerBg: 'bg-indigo-600 text-white',
    topBar: 'from-indigo-400 to-indigo-600',
    accentText: 'text-indigo-700 dark:text-indigo-300',
  },
];

const INTEGRATION_COLORS: Record<string, string> = {
  googleCalendar: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  github: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  plaid: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  notion: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  slack: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
};

const NOTIFICATION_COLORS: Record<string, { icon: string; badge: string }> = {
  dailyDigest: {
    icon: 'wb_sunny',
    badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  taskReminders: {
    icon: 'task_alt',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  habitStreaks: {
    icon: 'local_fire_department',
    badge: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  budgetAlerts: {
    icon: 'account_balance_wallet',
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  weeklySummary: {
    icon: 'bar_chart',
    badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  },
};

export function SettingsScreen() {
  const {
    state,
    updateProfile,
    updateSettings,
    updatePassword,
    clearWorkspaceData,
    deleteUserAccount,
    signOut,
    showToast: showGlobalToast,
  } = useLifeOS();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [saveToast, setSaveToast] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [upgradeInfoOpen, setUpgradeInfoOpen] = useState(false);

  // Profile local draft synced from workspace state
  const [firstName, setFirstName] = useState(state.profile.firstName);
  const [lastName, setLastName] = useState(state.profile.lastName);
  const [email, setEmail] = useState(state.profile.email);
  const [phone, setPhone] = useState(state.profile.phone);
  const [role, setRole] = useState(state.profile.role);
  const [bio, setBio] = useState(state.profile.bio);

  useEffect(() => {
    setFirstName(state.profile.firstName);
    setLastName(state.profile.lastName);
    setEmail(state.profile.email);
    setPhone(state.profile.phone);
    setRole(state.profile.role);
    setBio(state.profile.bio);
  }, [state.profile]);

  // Security & Danger confirmation states
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<'reset' | 'delete' | null>(null);
  const [dangerLoading, setDangerLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalWorkspaceRecords = useMemo(
    () =>
      state.tasks.length +
      state.events.length +
      state.projects.length +
      state.transactions.length +
      state.habits.length +
      state.goals.length,
    [
      state.tasks.length,
      state.events.length,
      state.projects.length,
      state.transactions.length,
      state.habits.length,
      state.goals.length,
    ]
  );

  const currentTabMeta = useMemo(
    () => TABS.find((t) => t.id === activeTab) || TABS[0],
    [activeTab]
  );

  const showToast = (msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast(''), 2500);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    const res = await updateProfile({
      firstName: firstName.trim() || state.profile.firstName,
      lastName: lastName.trim() || state.profile.lastName,
      email: email.trim() || state.profile.email,
      phone: phone.trim(),
      role: role.trim(),
      bio: bio.trim(),
    });
    setSavingProfile(false);
    if (!res.error) {
      showToast('Workspace profile saved.');
    }
  };

  const handleDiscard = () => {
    setFirstName(state.profile.firstName);
    setLastName(state.profile.lastName);
    setEmail(state.profile.email);
    setPhone(state.profile.phone);
    setRole(state.profile.role);
    setBio(state.profile.bio);
    showToast('Unsaved profile edits discarded.');
  };

  const handleFileAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']);
    if (!allowedTypes.has(file.type.toLowerCase())) {
      showGlobalToast('error', 'Please select a JPG, PNG, GIF, or WEBP image.');
      return;
    }

    if (file.size > 800 * 1024) {
      showGlobalToast('error', 'Avatar image must be smaller than 800KB.');
      return;
    }

    const previousAvatar = state.profile.avatarUrl;
    const uploadRes = await uploadUserFile({
      featureName: 'avatars',
      itemId: 'profile',
      file,
    });

    if (uploadRes.error || !uploadRes.path) {
      showGlobalToast('error', uploadRes.error || 'Failed to upload avatar.');
      return;
    }

    const dbRes = await updateProfile({ avatarUrl: uploadRes.path });
    if (dbRes.error) {
      await deleteUserFile(uploadRes.path);
      return;
    }

    if (isStorageFilePath(previousAvatar) && previousAvatar !== uploadRes.path) {
      await deleteUserFile(previousAvatar);
    }
    showToast('Custom avatar uploaded.');
  };

  const handleRemoveAvatar = async () => {
    const previousAvatar = state.profile.avatarUrl;
    const res = await updateProfile({ avatarUrl: '' });
    if (res.error) return;
    if (isStorageFilePath(previousAvatar)) {
      const delRes = await deleteUserFile(previousAvatar);
      if (delRes.error) {
        showGlobalToast('error', delRes.error);
        return;
      }
    }
    showToast('Avatar removed.');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifeos-workspace-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported full JSON archive.');
  };

  const handleExportCSV = () => {
    const rows = [
      ['Module', 'Title', 'Category', 'Status/Amount'],
      ...state.tasks.map((t) => ['Task', t.title, t.category, t.status]),
      ...state.transactions.map((tx) => ['Transaction', tx.title, tx.category, String(tx.amount)]),
      ...state.habits.map((h) => ['Habit', h.title, h.category, `${h.streakDays}d streak`]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifeos-data-export.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV summary.');
  };

  const handlePasswordUpdate = async () => {
    if (newPw.length < 8) {
      setPwFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwFeedback({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    setPwSaving(true);
    setPwFeedback(null);
    const res = await updatePassword(newPw);
    setPwSaving(false);
    if (res.error) {
      setPwFeedback({ type: 'error', text: res.error });
      return;
    }
    setNewPw('');
    setConfirmNewPw('');
    setPwFeedback({ type: 'success', text: 'Workspace passcode updated.' });
  };

  const initials = `${state.profile.firstName[0] || state.profile.email[0] || 'U'}${
    state.profile.lastName[0] || ''
  }`.toUpperCase();

  return (
    <div className="flex flex-col w-full pb-20 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Workspace Controls
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Account Settings
          </h1>
          <p className="text-sm text-on-surface-variant mt-1.5">
            Manage your LifeOS workspace preferences, notifications, integrations, and security.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {saveToast && (
            <span className="px-3.5 py-2 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 text-xs font-bold">
              {saveToast}
            </span>
          )}
          <button
            type="button"
            onClick={handleDiscard}
            className="px-4 py-2.5 rounded-2xl bg-card border border-border text-on-surface text-sm font-semibold hover:bg-muted transition-all cursor-pointer"
          >
            Discard Changes
          </button>
          <button
            type="button"
            disabled={savingProfile}
            onClick={handleSaveProfile}
            className="px-5 py-2.5 rounded-2xl fy-primary text-sm font-semibold shadow-sm hover:opacity-95 transition-all flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">save</span>
            <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="flex flex-col lg:flex-row gap-8 w-full items-start">
        {/* Left Sidebar Nav + Workspace Records Widget */}
        <aside className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-6">
          <div className="fy-card border border-border p-4 sm:p-5 flex flex-col gap-3">
            <div className="px-2 pb-2 border-b border-border/70">
              <h2 className="text-base font-bold text-on-surface">Sections</h2>
              <p className="text-xs text-outline mt-0.5">Choose a category to customize</p>
            </div>
            <nav className="flex flex-col gap-2">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-3.5 px-3.5 py-3 rounded-2xl border transition-all text-left w-full cursor-pointer ${
                      active
                        ? `${tab.activeBg} shadow-sm`
                        : 'border-transparent text-on-surface-variant hover:bg-muted hover:text-on-surface'
                    }`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        active ? tab.headerBg : tab.iconBg
                      }`}
                    >
                      <span className="material-symbols-outlined text-xl">{tab.icon}</span>
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold leading-tight truncate">{tab.label}</div>
                      <div className="text-[11px] opacity-75 mt-0.5 truncate">{tab.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Workspace Cloud Summary Widget */}
          <div className="fy-card border border-border p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">cloud_done</span>
                </span>
                <span className="text-sm font-bold text-on-surface">Workspace Data</span>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 font-bold tabular-nums">
                {totalWorkspaceRecords} items
              </span>
            </div>
            <div className="w-full bg-muted h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-gradient-to-r from-teal-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(8, totalWorkspaceRecords * 4))}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-xs text-outline">
              <span>Synced Workspace Storage</span>
              <button
                type="button"
                onClick={() => setUpgradeInfoOpen((v) => !v)}
                className="text-teal-700 dark:text-teal-300 font-bold hover:underline cursor-pointer"
              >
                {upgradeInfoOpen ? 'Hide' : 'Details'}
              </button>
            </div>
            {upgradeInfoOpen && (
              <div className="bg-muted/80 border border-border p-3.5 rounded-xl text-xs text-on-surface-variant leading-relaxed">
                Stored securely for <strong className="text-on-surface">{state.profile.email || 'your profile'}</strong> across tasks, calendar, budgets, habits, and goals.
              </div>
            )}
          </div>
        </aside>

        {/* Right Panels */}
        <div className="flex-1 w-full min-w-0">
          {/* TAB 1: Profile & Account */}
          {activeTab === 'profile' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 pb-6 border-b border-border">
                <div className="flex items-center gap-4">
                  <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                    <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                  </span>
                  <div>
                    <h3 className="text-xl font-bold text-on-surface">Personal Profile</h3>
                    <p className="text-sm text-on-surface-variant mt-0.5">
                      Update your photo and personal details here.
                    </p>
                  </div>
                </div>
                <span className="px-3.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 text-xs rounded-full font-bold self-start sm:self-center">
                  ID: {state.profile.userId}
                </span>
              </div>

              {/* Avatar Card */}
              <div className="rounded-2xl bg-muted/50 border border-border p-5 sm:p-6 flex flex-wrap items-center gap-6">
                <AvatarImg
                  src={state.profile.avatarUrl}
                  alt={state.profile.firstName}
                  fallbackText={initials}
                  className="w-20 h-20 rounded-full object-cover shadow-md ring-4 ring-emerald-200/70 dark:ring-emerald-900/60"
                />
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-all cursor-pointer"
                    >
                      Upload photo
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="text-rose-600 dark:text-rose-400 font-semibold text-sm px-2 py-2 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleFileAvatar}
                    />
                  </div>
                  <span className="text-xs text-outline">JPG, GIF, WEBP, or PNG. Max size of 800KB.</span>
                </div>
              </div>

              {/* Personal Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    First Name
                  </label>
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm"
                    type="text"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Last Name
                  </label>
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm"
                    type="text"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Email Address
                  </label>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm"
                    type="email"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Phone Number
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm"
                    type="text"
                  />
                </div>
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Occupation / Role
                  </label>
                  <input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm"
                    type="text"
                  />
                </div>
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Short Bio
                  </label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="bg-muted/60 border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-emerald-500 transition-all text-sm resize-none"
                    rows={3}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Preferences */}
          {activeTab === 'preferences' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex items-center gap-4 pt-1 pb-6 border-b border-border">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                  <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                </span>
                <div>
                  <h3 className="text-xl font-bold text-on-surface">Application Preferences</h3>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Customize time zones, currency formats, and UI theme options.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-muted/50 border border-border p-5 sm:p-6 space-y-5">
                <h4 className="text-sm font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider">
                  Regional &amp; Format Settings
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Timezone
                    </label>
                    <select
                      value={state.settings.timezone}
                      onChange={(e) => {
                        updateSettings({ timezone: e.target.value });
                        showToast('Timezone updated.');
                      }}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option value="(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi">
                        (GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi
                      </option>
                      <option value="(GMT-08:00) Pacific Time (US & Canada)">
                        (GMT-08:00) Pacific Time (US &amp; Canada)
                      </option>
                      <option value="(GMT+00:00) Universal Time Coordinated (UTC)">
                        (GMT+00:00) Universal Time Coordinated (UTC)
                      </option>
                      <option value="(GMT+01:00) Central European Time (CET)">
                        (GMT+01:00) Central European Time (CET)
                      </option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Preferred Currency
                    </label>
                    <select
                      value={state.settings.currency}
                      onChange={(e) => {
                        updateSettings({ currency: e.target.value as CurrencyCode });
                        showToast(`Currency set to ${e.target.value}.`);
                      }}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option value="INR">₹ INR - Indian Rupee</option>
                      <option value="USD">$ USD - United States Dollar</option>
                      <option value="EUR">€ EUR - Euro</option>
                      <option value="GBP">£ GBP - British Pound</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Language
                    </label>
                    <select
                      value={state.settings.language}
                      onChange={(e) => updateSettings({ language: e.target.value })}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option>English (United States)</option>
                      <option>English (United Kingdom)</option>
                      <option>Français (French)</option>
                      <option>Español (Spanish)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Date Format
                    </label>
                    <select
                      value={state.settings.dateFormat}
                      onChange={(e) => updateSettings({ dateFormat: e.target.value })}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option>DD/MM/YYYY (24/10/2025)</option>
                      <option>MM/DD/YYYY (10/24/2025)</option>
                      <option>YYYY-MM-DD (2025-10-24)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-muted/50 border border-border p-5 sm:p-6 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider">
                    Theme Selection
                  </h4>
                  <p className="text-xs text-outline mt-1">
                    Pick your preferred visual appearance across all screens.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(
                    [
                      { id: 'light', label: 'Light Mode', icon: 'light_mode' },
                      { id: 'dark', label: 'Dark Mode', icon: 'dark_mode' },
                      { id: 'system', label: 'System Default', icon: 'brightness_auto' },
                    ] as { id: AppSettings['theme']; label: string; icon: string }[]
                  ).map((themeOpt) => {
                    const active = state.settings.theme === themeOpt.id;
                    return (
                      <button
                        key={themeOpt.id}
                        type="button"
                        onClick={() => {
                          updateSettings({ theme: themeOpt.id });
                          showToast(`Theme switched to ${themeOpt.label}.`);
                        }}
                        className={`flex flex-col items-center gap-3 p-5 rounded-2xl border-2 transition-all cursor-pointer ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-900 dark:text-blue-100 shadow-sm'
                            : 'bg-card border-border text-on-surface hover:bg-muted'
                        }`}
                      >
                        <span
                          className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'bg-muted text-on-surface-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-2xl">{themeOpt.icon}</span>
                        </span>
                        <span className="font-bold text-sm">{themeOpt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Notifications */}
          {activeTab === 'notifications' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex items-center gap-4 pt-1 pb-6 border-b border-border">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                  <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                </span>
                <div>
                  <h3 className="text-xl font-bold text-on-surface">Notification Channels</h3>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Control how and when LifeOS alerts you regarding schedules and milestones.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {(
                  [
                    {
                      key: 'dailyDigest',
                      title: 'Daily Planner Digest',
                      desc: 'Receive a morning summary of your schedule and tasks.',
                    },
                    {
                      key: 'taskReminders',
                      title: 'Task Reminders',
                      desc: 'Get notified 15 minutes before priority tasks are due.',
                    },
                    {
                      key: 'habitStreaks',
                      title: 'Habit Streaks',
                      desc: 'Evening check-in notifications to maintain active streaks.',
                    },
                    {
                      key: 'budgetAlerts',
                      title: 'Financial Budget Alerts',
                      desc: 'Alert me when approaching 80% of monthly category limits.',
                    },
                    {
                      key: 'weeklySummary',
                      title: 'Weekly Workspace Summary',
                      desc: 'Weekly digest of task completion, budget balance, and habit streaks.',
                    },
                  ] as { key: keyof AppSettings['notifications']; title: string; desc: string }[]
                ).map((item) => {
                  const checked = Boolean(state.settings.notifications[item.key]);
                  const meta = NOTIFICATION_COLORS[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-4 p-5 bg-muted/50 border border-border rounded-2xl transition-colors hover:bg-muted/80"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.badge}`}>
                          <span className="material-symbols-outlined text-xl">{meta.icon}</span>
                        </span>
                        <div className="min-w-0">
                          <span className="block text-sm sm:text-base font-bold text-on-surface">
                            {item.title}
                          </span>
                          <span className="block text-xs sm:text-sm text-on-surface-variant mt-0.5">
                            {item.desc}
                          </span>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            updateSettings({
                              notifications: {
                                ...state.settings.notifications,
                                [item.key]: e.target.checked,
                              },
                            })
                          }
                          className="sr-only peer"
                        />
                        <div className="w-12 h-6.5 bg-slate-300 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-[22px] after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-sm after:transition-all peer-checked:bg-amber-500" />
                      </label>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/50 p-5 sm:p-6 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                    Quiet Hours Schedule
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Pause non-urgent notifications between these times each day.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Start Time
                    </span>
                    <input
                      type="time"
                      value={state.settings.notifications.quietStart}
                      onChange={(e) =>
                        updateSettings({
                          notifications: { ...state.settings.notifications, quietStart: e.target.value },
                        })
                      }
                      className="bg-card border border-border px-4 py-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      End Time
                    </span>
                    <input
                      type="time"
                      value={state.settings.notifications.quietEnd}
                      onChange={(e) =>
                        updateSettings({
                          notifications: { ...state.settings.notifications, quietEnd: e.target.value },
                        })
                      }
                      className="bg-card border border-border px-4 py-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Integrations */}
          {activeTab === 'integrations' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex items-center gap-4 pt-1 pb-6 border-b border-border">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                  <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                </span>
                <div>
                  <h3 className="text-xl font-bold text-on-surface">Connected Services &amp; Tools</h3>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Toggle local sync preferences for your external calendars, repositories, and banking feeds.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {(
                  [
                    {
                      key: 'googleCalendar',
                      code: 'G',
                      name: 'Google Calendar',
                      desc: 'Primary sync for meetings and appointments',
                    },
                    {
                      key: 'github',
                      code: 'GH',
                      name: 'GitHub Workspaces',
                      desc: 'Automated commit tracking and task linking',
                    },
                    {
                      key: 'plaid',
                      code: 'P',
                      name: 'Plaid Banking',
                      desc: 'Automatic transaction sync across linked accounts',
                    },
                    {
                      key: 'notion',
                      code: 'N',
                      name: 'Notion Knowledge Base',
                      desc: 'Import documents and notes into LifeOS search',
                    },
                    {
                      key: 'slack',
                      code: 'SL',
                      name: 'Slack Workspace',
                      desc: 'Quick task creation via Slack commands',
                    },
                  ] as { key: keyof AppSettings['integrations']; code: string; name: string; desc: string }[]
                ).map((item) => {
                  const connected = state.settings.integrations[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-muted/50 border border-border rounded-2xl transition-colors hover:bg-muted/80"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-sm shrink-0 ${
                            INTEGRATION_COLORS[item.key]
                          }`}
                        >
                          {item.code}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-sm sm:text-base text-on-surface">{item.name}</h4>
                            <span
                              className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full ${
                                connected
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-card border border-border text-outline'
                              }`}
                            >
                              {connected ? 'Connected' : 'Not Connected'}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">{item.desc}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSettings({
                            integrations: {
                              ...state.settings.integrations,
                              [item.key]: !connected,
                            },
                          })
                        }
                        className={`px-4 py-2 text-sm font-semibold rounded-xl transition-all shrink-0 cursor-pointer ${
                          connected
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 hover:bg-rose-100 dark:hover:bg-rose-950/70'
                            : 'bg-violet-600 hover:bg-violet-700 text-white shadow-sm'
                        }`}
                      >
                        {connected ? 'Disconnect' : 'Connect'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: Data & Privacy */}
          {activeTab === 'privacy' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex items-center gap-4 pt-1 pb-6 border-b border-border">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                  <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                </span>
                <div>
                  <h3 className="text-xl font-bold text-on-surface">Data &amp; Privacy Governance</h3>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Manage your personal data exports, backups, and encryption standards.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-6 bg-muted/50 border border-border rounded-2xl flex flex-col justify-between gap-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300">
                      <span className="material-symbols-outlined text-xl">download</span>
                      <h4 className="text-base font-bold text-on-surface">Export Personal Data</h4>
                    </div>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                      Download a complete JSON or CSV archive of all your tasks, notes, habits, and financial records.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="px-4 py-2 bg-card border border-border text-on-surface text-sm font-semibold rounded-xl hover:bg-muted transition-all cursor-pointer"
                    >
                      Download JSON
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="px-4 py-2 bg-card border border-border text-on-surface text-sm font-semibold rounded-xl hover:bg-muted transition-all cursor-pointer"
                    >
                      Download CSV
                    </button>
                  </div>
                </div>

                <div className="p-6 bg-muted/50 border border-border rounded-2xl flex flex-col justify-between gap-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                      <span className="material-symbols-outlined text-xl">enhanced_encryption</span>
                      <h4 className="text-base font-bold text-on-surface">Local Secure Enclave</h4>
                    </div>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                      Enable zero-knowledge local encryption preference for sensitive financial and journal logs.
                    </p>
                  </div>
                  <div className="flex items-center justify-between bg-card border border-border rounded-xl px-4 py-3">
                    <span className="text-sm font-semibold text-on-surface">
                      Enclave: {state.settings.localEnclaveActive ? 'Active' : 'Paused'}
                    </span>
                    <input
                      type="checkbox"
                      checked={state.settings.localEnclaveActive}
                      onChange={(e) => updateSettings({ localEnclaveActive: e.target.checked })}
                      className="w-5 h-5 accent-teal-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="p-6 bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-800/50 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-on-surface">Manage Workspace Records</h4>
                  <p className="text-sm text-on-surface-variant max-w-xl leading-relaxed">
                    Clear all tasks, events, projects, budgets, transactions, habits, and goals from your workspace.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmModal('reset')}
                    className="px-4 py-2.5 bg-card border border-border text-on-surface text-sm font-semibold rounded-xl hover:bg-muted transition-all cursor-pointer"
                  >
                    Clear Workspace Data
                  </button>
                </div>
              </div>

              <div className="p-6 bg-rose-50/80 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60 rounded-2xl flex flex-col gap-4">
                <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-300">
                  <span className="material-symbols-outlined text-xl">warning</span>
                  <h4 className="text-base font-bold">Danger Zone</h4>
                </div>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <p className="text-sm text-rose-900/80 dark:text-rose-200/80 max-w-lg leading-relaxed">
                    Reset your local profile and permanently clear all saved workspace records from this account.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmModal('delete')}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl transition-all shrink-0 cursor-pointer"
                  >
                    Reset Account
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Security */}
          {activeTab === 'security' && (
            <div className="fy-card border border-border relative overflow-hidden p-6 sm:p-8 flex flex-col gap-8">
              <div className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${currentTabMeta.topBar}`} />

              <div className="flex items-center gap-4 pt-1 pb-6 border-b border-border">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${currentTabMeta.headerBg}`}>
                  <span className="material-symbols-outlined text-2xl">{currentTabMeta.icon}</span>
                </span>
                <div>
                  <h3 className="text-xl font-bold text-on-surface">Security &amp; Active Sessions</h3>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Protect your account with password rotation, 2FA preferences, and session sign-out.
                  </p>
                </div>
              </div>

              {/* Password Card */}
              <div className="rounded-2xl bg-muted/50 border border-border p-5 sm:p-6 space-y-5">
                <h4 className="text-sm font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
                  Change Password
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      New Password
                    </label>
                    <input
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="At least 8 characters"
                      type="password"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                      Confirm New Password
                    </label>
                    <input
                      value={confirmNewPw}
                      onChange={(e) => setConfirmNewPw(e.target.value)}
                      className="bg-card border border-border px-4 py-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="Re-enter new password"
                      type="password"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    disabled={pwSaving}
                    onClick={handlePasswordUpdate}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {pwSaving ? 'Updating...' : 'Update Password'}
                  </button>
                  {pwFeedback && (
                    <span
                      className={`text-sm font-semibold ${
                        pwFeedback.type === 'error'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {pwFeedback.text}
                    </span>
                  )}
                </div>
              </div>

              {/* 2FA Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 bg-muted/50 border border-border rounded-2xl">
                <div className="flex items-center gap-4">
                  <span className="w-11 h-11 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-2xl">verified_user</span>
                  </span>
                  <div>
                    <h4 className="font-bold text-base text-on-surface">Two-Factor Authentication (2FA)</h4>
                    <p className="text-sm text-on-surface-variant mt-0.5">
                      {state.settings.twoFactorEnabled
                        ? 'Authenticator app (TOTP) preference enabled.'
                        : 'Enable authenticator app protection for sign-ins.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ twoFactorEnabled: !state.settings.twoFactorEnabled })
                  }
                  className={`px-4 py-2.5 text-sm font-semibold rounded-xl transition-all shrink-0 cursor-pointer ${
                    state.settings.twoFactorEnabled
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-card border border-border text-on-surface hover:bg-muted'
                  }`}
                >
                  {state.settings.twoFactorEnabled ? 'Disable 2FA' : 'Enable 2FA'}
                </button>
              </div>

              {/* Active Session Card */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-on-surface uppercase tracking-wider">
                  Active Session
                </h4>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-muted/50 border border-border rounded-2xl">
                  <div className="flex items-center gap-4">
                    <span className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-2xl">laptop_mac</span>
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h5 className="font-bold text-sm sm:text-base text-on-surface">
                          Current Browser Session
                        </h5>
                        <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold rounded-full">
                          Authenticated
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                        Signed in as {state.profile.email || 'Authenticated User'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    Active Now
                  </span>
                </div>
              </div>

              <div className="pt-5 flex items-center justify-between border-t border-border">
                <button
                  type="button"
                  onClick={() => signOut('login')}
                  className="px-5 py-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-sm font-semibold rounded-xl transition-all flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">logout</span>
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Clear Workspace / Delete Account */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border w-full max-w-md rounded-[24px] p-6 sm:p-7 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <span className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined">warning</span>
              </span>
              <h3 className="text-lg font-bold text-on-surface">
                {confirmModal === 'reset' ? 'Clear All Workspace Data?' : 'Reset Local Account?'}
              </h3>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {confirmModal === 'reset'
                ? 'This will remove all tasks, events, projects, budgets, transactions, habits, and goals from your local workspace while keeping your profile.'
                : 'This will clear all saved workspace records and sign you out of your local profile. This action cannot be undone.'}
            </p>
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={dangerLoading}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2.5 rounded-xl bg-muted border border-border text-on-surface font-semibold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dangerLoading}
                onClick={async () => {
                  setDangerLoading(true);
                  const res =
                    confirmModal === 'reset' ? await clearWorkspaceData() : await deleteUserAccount();
                  setDangerLoading(false);
                  if (!res.error) {
                    setConfirmModal(null);
                  }
                }}
                className="px-5 py-2.5 rounded-xl font-semibold text-sm bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60 flex items-center gap-2 cursor-pointer"
              >
                {dangerLoading && (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>{dangerLoading ? 'Processing...' : 'Confirm'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
