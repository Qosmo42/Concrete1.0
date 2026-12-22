import { useCallback, useRef, useState } from 'react';
import { LogOut, Menu, Palette, X } from 'lucide-react';
import { useFirebase } from './lib/FirebaseContext';
import { signInWithGoogle, signOutAccount } from './lib/firebase';
import { NotificationItem, NotificationKind } from './shared/types';
import { FestiveBackdrop } from './components/FestiveBackdrop';
import { Notifications } from './components/Notifications';
import { StarVisionLogo } from './components/StarVisionLogo';
import { AdminPanelView, AdminSection } from './components/minimal/AdminPanelView';
import { ChatsView } from './components/minimal/ChatsView';
import { ComplaintsView } from './components/minimal/ComplaintsView';
import { ContestsNewsView } from './components/minimal/ContestsNewsView';
import { LeaderboardView } from './components/minimal/LeaderboardView';
import { NavTab, OverviewView } from './components/minimal/OverviewView';
import { ThemeStudio } from './components/minimal/ThemeStudio';
import { VotingView } from './components/minimal/VotingView';

export default function App() {
  const { authReady, user, profile, isAdmin, config, newComplaintsCount, activeTheme } =
    useFirebase();
  const [tab, setTab] = useState<NavTab>('home');
  const [adminSection, setAdminSection] = useState<AdminSection>('users');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const seq = useRef(0);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((kind: NotificationKind, title: string, message: string) => {
    const id = `n_${Date.now()}_${seq.current++}`;
    setNotifications((prev) => [...prev.slice(-2), { id, kind, title, message }]);
    window.setTimeout(() => {
      setNotifications((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('success', 'Вхід виконано', 'Ваш акаунт успішно підключено.');
    } catch (err) {
      notify(
        'error',
        'Помилка входу',
        err instanceof Error ? err.message : 'Не вдалося увійти через Google.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    notify('info', 'Вихід', 'Ви вийшли з акаунта.');
  };

  const navigate = (next: NavTab) => {
    setTab(next);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAdminComplaints = () => {
    setAdminSection('complaints');
    navigate('admin');
  };

  const navLinks: Array<{ id: NavTab; label: string; dot?: boolean }> = [
    { id: 'home', label: 'Головна' },
    { id: 'contests', label: 'Конкурси та новини' },
    { id: 'chats', label: 'Чати' },
    { id: 'voting', label: 'Голосування' },
    { id: 'results', label: 'Результати' },
    { id: 'complaints', label: 'Скарги' },
    ...(isAdmin ? [{ id: 'admin' as NavTab, label: 'Адмін', dot: newComplaintsCount > 0 }] : []),
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <StarVisionLogo size="lg" />
          <p className="text-xs text-[var(--ink-muted)]">Завантаження...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <FestiveBackdrop theme={activeTheme} />

      {/* Strict 3-zone single-row header */}
      <header
        className="sticky top-0 z-40 backdrop-blur border-b border-[var(--border)]"
        style={{ backgroundColor: 'var(--header-bg)' }}
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="cursor-pointer whitespace-nowrap shrink-0 flex items-center"
          >
            <StarVisionLogo size="md" />
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-[13px] font-medium">
            {navLinks.map((link) => {
              const active = tab === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigate(link.id)}
                  className={`whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b-2 transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'text-[var(--ink)] border-[var(--accent)]'
                      : 'text-[var(--ink-muted)] border-transparent hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{link.label}</span>
                  {link.dot && (
                    <span className="font-tabular text-[11px] font-bold text-[var(--danger)]">
                      ({newComplaintsCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <div className="flex items-center gap-2.5">
                <div className="hidden sm:flex items-center gap-2 text-xs">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || ''}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full border border-[var(--border)] object-cover"
                    />
                  ) : null}
                  <span className="font-medium text-[var(--ink)] max-w-[120px] truncate">
                    {profile?.nickname || user.displayName || 'Акаунт'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] inline-flex items-center gap-1 px-2 py-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title="Вийти"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Вийти</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="min-btn-primary rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Увійти
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="lg:hidden p-1.5 text-[var(--ink)] cursor-pointer"
              aria-label="Меню"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="lg:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 space-y-1">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigate(link.id)}
                className={`block w-full text-left rounded-lg px-3 py-2 text-sm font-medium cursor-pointer ${
                  tab === link.id
                    ? 'bg-[var(--surface-muted)] text-[var(--ink)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {link.label}
                {link.dot ? ` (${newComplaintsCount})` : ''}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenu(false);
                setThemeDrawerOpen(true);
              }}
              className="w-full flex items-center gap-2 text-left rounded-lg px-3 py-2 text-sm font-medium text-[var(--accent)] cursor-pointer"
            >
              <Palette className="w-4 h-4" />
              Дизайн і кольори
            </button>
          </div>
        )}
      </header>

      <main
        className={`relative z-20 flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 ${
          activeTheme.festiveMode && activeTheme.lightsEnabled ? 'pt-10 sm:pt-11' : 'pt-6 sm:pt-8'
        }`}
      >
        {tab === 'home' && (
          <OverviewView
            onNavigate={navigate}
            onSignIn={handleSignIn}
            onOpenTheme={() => setThemeDrawerOpen(true)}
          />
        )}
        {tab === 'contests' && <ContestsNewsView notify={notify} />}
        {tab === 'chats' && <ChatsView onSignIn={handleSignIn} notify={notify} />}
        {tab === 'voting' && <VotingView onSignIn={handleSignIn} notify={notify} />}
        {tab === 'results' && <LeaderboardView />}
        {tab === 'complaints' && (
          <ComplaintsView
            onSignIn={handleSignIn}
            onOpenAdminComplaints={openAdminComplaints}
            notify={notify}
          />
        )}
        {tab === 'admin' && (
          <AdminPanelView
            initialSection={adminSection}
            onSignIn={handleSignIn}
            notify={notify}
          />
        )}
      </main>

      <footer className="relative z-20 border-t border-[var(--border)] bg-[var(--surface)] mt-auto">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--ink-muted)]">
          <div className="flex items-center gap-3">
            <StarVisionLogo size="sm" />
            <span>{config.footerText}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setThemeDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)] hover:text-[var(--accent)] cursor-pointer whitespace-nowrap"
            >
              <Palette className="w-3.5 h-3.5" />
              {activeTheme.festiveMode ? 'Різдвяний дизайн' : 'Дизайн і кольори'}
            </button>
            <button
              type="button"
              onClick={() => navigate('contests')}
              className="hover:text-[var(--ink)] cursor-pointer"
            >
              Новини
            </button>
            <button
              type="button"
              onClick={() => navigate('chats')}
              className="hover:text-[var(--ink)] cursor-pointer"
            >
              Чати
            </button>
            <button
              type="button"
              onClick={() => navigate('complaints')}
              className="hover:text-[var(--ink)] cursor-pointer"
            >
              Скарги
            </button>
          </div>
        </div>
      </footer>

      {/* Quick Theme & Christmas Mode Drawer */}
      {themeDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
          onClick={() => setThemeDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Оформлення та кольори"
        >
          <div
            className="w-full max-w-sm h-full bg-[var(--surface)] border-l border-[var(--border)] p-5 sm:p-6 overflow-y-auto min-scroll shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <ThemeStudio
              compact
              onClose={() => setThemeDrawerOpen(false)}
              notify={notify}
            />
          </div>
        </div>
      )}

      <Notifications items={notifications} onDismiss={dismissNotification} />
    </div>
  );
}
