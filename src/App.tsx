import { useState, useEffect, useCallback } from 'react';
import {
  Home,
  Wallet,
  Send,
  ArrowDownLeft,
  QrCode,
  ScanLine,
  History,
  CreditCard,
  ShieldAlert,
  ArrowLeftRight,
  WifiOff,
  BarChart3,
  Bell,
  User,
  Accessibility,
  Globe,
  Shield,
  Mic,
  Plus,
  CheckCheck,
  Sun,
  Moon,
  ArrowUpRight,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './api';
import { getTranslations, isRtlLanguage } from './i18n/translations';
import { formatINR } from './utils/currency';
import { playToneFeedback, speakText } from './utils/speech';
import type {
  LanguageCode,
  ScreenId,
  SendDraft,
  TransactionRecord,
  UserProfile,
  UserSettings,
} from './types';
import { OnboardingAuth } from './components/OnboardingAuth';
import { Avatar } from './components/Avatar';
import { TickStatus } from './components/TickStatus';
import { VoiceAssistantModal } from './components/VoiceAssistantModal';
import { SendMoneyFlow } from './components/SendMoneyFlow';
import { MyQrPanel, ReceiveMoneyView, QrScannerView } from './components/QrModule';
import { TransactionHistoryView, TransactionDetailView } from './components/HistoryAndDetail';
import {
  CreditCardsView,
  ScamAlertsView,
  CurrencyConverterView,
  OfflineWalletView,
  AnalyticsView,
} from './components/AdvancedModules';
import {
  NotificationsView,
  AccessibilityView,
  LanguagesView,
  ProfileView,
  AdminConsoleView,
} from './components/SettingsAndAdmin';

const DEFAULT_SETTINGS: UserSettings = {
  language: 'en',
  theme: 'light',
  high_contrast: 0,
  font_scale: 'normal',
  voice_auto_read: 1,
  voice_captions: 1,
  large_targets: 0,
  simple_mode: 0,
  notify_payments: 1,
  notify_security: 1,
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => {
    // Only non-sensitive display/accessibility preferences are cached locally.
    try {
      const saved = localStorage.getItem('apay_ui_prefs');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [screen, setScreen] = useState<ScreenId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [sendDraft, setSendDraft] = useState<SendDraft | null>(null);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{ mobile?: string; txId?: string }>({});
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [topupAmount, setTopupAmount] = useState('1000');
  const [topupMsg, setTopupMsg] = useState('');

  const t = getTranslations(settings.language);

  // Apply theme, contrast, font scale, target size, and RTL direction to <html>
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('dark', settings.theme === 'dark');
    html.classList.toggle('high-contrast', Boolean(settings.high_contrast));
    html.classList.toggle('font-large', settings.font_scale === 'large');
    html.classList.toggle('font-xlarge', settings.font_scale === 'xlarge');
    html.classList.toggle('large-targets', Boolean(settings.large_targets));
    html.dir = isRtlLanguage(settings.language) ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('apay_ui_prefs', JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const refreshData = useCallback(async () => {
    try {
      const [meRes, txRes, notifRes] = await Promise.all([
        apiFetch<{ user: UserProfile; settings: UserSettings | null }>('/api/auth/me'),
        apiFetch<{ transactions: TransactionRecord[] }>('/api/transactions?limit=25'),
        apiFetch<{ notifications: Array<{ is_read: number }> }>('/api/notifications'),
      ]);
      setUser(meRes.user);
      setTransactions(txRes.transactions);
      setUnreadCount(notifRes.notifications.filter((n) => !n.is_read).length);
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    if (user) {
      refreshData();
    }
  }, [user?.id, refreshData]);

  async function updateSettings(patch: Partial<UserSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (user) {
      try {
        await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(patch),
        });
      } catch {
        // local preference already applied
      }
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setTransactions([]);
    setScreen('home');
  }

  async function handleAddDemoMoney(amt: number) {
    setTopupMsg('');
    try {
      await apiFetch('/api/wallet/add-money', {
        method: 'POST',
        body: JSON.stringify({ amount: amt }),
      });
      playToneFeedback('success');
      speakText(`Added ${amt} rupees to your demo wallet.`, settings.language, Boolean(settings.voice_auto_read));
      setTopupMsg(`Added ${formatINR(amt)} sandbox funds to your wallet.`);
      await refreshData();
    } catch (err) {
      setTopupMsg(err instanceof Error ? err.message : 'Top-up failed.');
    }
  }

  async function confirmIncomingQuick(tx: TransactionRecord) {
    try {
      await apiFetch(`/api/payments/${tx.id}/confirm-receipt`, { method: 'POST' });
      playToneFeedback('success');
      speakText(`Confirmed receipt of ${tx.amount} rupees from ${tx.sender_name}. Green tick saved.`, settings.language, Boolean(settings.voice_auto_read));
      await refreshData();
    } catch {
      // handled gracefully
    }
  }

  if (!user) {
    return (
      <OnboardingAuth
        initialLang={settings.language}
        onLanguageChange={(code: LanguageCode) => updateSettings({ language: code })}
        onAuthenticated={(u, s) => {
          setUser(u);
          if (s) {
            setSettings((prev) => ({
              ...prev,
              ...s,
              high_contrast: Boolean(s.high_contrast),
              voice_auto_read: Boolean(s.voice_auto_read),
              voice_captions: Boolean(s.voice_captions),
              large_targets: Boolean(s.large_targets),
              simple_mode: Boolean(s.simple_mode),
            }));
          }
          setScreen('home');
        }}
      />
    );
  }

  const pendingIncoming = transactions.filter(
    (tx) => tx.receiver_id === user.id && tx.status === 'sent_pending_confirm'
  );

  const navItems: Array<{ id: ScreenId; label: string; icon: React.ComponentType<{ className?: string }>; group: 'main' | 'tools' | 'settings' }> = [
    { id: 'home', label: t.navHome, icon: Home, group: 'main' },
    { id: 'wallet', label: t.navWallet, icon: Wallet, group: 'main' },
    { id: 'send', label: t.navSend, icon: Send, group: 'main' },
    { id: 'receive', label: t.navReceive, icon: ArrowDownLeft, group: 'main' },
    { id: 'scan_qr', label: t.navScanQr, icon: ScanLine, group: 'main' },
    { id: 'my_qr', label: t.navMyQr, icon: QrCode, group: 'main' },
    { id: 'history', label: t.navHistory, icon: History, group: 'main' },
    { id: 'analytics', label: t.navAnalytics, icon: BarChart3, group: 'tools' },
    { id: 'cards', label: t.navCards, icon: CreditCard, group: 'tools' },
    { id: 'scam_alerts', label: t.navScamAlerts, icon: ShieldAlert, group: 'tools' },
    { id: 'converter', label: t.navConverter, icon: ArrowLeftRight, group: 'tools' },
    { id: 'offline', label: t.navOffline, icon: WifiOff, group: 'tools' },
    { id: 'notifications', label: t.navNotifications, icon: Bell, group: 'settings' },
    { id: 'accessibility', label: t.navAccessibility, icon: Accessibility, group: 'settings' },
    { id: 'languages', label: t.navLanguages, icon: Globe, group: 'settings' },
    { id: 'profile', label: t.navProfile, icon: User, group: 'settings' },
    { id: 'admin', label: t.navAdmin, icon: Shield, group: 'settings' },
  ];

  const simpleModeIds: ScreenId[] = ['home', 'wallet', 'send', 'receive', 'scan_qr', 'history', 'accessibility', 'languages', 'profile'];
  const visibleNav = settings.simple_mode ? navItems.filter((n) => simpleModeIds.includes(n.id)) : navItems;

  function go(next: ScreenId) {
    setScreen(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startSendWithDraft(draft: SendDraft) {
    setSendDraft(draft);
    go('send');
  }

  return (
    <div className="min-h-screen flex bg-[#f6f8fb] dark:bg-[#06101e] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b192c] sticky top-0 h-screen overflow-y-auto hc-surface">
        <div className="px-5 py-5 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => go('home')}
            className="text-lg font-bold tracking-tight text-[#0b192c] dark:text-white whitespace-nowrap cursor-pointer"
          >
            AccessiblePay AI
          </button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Demo Sandbox Wallet</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id || (screen === 'tx_detail' && item.id === 'history');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0b192c] dark:bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'receive' && pendingIncoming.length > 0 && (
                  <span className="text-[11px] font-bold font-mono tabular-nums text-sky-500 dark:text-sky-300">
                    {pendingIncoming.length}
                  </span>
                )}
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="text-[11px] font-bold font-mono tabular-nums text-rose-500 dark:text-rose-300">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => go('profile')}
            className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left cursor-pointer"
          >
            <Avatar src={user.avatar_url} name={user.full_name} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.full_name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{user.mobile}</div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white dark:bg-[#0b192c] h-full overflow-y-auto p-4 border-r border-slate-200 dark:border-slate-800 flex flex-col hc-surface">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <span className="font-bold text-lg text-[#0b192c] dark:text-white">AccessiblePay AI</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-3 space-y-1 flex-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                      screen === item.id
                        ? 'bg-[#0b192c] dark:bg-sky-600 text-white'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/90 dark:bg-[#0b192c]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 hc-surface">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {navItems.find((n) => n.id === screen)?.label || 'AccessiblePay AI'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Toggle light or dark mode"
              onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="Open voice assistant"
              onClick={() => setVoiceOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" /> Voice
            </button>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => go('notifications')}
              className="relative w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 text-[9px] font-bold text-rose-600 dark:text-rose-400">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-12">
          {/* HOME DASHBOARD */}
          {screen === 'home' && (
            <div className="max-w-6xl mx-auto space-y-6">
              {/* Hero Balance + Quick Actions */}
              <div className="grid lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7 rounded-2xl bg-[#0b192c] text-white p-6 sm:p-7 flex flex-col justify-between min-h-[210px] border border-slate-800">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-sky-300">{t.walletBalance}</p>
                      <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight mt-1.5">
                        {formatINR(user.balance)}
                      </p>
                      <p className="text-xs text-slate-400 font-mono mt-1.5">
                        {user.full_name} · {user.mobile} · {user.wallet_code}
                      </p>
                    </div>
                    <Avatar src={user.avatar_url} name={user.full_name} size="lg" />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-6">
                    <button
                      type="button"
                      onClick={() => go('send')}
                      className="py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> {t.sendMoney}
                    </button>
                    <button
                      type="button"
                      onClick={() => go('receive')}
                      className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" /> {t.navReceive}
                    </button>
                    <button
                      type="button"
                      onClick={() => go('scan_qr')}
                      className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ScanLine className="w-3.5 h-3.5" /> {t.scanQr}
                    </button>
                    <button
                      type="button"
                      onClick={() => go('wallet')}
                      className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Money
                    </button>
                  </div>
                </div>

                {/* Right Summary: Quick People & Blue/Green Tick Guide */}
                <div className="lg:col-span-5 bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4 hc-surface">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">Quick Demo Transfers</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tap a contact to run the 10-step AI-checked transfer flow.
                    </p>
                    <div className="grid grid-cols-3 gap-2.5 mt-4">
                      {[
                        { name: 'Priya', mobile: '9123456780', avatar: '/src/assets/images/avatar_priya_1797782815174.jpg' },
                        { name: 'Ramesh', mobile: '9988776655', avatar: '/src/assets/images/avatar_ramesh_1797782814247.jpg' },
                        { name: 'Test Flagged', mobile: '9000011111', avatar: '' },
                      ]
                        .filter((p) => p.mobile !== user.mobile)
                        .map((p) => (
                          <button
                            key={p.mobile}
                            type="button"
                            onClick={() => startSendWithDraft({ mobile: p.mobile, name: p.name })}
                            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 transition-colors cursor-pointer"
                          >
                            <Avatar src={p.avatar} name={p.name} size="md" />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate w-full text-center">
                              {p.name}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                    <div><strong className="text-sky-600 dark:text-sky-400">Blue Tick:</strong> Sent from wallet</div>
                    <div><strong className="text-emerald-600 dark:text-emerald-400">Green Tick:</strong> Confirmed by receiver</div>
                  </div>
                </div>
              </div>

              {/* Pending Receipt Confirmation Banner */}
              {pendingIncoming.length > 0 && (
                <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-sky-900 dark:text-sky-100">
                      {t.pendingConfirmations} ({pendingIncoming.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => go('receive')}
                      className="text-xs font-semibold text-sky-700 dark:text-sky-300 underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-sky-200/60 dark:divide-sky-800/60">
                    {pendingIncoming.slice(0, 2).map((tx) => (
                      <div key={tx.id} className="pt-3 first:pt-0 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm text-sky-950 dark:text-sky-100">
                          <strong>{tx.sender_name}</strong> sent{' '}
                          <span className="font-mono font-bold tabular-nums">{formatINR(tx.amount)}</span>
                          <span className="text-xs text-sky-700 dark:text-sky-300"> · Blue Tick</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => confirmIncomingQuick(tx)}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" /> {t.confirmReceipt}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Transactions */}
              <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden hc-surface">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.recentTransactions}</h2>
                  <button
                    type="button"
                    onClick={() => go('history')}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    See all
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {transactions.slice(0, 6).map((tx) => {
                    const isSent = tx.sender_id === user.id;
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => {
                          setSelectedTxId(tx.id);
                          go('tx_detail');
                        }}
                        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                              isSent
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600'
                            }`}
                          >
                            {isSent ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {isSent ? tx.receiver_name : tx.sender_name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {tx.category} · {new Date(tx.created_at).toLocaleDateString('en-IN')}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <div
                            className={`text-sm font-bold font-mono tabular-nums ${
                              isSent ? 'text-slate-900 dark:text-white' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isSent ? '-' : '+'}
                            {formatINR(tx.amount)}
                          </div>
                          <div className="flex justify-end">
                            <TickStatus status={tx.status} />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  {transactions.length === 0 && (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No transactions yet. Tap Send Money to make your first transfer.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WALLET */}
          {screen === 'wallet' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="rounded-2xl bg-[#0b192c] text-white p-7 space-y-2 border border-slate-800">
                <p className="text-xs text-sky-300">{t.walletBalance}</p>
                <p className="text-4xl font-bold font-mono tabular-nums">{formatINR(user.balance)}</p>
                <p className="text-xs text-slate-400 font-mono">
                  Wallet Code: {user.wallet_code} · Registered Mobile: {user.mobile}
                </p>
              </div>

              <div className="bg-white dark:bg-[#0b192c] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 hc-surface">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.addMoney}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add simulated INR funds (₹100 – ₹50,000) to test wallet-to-wallet transfers and fraud rules.
                </p>
                {topupMsg && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 text-sm">
                    {topupMsg}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {[500, 1000, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleAddDemoMoney(preset)}
                      className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold text-slate-900 dark:text-white tabular-nums cursor-pointer"
                    >
                      +₹{preset.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="100"
                    max="50000"
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-sm text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddDemoMoney(Number(topupAmount))}
                    className="px-5 py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold cursor-pointer"
                  >
                    Add Funds
                  </button>
                </div>
              </div>
            </div>
          )}

          {screen === 'send' && (
            <SendMoneyFlow
              user={user}
              language={settings.language}
              autoRead={Boolean(settings.voice_auto_read)}
              initialDraft={sendDraft}
              onClearDraft={() => setSendDraft(null)}
              onPaymentComplete={refreshData}
              onOpenHistoryDetail={(id) => {
                setSelectedTxId(id);
                go('tx_detail');
              }}
            />
          )}

          {screen === 'receive' && (
            <ReceiveMoneyView
              user={user}
              language={settings.language}
              autoRead={Boolean(settings.voice_auto_read)}
              pendingIncoming={pendingIncoming}
              onConfirmed={refreshData}
            />
          )}

          {screen === 'my_qr' && (
            <div className="max-w-md mx-auto">
              <MyQrPanel user={user} />
            </div>
          )}

          {screen === 'scan_qr' && (
            <QrScannerView onScanSuccess={startSendWithDraft} />
          )}

          {screen === 'history' && (
            <TransactionHistoryView
              user={user}
              onSelectTransaction={(id) => {
                setSelectedTxId(id);
                go('tx_detail');
              }}
            />
          )}

          {screen === 'tx_detail' && selectedTxId && (
            <TransactionDetailView
              txId={selectedTxId}
              user={user}
              onBack={() => go('history')}
              onChanged={refreshData}
              onReportScam={(mobile, txId) => {
                setReportTarget({ mobile, txId });
                go('scam_alerts');
              }}
            />
          )}

          {screen === 'cards' && <CreditCardsView />}
          {(screen === 'scam_alerts' || screen === 'report_scam') && (
            <ScamAlertsView initialTarget={reportTarget.mobile} initialTxId={reportTarget.txId} />
          )}
          {screen === 'converter' && <CurrencyConverterView />}
          {screen === 'offline' && <OfflineWalletView onSynced={refreshData} />}
          {screen === 'analytics' && <AnalyticsView />}
          {screen === 'notifications' && <NotificationsView onReadAll={refreshData} />}
          {screen === 'accessibility' && (
            <AccessibilityView settings={settings} onUpdate={updateSettings} />
          )}
          {screen === 'languages' && (
            <LanguagesView
              current={settings.language}
              onSelect={(code) => updateSettings({ language: code })}
            />
          )}
          {screen === 'profile' && (
            <ProfileView user={user} onUpdated={refreshData} onLogout={handleLogout} />
          )}
          {screen === 'admin' && <AdminConsoleView />}
        </main>
      </div>

      {/* Floating Voice Assistant Mic Button (Home & Payment screens) */}
      {(screen === 'home' || screen === 'send' || screen === 'wallet' || screen === 'receive' || screen === 'history') && (
        <button
          type="button"
          onClick={() => setVoiceOpen(true)}
          aria-label="Open AI Voice Assistant"
          className="fixed bottom-20 lg:bottom-6 right-5 z-40 w-14 h-14 rounded-full bg-[#0b192c] dark:bg-sky-600 hover:bg-[#102a43] dark:hover:bg-sky-500 text-white shadow-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer hc-btn-primary"
        >
          <Mic className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Fixed Bottom Tab Bar (Compact h-14 <= 15% cap with top bar) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#0b192c]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center hc-surface"
        aria-label="Mobile navigation"
      >
        {[
          { id: 'home' as ScreenId, label: 'Home', icon: Home },
          { id: 'send' as ScreenId, label: 'Send', icon: Send },
          { id: 'scan_qr' as ScreenId, label: 'Scan', icon: ScanLine },
          { id: 'history' as ScreenId, label: 'History', icon: History },
          { id: 'profile' as ScreenId, label: 'Profile', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = screen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => go(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-medium cursor-pointer ${
                active ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* AI Voice Assistant Modal */}
      <VoiceAssistantModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        language={settings.language}
        captionsEnabled={Boolean(settings.voice_captions)}
        autoRead={Boolean(settings.voice_auto_read)}
        onLanguageChange={(code) => updateSettings({ language: code })}
        onNavigate={go}
        onStartSendDraft={startSendWithDraft}
      />
    </div>
  );
}
