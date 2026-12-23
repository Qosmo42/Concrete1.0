import { useState, useEffect } from 'react';
import { Bell, CheckCheck, Shield, Globe, Lock, Sun, Moon, Contrast, Volume2 } from 'lucide-react';
import { apiFetch, getAdminToken, setAdminToken } from '../api';
import { LANGUAGES } from '../i18n/translations';
import { formatINR } from '../utils/currency';
import type { LanguageCode, NotificationItem, UserProfile, UserSettings } from '../types';
import { Avatar } from './Avatar';

export function NotificationsView({ onReadAll }: { onReadAll: () => void }) {
  const [items, setItems] = useState<NotificationItem[]>([]);

  async function load() {
    const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
    setItems(res.notifications);
  }
  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function markAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await load();
    onReadAll();
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Notifications</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Payment updates, Blue/Green tick confirmations, and security alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={markAll}
          className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <CheckCheck className="w-4 h-4" /> Mark All Read
        </button>
      </div>

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 hc-surface">
        {items.map((n) => (
          <div key={n.id} className={`p-4 flex items-start gap-3 ${n.is_read ? 'opacity-70' : ''}`}>
            <div className="w-9 h-9 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</h3>
                <span className="text-[11px] text-slate-400 whitespace-nowrap font-mono">
                  {new Date(n.created_at).toLocaleDateString('en-IN')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">{n.message}</p>
            </div>
          </div>
        ))}
        {items.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No notifications yet.</div>}
      </div>
    </div>
  );
}

export function AccessibilityView({
  settings,
  onUpdate,
}: {
  settings: UserSettings;
  onUpdate: (patch: Partial<UserSettings>) => void;
}) {
  const ToggleRow = ({
    title,
    desc,
    active,
    onToggle,
  }: {
    title: string;
    desc: string;
    active: boolean;
    onToggle: () => void;
  }) => (
    <div className="py-4 flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-semibold text-slate-900 dark:text-white">{title}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={active}
        onClick={onToggle}
        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 cursor-pointer ${
          active ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <div
          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
            active ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Accessibility &amp; Display</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Designed for visually impaired, hearing-impaired, physically disabled, and elderly users.
        </p>
      </div>

      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 hc-surface">
        {/* Theme & Font Scale */}
        <div className="grid sm:grid-cols-2 gap-5 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5" /> Color Theme
            </p>
            <div className="flex gap-2">
              {(['light', 'dark'] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  onClick={() => onUpdate({ theme: th })}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 border cursor-pointer ${
                    settings.theme === th
                      ? 'bg-[#0b192c] dark:bg-sky-600 text-white border-transparent'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {th === 'light' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  {th === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Font Size</p>
            <div className="flex gap-2">
              {([
                { id: 'normal', label: 'A' },
                { id: 'large', label: 'A+' },
                { id: 'xlarge', label: 'A++' },
              ] as const).map((fs) => (
                <button
                  key={fs.id}
                  type="button"
                  onClick={() => onUpdate({ font_scale: fs.id })}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-bold border cursor-pointer ${
                    settings.font_scale === fs.id
                      ? 'bg-[#0b192c] dark:bg-sky-600 text-white border-transparent'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {fs.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <ToggleRow
            title="High Contrast Mode"
            desc="Sharp dark canvas with high-visibility yellow borders for low-vision clarity."
            active={Boolean(settings.high_contrast)}
            onToggle={() => onUpdate({ high_contrast: !settings.high_contrast })}
          />
          <ToggleRow
            title="Extra-Large Touch Targets"
            desc="Enlarges buttons, links, and form fields to at least 48px height for motor accessibility."
            active={Boolean(settings.large_targets)}
            onToggle={() => onUpdate({ large_targets: !settings.large_targets })}
          />
          <ToggleRow
            title="Voice Auto-Read (Text-to-Speech)"
            desc="Reads payment risk warnings, confirmations, and voice replies aloud automatically."
            active={Boolean(settings.voice_auto_read)}
            onToggle={() => onUpdate({ voice_auto_read: !settings.voice_auto_read })}
          />
          <ToggleRow
            title="Captions for Voice Interactions"
            desc="Shows live editable speech transcripts and visual alerts for hearing accessibility."
            active={Boolean(settings.voice_captions)}
            onToggle={() => onUpdate({ voice_captions: !settings.voice_captions })}
          />
          <ToggleRow
            title="Simple Cognitive Layout"
            desc="Prioritizes essential Send, Receive, and Voice actions with calm plain language."
            active={Boolean(settings.simple_mode)}
            onToggle={() => onUpdate({ simple_mode: !settings.simple_mode })}
          />
        </div>

        <div className="flex flex-wrap gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1"><Contrast className="w-3.5 h-3.5" /> WCAG AA Contrast</span>
          <span className="inline-flex items-center gap-1"><Volume2 className="w-3.5 h-3.5" /> ARIA Screen Reader Ready</span>
        </div>
      </div>
    </div>
  );
}

export function LanguagesView({
  current,
  onSelect,
}: {
  current: LanguageCode;
  onSelect: (code: LanguageCode) => void;
}) {
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-5 h-5 text-sky-600" /> Language Settings (12 Indian Languages)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Changes navigation, key payment/risk prompts, and Voice Assistant speech recognition locale.
        </p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => onSelect(l.code)}
            className={`p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
              current === l.code
                ? 'bg-[#0b192c] dark:bg-sky-600 text-white border-transparent'
                : 'bg-white dark:bg-[#0b192c] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-sky-500'
            }`}
          >
            <div className="text-lg font-bold">{l.nativeName}</div>
            <div className={`text-xs mt-0.5 ${current === l.code ? 'text-sky-200' : 'text-slate-500 dark:text-slate-400'}`}>
              {l.name} · {l.speechLocale}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ProfileView({
  user,
  onUpdated,
  onLogout,
}: {
  user: UserProfile;
  onUpdated: () => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState(user.full_name);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName: name, avatarUrl: user.avatar_url }),
      });
      setMsg('Profile updated.');
      onUpdated();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Update failed.');
    }
  }

  async function changePin(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/auth/change-pin', {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin }),
      });
      setCurrentPin('');
      setNewPin('');
      setMsg('Payment PIN updated securely.');
      onUpdated();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'PIN change failed.');
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 hc-surface">
        <div className="flex items-center gap-4">
          <Avatar src={user.avatar_url} name={user.full_name} size="xl" />
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{user.full_name}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">{user.mobile} · {user.email}</p>
            <p className="text-xs text-sky-600 dark:text-sky-400 font-mono mt-0.5">{user.wallet_code}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-sm font-semibold cursor-pointer"
        >
          Sign Out
        </button>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-sm">{err}</div>}

      <div className="grid md:grid-cols-2 gap-5">
        <form onSubmit={saveProfile} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Personal Details</h3>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold cursor-pointer">
            Save Name
          </button>
        </form>

        <form onSubmit={changePin} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-sky-600" /> Change Payment PIN
          </h3>
          <input
            required
            type="password"
            maxLength={6}
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
            placeholder="Current PIN"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
          />
          <input
            required
            type="password"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
            placeholder="New 4 or 6 digit PIN"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
          />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold cursor-pointer">
            Update PIN
          </button>
        </form>
      </div>

      <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        <strong>Real Payment Integration Boundary:</strong> AccessiblePay AI is an academic college prototype operating on an internal SQLite demo wallet. It does not transmit real funds to banks, UPI, Google Pay, or PhonePe. Production deployment requires authorised PSP/bank partnerships, NPCI compliance, KYC verification, PCI-DSS controls, and security audits.
      </div>
    </div>
  );
}

// ---------- ADMIN DASHBOARD (SEPARATE ROLE-GATED AUTH) ----------
export function AdminConsoleView() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authed, setAuthed] = useState(Boolean(getAdminToken()));
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [overview, setOverview] = useState<{
    users: Array<{ id: string; full_name: string; mobile: string; email: string; balance: number; failed_pin_attempts: number }>;
    transactions: Array<{ id: string; tx_code: string; sender_name: string; receiver_name: string; amount: number; status: string; risk_score: number; risk_status: string; created_at: string }>;
    scamReports: Array<{ id: string; target_mobile: string; reason: string; severity: string; status: string; reporter_name: string; description: string }>;
    fraudAlerts: Array<{ id: string; receiver_mobile: string; amount: number; risk_score: number; risk_status: string; summary: string; blocked: number }>;
    totals: { tx_count: number; volume: number; blocked_count: number };
  } | null>(null);

  useEffect(() => {
    apiFetch<{ configured: boolean }>('/api/admin/status')
      .then((res) => setConfigured(res.configured))
      .catch(() => setConfigured(false));
  }, []);

  async function loadOverview() {
    const res = await apiFetch<NonNullable<typeof overview>>('/api/admin/overview', { useAdminToken: true });
    setOverview(res);
  }

  useEffect(() => {
    if (authed) {
      loadOverview().catch(() => {
        setAdminToken(null);
        setAuthed(false);
      });
    }
  }, [authed]);

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const endpoint = configured ? '/api/admin/login' : '/api/admin/setup';
      const res = await apiFetch<{ adminToken: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setAdminToken(res.adminToken);
      setConfigured(true);
      setAuthed(true);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    }
  }

  async function updateReportStatus(id: string, status: string) {
    await apiFetch(`/api/admin/scam-reports/${id}`, {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify({ status }),
    });
    await loadOverview();
  }

  if (!authed) {
    return (
      <div className="max-w-md mx-auto bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 hc-surface">
        <div className="flex items-center gap-2.5">
          <Shield className="w-6 h-6 text-sky-600" />
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {configured === false ? 'Claim Admin Password' : 'Admin Console Sign-In'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {configured === false
                ? 'First-run setup: choose an admin password (min 8 characters) to lock this monitoring console.'
                : 'Protected separately from wallet accounts.'}
            </p>
          </div>
        </div>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <form onSubmit={handleAdminSubmit} className="space-y-3">
          <input
            required
            type="password"
            minLength={configured === false ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={configured === false ? 'Create admin password (8+ chars)' : 'Enter admin password'}
            className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold cursor-pointer">
            {configured === false ? 'Claim & Open Console' : 'Unlock Admin Console'}
          </button>
        </form>
      </div>
    );
  }

  if (!overview) {
    return <div className="p-8 text-sm text-slate-500">Loading admin metrics…</div>;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Admin Monitoring Console</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Users, transactions, AI fraud alerts, and scam report review.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAdminToken(null);
            setAuthed(false);
          }}
          className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          Lock Console
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Registered Users', value: String(overview.users.length) },
          { label: 'Total Transactions', value: String(overview.totals.tx_count) },
          { label: 'Sandbox Volume', value: formatINR(overview.totals.volume) },
          { label: 'Blocked High-Risk', value: String(overview.totals.blocked_count || 0) },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 hc-surface">
            <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden hc-surface">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 font-bold text-sm text-slate-900 dark:text-white">
          Wallet Users
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 text-left">
              <tr>
                <th className="px-5 py-2.5">Name</th>
                <th className="px-5 py-2.5">Mobile</th>
                <th className="px-5 py-2.5">Email</th>
                <th className="px-5 py-2.5 text-right">Balance</th>
                <th className="px-5 py-2.5 text-right">Failed PINs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {overview.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{u.full_name}</td>
                  <td className="px-5 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">{u.mobile}</td>
                  <td className="px-5 py-3 text-slate-500 dark:text-slate-400">{u.email}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">{formatINR(u.balance)}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">{u.failed_pin_attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scam Report Review Queue */}
      <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 hc-surface">
        <h3 className="font-bold text-sm text-slate-900 dark:text-white">Scam Report Review Queue</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {overview.scamReports.map((r) => (
            <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {r.target_mobile} · {r.reason}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{r.description} (by {r.reporter_name})</p>
              </div>
              <select
                value={r.status}
                onChange={(e) => updateReportStatus(r.id, e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="unverified">Unverified</option>
                <option value="under_review">Under Review</option>
                <option value="escalated">Escalated</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
