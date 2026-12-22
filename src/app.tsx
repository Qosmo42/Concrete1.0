import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { APP_BASE, PASS_SERVICE_URL } from './config';
import { DEFAULT_SETTINGS, type Card, type Settings, type ToastKind, type ToastMessage } from './types';
import { AccountScreen } from './ui/AccountScreen';
import { AddCardSheet } from './ui/AddCardSheet';
import { CardView } from './ui/CardView';
import { Home } from './ui/Home';
import { Icon } from './ui/Icon';
import { LinkProfileScreen } from './ui/LinkProfileScreen';
import { LockScreen } from './ui/LockScreen';
import { PrivacyScreen } from './ui/PrivacyScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { SetupPinScreen } from './ui/SetupPinScreen';
import { Sheet } from './ui/Sheet';
import { Toast } from './ui/Toast';
import {
  type Account,
  type AccountBinding,
  type AccountSession,
  bindAccount,
  clearActiveAccount,
  clearSession,
  deleteAccountWithPassword,
  findBindingByAccount,
  getAccountsUrl,
  getActiveBinding,
  loginAccount,
  logoutAccount,
  readSession,
  registerAccount,
  removeBindingForAccount,
  saveSession,
  setActiveAccountId,
  unboundProfiles
} from './lib/accounts';
import { mergeCards, parseBackup, serializeBackup } from './lib/backup';
import { getDefaultCard, makeDemoCards, nextFavoriteOrder } from './lib/cards';
import {
  changePin,
  clearAllData,
  createUser,
  isLockOnBackground,
  lockApp,
  setLockOnBackground,
  type VaultData
} from './lib/lock';
import { requestSignedPass } from './lib/pkpass';
import { haptic, initDeepLinks, isNative, pinWidget, platformName, syncQuickAccess } from './lib/platform';
import { buildQuickAccessPayload } from './lib/nativeSync';
import { getStatsConsent, setStatsConsent, statsAvailable, trackStat } from './lib/stats';
import {
  getLockState,
  listProfiles,
  saveVault,
  type ProfileMeta
} from './lib/vault';

type Phase = 'account' | 'link' | 'setup' | 'locked' | 'unlocked' | 'corrupt';

interface PendingAuth {
  account: Account;
  session: AccountSession;
  profiles: ProfileMeta[];
}

type ParsedRoute =
  | { name: 'home' }
  | { name: 'add' }
  | { name: 'settings' }
  | { name: 'fav' }
  | { name: 'privacy' }
  | { name: 'card'; id: string };

function normalizeRoute(path: string): string {
  let p = path || '/';
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

function readHashPath(): string {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return '/';
  const queryIndex = raw.indexOf('?');
  return normalizeRoute(queryIndex >= 0 ? raw.slice(0, queryIndex) : raw);
}

function parseRoute(path: string): ParsedRoute {
  if (path === '/add') return { name: 'add' };
  if (path === '/settings') return { name: 'settings' };
  if (path === '/fav') return { name: 'fav' };
  if (path === '/privacy') return { name: 'privacy' };
  if (path.startsWith('/c/')) {
    try {
      const id = decodeURIComponent(path.slice(3));
      if (id) return { name: 'card', id };
    } catch {
      /* некорректный id — покажем главную */
    }
  }
  return { name: 'home' };
}

function resolveStartup(): { binding: AccountBinding | null; phase: Phase } {
  const binding = getActiveBinding();
  if (!binding) return { binding: null, phase: 'account' };
  const exists = listProfiles().some((p) => p.id === binding.profileId);
  const state = exists ? getLockState(binding.profileId) : 'new';
  if (state === 'new') {
    removeBindingForAccount(binding.accountId);
    clearActiveAccount();
    return { binding: null, phase: 'account' };
  }
  if (state === 'corrupt') return { binding, phase: 'corrupt' };
  return { binding, phase: 'locked' };
}

export function App() {
  const [startup] = useState(() => resolveStartup());
  const [binding, setBinding] = useState<AccountBinding | null>(startup.binding);
  const [phase, setPhase] = useState<Phase>(startup.phase);
  const [pending, setPending] = useState<PendingAuth | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS });
  const [passUrl, setPassUrl] = useState<string>(PASS_SERVICE_URL);
  const [passToken, setPassToken] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [lockOnBg, setLockOnBg] = useState<boolean>(() =>
    startup.binding ? isLockOnBackground(startup.binding.profileId) : true
  );
  const [statsConsent, setStatsConsentState] = useState<boolean>(() => getStatsConsent());
  const [route, setRoute] = useState<string>(() => readHashPath());
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Card | null>(null);
  const [prefillName, setPrefillName] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [dialog, setDialog] = useState<{ title: string; text: string } | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);

  const toastTimer = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const unlocked = phase === 'unlocked';
  const profileId = binding?.profileId ?? null;

  const showToast = useCallback((text: string, kind: ToastKind = 'info') => {
    setToast({ id: Date.now(), text, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const navigate = useCallback((path: string, opts?: { replace?: boolean }) => {
    const next = normalizeRoute(path);
    const target = `#${next}`;
    if (opts?.replace) {
      if (window.location.hash !== target) window.history.replaceState(null, '', target);
    } else if (window.location.hash !== target) {
      window.history.pushState(null, '', target);
    }
    setRoute(next);
  }, []);

  const applyVault = useCallback((data: VaultData) => {
    setCards(data.cards);
    setSettings(data.settings);
    setPassUrl(data.passUrl || PASS_SERVICE_URL);
    setPassToken(data.passToken);
    setCollapsed(data.collapsed);
    setEditing(null);
    setPrefillName(undefined);
    setDialog(null);
    setToast(null);
    setQuery('');
    setPhase('unlocked');
  }, []);

  const lockNow = useCallback(() => {
    if (phase !== 'unlocked') return;
    lockApp();
    setCards([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setPassUrl(PASS_SERVICE_URL);
    setPassToken('');
    setCollapsed([]);
    setEditing(null);
    setPrefillName(undefined);
    setDialog(null);
    setToast(null);
    setQuery('');
    setPhase('locked');
  }, [phase]);

  const handleWipeAll = useCallback(async () => {
    await clearAllData();
    window.location.replace(APP_BASE);
  }, []);

  /* Сохранение зашифрованного хранилища при любом изменении данных */
  useEffect(() => {
    if (phase !== 'unlocked' || !profileId) return;
    void saveVault(
      {
        version: 1,
        cards,
        settings,
        passUrl: passUrl.trim() || PASS_SERVICE_URL,
        passToken,
        collapsed
      },
      profileId
    ).catch((e) => {
      console.warn('Не удалось сохранить данные', e);
    });
  }, [phase, profileId, cards, settings, passUrl, passToken, collapsed]);

  /* Тема */
  useEffect(() => {
    const apply = () => {
      const resolved =
        settings.theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : settings.theme;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', resolved === 'dark' ? '#0b0b0d' : '#f2f2f7');
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route]);

  /* История браузера (hash-роутинг) / нативные deep links */
  useEffect(() => {
    const sync = () => {
      setRoute(readHashPath());
      setEditing(null);
      setPrefillName(undefined);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    const disposeDeepLinks = initDeepLinks((path) => {
      setEditing(null);
      setPrefillName(undefined);
      navigate(path, { replace: true });
    });
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
      disposeDeepLinks();
    };
  }, [navigate]);

  /* Редирект /fav на карту по умолчанию */
  useEffect(() => {
    if (!unlocked || route !== '/fav') return;
    const def = getDefaultCard(cards, settingsRef.current);
    if (def) navigate(`/c/${encodeURIComponent(def.id)}`, { replace: true });
    else navigate('/', { replace: true });
  }, [unlocked, route, cards, navigate]);

  /* Автоблокировка при возврате в приложение после долгой паузы */
  useEffect(() => {
    if (!unlocked || !lockOnBg) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= 60_000) {
        hiddenAt = 0;
        lockNow();
      } else {
        hiddenAt = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [unlocked, lockOnBg, lockNow]);

  /* Синхронизация быстрого доступа с нативной оболочкой */
  useEffect(() => {
    if (!unlocked || !isNative()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      buildQuickAccessPayload(cards, settings)
        .then((payload) => {
          if (!cancelled) return syncQuickAccess(payload);
          return undefined;
        })
        .catch((e) => console.warn('Не удалось синхронизировать быстрый доступ', e));
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cards, settings, unlocked]);

  /* ---------- Действия с картами ---------- */

  const openCard = (card: Card) => {
    const now = Date.now();
    const updated: Card = { ...card, lastUsedAt: now, useCount: (card.useCount ?? 0) + 1 };
    setCards((prev) => prev.map((c) => (c.id === card.id ? updated : c)));
    void haptic(settingsRef.current.haptics, 'light');
    navigate(`/c/${encodeURIComponent(card.id)}`);
  };

  const toggleFavorite = (card: Card) => {
    const nextFavorite = !card.favorite;
    const current = cards;
    const order = nextFavorite
      ? nextFavoriteOrder(current.filter((c) => c.id !== card.id))
      : 0;
    const updated: Card = {
      ...card,
      favorite: nextFavorite,
      favoriteOrder: order,
      updatedAt: Date.now()
    };
    setCards((prev) => prev.map((c) => (c.id === card.id ? updated : c)));
    void haptic(settingsRef.current.haptics, 'light');
    showToast(nextFavorite ? `«${card.name}» в избранном` : `«${card.name}» убрана из избранного`);
  };

  const handleSave = async (card: Card) => {
    const isEdit = cards.some((c) => c.id === card.id);
    setCards((prev) =>
      prev.some((c) => c.id === card.id) ? prev.map((c) => (c.id === card.id ? card : c)) : [...prev, card]
    );
    setEditing(null);
    setPrefillName(undefined);
    if (route === '/add') {
      navigate(`/c/${encodeURIComponent(card.id)}`, { replace: true });
    }
    showToast(isEdit ? 'Карта обновлена' : 'Карта добавлена', 'success');
    if (!isEdit) trackStat('card_added');
  };

  const handleDelete = async (card: Card) => {
    setCards((prev) => prev.filter((c) => c.id !== card.id));
    setSettings((prev) => {
      const next: Settings = { ...prev, homeCardIds: prev.homeCardIds.filter((id) => id !== card.id) };
      if (prev.defaultCardId === card.id) next.defaultCardId = undefined;
      return next;
    });
    navigate('/', { replace: true });
    showToast('Карта удалена');
    trackStat('card_removed');
  };

  const openAdd = (prefill?: string) => {
    setEditing(null);
    setPrefillName(prefill);
    navigate('/add');
  };

  const closeAdd = () => {
    setPrefillName(undefined);
    if (route === '/add') navigate('/', { replace: true });
  };

  const handleAddDemo = async () => {
    const demo = makeDemoCards();
    setCards((prev) => [...prev, ...demo]);
    showToast('Демо-карты добавлены');
  };

  const handleExport = () => {
    const text = serializeBackup(cards, settings);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kartochki-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast('Резервная копия сохранена', 'success');
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseBackup(text);
      const merged = mergeCards(cards, parsed.cards);
      setCards(merged);
      if (parsed.settings) {
        setSettings((prev) => {
          const next: Settings = { ...prev, ...parsed.settings };
          if (next.defaultCardId && !merged.some((c) => c.id === next.defaultCardId)) {
            next.defaultCardId = undefined;
          }
          return next;
        });
      }
      showToast(`Импортировано: ${parsed.cards.length}`, 'success');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Неизвестная ошибка';
      setDialog({ title: 'Не удалось импортировать', text: message });
    }
  };

  const toggleCollapsed = useCallback((id: string) => {
    setCollapsed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const openSettings = () => navigate('/settings');

  const handlePassUrlChange = (url: string) => {
    setPassUrl(url);
  };

  const handlePassTokenChange = (token: string) => {
    setPassToken(token);
  };

  const currentVault = useCallback(
    (): VaultData => ({
      version: 1,
      cards,
      settings,
      passUrl: passUrl.trim() || PASS_SERVICE_URL,
      passToken,
      collapsed
    }),
    [cards, settings, passUrl, passToken, collapsed]
  );

  const resetUnlockedState = useCallback(() => {
    setCards([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setPassUrl(PASS_SERVICE_URL);
    setPassToken('');
    setCollapsed([]);
    setEditing(null);
    setPrefillName(undefined);
    setDialog(null);
    setToast(null);
    setQuery('');
  }, []);

  const activateBinding = (next: AccountBinding) => {
    setActiveAccountId(next.accountId);
    setBinding(next);
    setPending(null);
    setLockOnBg(isLockOnBackground(next.profileId));
    const state = getLockState(next.profileId);
    setPhase(state === 'corrupt' ? 'corrupt' : 'locked');
  };

  const afterAuth = (account: Account, session: AccountSession) => {
    saveSession(session);
    const existing = findBindingByAccount(account.id);
    if (existing) {
      const state = getLockState(existing.profileId);
      if (state === 'locked' || state === 'legacy' || state === 'corrupt') {
        activateBinding(existing);
        return;
      }
      removeBindingForAccount(account.id);
    }
    const available = unboundProfiles().filter((profile) => getLockState(profile.id) !== 'new');
    if (available.length === 0) {
      setPending({ account, session, profiles: [] });
      setPhase('setup');
      return;
    }
    if (available.length === 1) {
      activateBinding(bindAccount(account, available[0].id));
      return;
    }
    setPending({ account, session, profiles: available });
    setPhase('link');
  };

  const handleLogin = async (username: string, password: string) => {
    const result = await loginAccount(username, password);
    afterAuth(result.account, result.session);
  };

  const handleRegister = async (username: string, password: string) => {
    const result = await registerAccount(username, password);
    afterAuth(result.account, result.session);
  };

  const handlePickProfile = (targetId: string) => {
    if (!pending) return;
    const profile = pending.profiles.find((item) => item.id === targetId);
    if (!profile) return;
    activateBinding(bindAccount(pending.account, profile.id));
  };

  const handleCreateNew = () => {
    if (!pending) return;
    setPhase('setup');
  };

  const handleSetup = async (pin: string) => {
    if (!pending) throw new Error('Сессия входа истекла. Войдите в аккаунт снова.');
    const result = await createUser(pending.account.username, pin, true);
    const next = bindAccount(pending.account, result.profile.id);
    setActiveAccountId(next.accountId);
    setBinding(next);
    setPending(null);
    setLockOnBg(isLockOnBackground(next.profileId));
    applyVault(result.data);
    trackStat('profile_created');
    trackStat('app_open');
  };

  const handleUnlock = (data: VaultData) => {
    if (!binding) return;
    applyVault(data);
    setLockOnBg(isLockOnBackground(binding.profileId));
    trackStat('app_open');
  };

  const leaveAccount = useCallback(
    async (saveCurrent: boolean) => {
      if (saveCurrent && phase === 'unlocked' && profileId) {
        try {
          await saveVault(currentVault(), profileId);
        } catch (e) {
          console.warn('Не удалось сохранить данные перед выходом из аккаунта', e);
        }
      }
      const session = readSession();
      if (session) void logoutAccount(session).catch(() => undefined);
      clearSession();
      clearActiveAccount();
      lockApp();
      resetUnlockedState();
      setBinding(null);
      setPending(null);
      setLockOnBg(true);
      setPhase('account');
      navigate('/', { replace: true });
    },
    [phase, profileId, currentVault, resetUnlockedState, navigate]
  );

  const handleSwitchAccount = () => {
    void leaveAccount(false);
  };

  const handleLogout = () => leaveAccount(true);

  const handleDeleteAccount = async (password: string) => {
    if (!binding) throw new Error('Нет активного аккаунта.');
    await deleteAccountWithPassword(binding.username, password);
    await clearAllData();
    window.location.replace(APP_BASE);
  };

  const handleChangePin = async (currentPin: string, newPin: string) => {
    if (!binding) throw new Error('Нет активного аккаунта.');
    await changePin(currentPin, newPin, binding.profileId);
    trackStat('pin_changed');
  };

  const handleLockOnBackgroundChange = (enabled: boolean) => {
    if (!binding) return;
    setLockOnBackground(enabled, binding.profileId);
    setLockOnBg(enabled);
  };

  const handleStatsConsentChange = (enabled: boolean) => {
    setStatsConsent(enabled);
    setStatsConsentState(enabled);
    if (enabled) trackStat('app_open');
  };

  const handlePinWidget = async () => {
    const ok = await pinWidget();
    showToast(ok ? 'Виджет закрепляется на рабочем столе' : 'Не удалось закрепить виджет', ok ? 'success' : 'error');
  };

  const handleAddToWallet = async (card: Card) => {
    if (walletBusy) return;
    setWalletBusy(true);
    try {
      const { blob, filename } = await requestSignedPass(card, passUrl, passToken);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      showToast('Файл .pkpass сохранён', 'success');
      const isIos = platformName() === 'ios' || /iPhone|iPad|iPod/i.test(navigator.userAgent);
      setDialog({
        title: 'Файл .pkpass готов',
        text: isIos
          ? `Сохранён файл ${filename}. Откройте его на iPhone — iOS предложит добавить карту в Wallet. Если Safari открыл файл сразу, подтвердите добавление.`
          : `Сохранён файл ${filename}.\n\nПередайте его на iPhone (например, через AirDrop или «Файлы») и откройте — iOS предложит добавить карту в Wallet.`
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Не удалось подготовить .pkpass';
      setDialog({ title: 'Не удалось добавить в Apple Wallet', text: message });
    } finally {
      setWalletBusy(false);
    }
  };

  const parsedRoute = parseRoute(route);

  /* Политику можно открыть до разблокировки */
  if (phase !== 'unlocked' && parsedRoute.name === 'privacy') {
    return <PrivacyScreen onBack={() => navigate('/', { replace: true })} />;
  }

  if (phase === 'account') {
    return (
      <AccountScreen
        onLogin={handleLogin}
        onRegister={handleRegister}
        onOpenPrivacy={() => navigate('/privacy')}
      />
    );
  }

  if (phase === 'link' && pending) {
    return (
      <LinkProfileScreen
        username={pending.account.username}
        profiles={pending.profiles}
        onPick={handlePickProfile}
        onCreateNew={handleCreateNew}
        onLogout={() => void leaveAccount(false)}
        onOpenPrivacy={() => navigate('/privacy')}
      />
    );
  }

  if (phase === 'setup') {
    return (
      <SetupPinScreen
        accountName={pending?.account.username ?? binding?.username ?? ''}
        onSetup={handleSetup}
        onLogout={() => void leaveAccount(false)}
        onOpenPrivacy={() => navigate('/privacy')}
      />
    );
  }

  if (phase === 'corrupt') {
    return <CorruptScreen onReset={() => void handleWipeAll()} onOpenPrivacy={() => navigate('/privacy')} />;
  }

  if (phase === 'locked') {
    if (!binding) {
      return (
        <AccountScreen
          onLogin={handleLogin}
          onRegister={handleRegister}
          onOpenPrivacy={() => navigate('/privacy')}
        />
      );
    }
    return (
      <LockScreen
        profileId={binding.profileId}
        accountName={binding.username}
        onUnlock={handleUnlock}
        onSwitchAccount={handleSwitchAccount}
        onOpenPrivacy={() => navigate('/privacy')}
      />
    );
  }

  let content;
  if (parsedRoute.name === 'fav' || parsedRoute.name === 'add') {
    content = <BootScreen />;
  } else if (parsedRoute.name === 'privacy') {
    content = <PrivacyScreen onBack={() => navigate('/settings', { replace: true })} />;
  } else if (parsedRoute.name === 'settings') {
    content = (
      <SettingsScreen
        settings={settings}
        cards={cards}
        passUrl={passUrl}
        passToken={passToken}
        onPassUrlChange={handlePassUrlChange}
        onPassTokenChange={handlePassTokenChange}
        onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        onBack={() => navigate('/', { replace: true })}
        onExport={handleExport}
        onImport={(file) => void handleImport(file)}
        onPinWidget={platformName() === 'android' ? () => void handlePinWidget() : undefined}
        onAddDemo={import.meta.env.DEV ? () => void handleAddDemo() : undefined}
        lockOnBackground={lockOnBg}
        onChangePin={handleChangePin}
        onLockOnBackgroundChange={handleLockOnBackgroundChange}
        onLockNow={lockNow}
        onWipeAll={handleWipeAll}
        statsAvailable={statsAvailable()}
        statsConsent={statsConsent}
        onStatsConsentChange={handleStatsConsentChange}
        onOpenPrivacy={() => navigate('/privacy')}
        onToast={showToast}
        accountUsername={binding?.username ?? ''}
        accountsUrl={getAccountsUrl()}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteAccount}
      />
    );
  } else if (parsedRoute.name === 'card') {
    const card = cards.find((c) => c.id === parsedRoute.id);
    if (card) {
      content = (
        <CardView
          key={card.id}
          card={card}
          settings={settings}
          onBack={() => navigate('/', { replace: true })}
          onToggleFavorite={toggleFavorite}
          onEdit={(c) => setEditing(c)}
          onDelete={(c) => void handleDelete(c)}
          onToast={showToast}
          onAddToWallet={(c) => void handleAddToWallet(c)}
          walletBusy={walletBusy}
        />
      );
    } else {
      content = (
        <div class="not-found">
          <div class="not-found-icon" aria-hidden="true">
            <Icon name="info" size={28} />
          </div>
          <h1>Карта не найдена</h1>
          <p>Возможно, она была удалена или ссылка устарела.</p>
          <button type="button" class="btn btn-primary" onClick={() => navigate('/', { replace: true })}>
            На главную
          </button>
        </div>
      );
    }
  } else {
    content = (
      <Home
        cards={cards}
        settings={settings}
        query={query}
        collapsed={collapsed}
        onQuery={setQuery}
        onToggleCollapsed={toggleCollapsed}
        onOpenCard={openCard}
        onToggleFavorite={toggleFavorite}
        onAdd={openAdd}
        onOpenSettings={openSettings}
        onAddDemo={import.meta.env.DEV ? () => void handleAddDemo() : undefined}
      />
    );
  }

  /* Add-route: рендерим главную под шитом, чтобы фон не мигал */
  if (parsedRoute.name === 'add') {
    content = (
      <Home
        cards={cards}
        settings={settings}
        query=""
        collapsed={collapsed}
        onQuery={setQuery}
        onToggleCollapsed={toggleCollapsed}
        onOpenCard={openCard}
        onToggleFavorite={toggleFavorite}
        onAdd={openAdd}
        onOpenSettings={openSettings}
      />
    );
  }

  return (
    <div class="app-shell">
      {content}

      {editing && (
        <AddCardSheet
          key={editing.id}
          initial={editing}
          existingCards={cards}
          onClose={() => setEditing(null)}
          onSave={handleSave}
          onToast={showToast}
        />
      )}
      {!editing && parsedRoute.name === 'add' && route === '/add' && (
        <AddCardSheet
          key={`add-${prefillName ?? ''}`}
          prefillName={prefillName}
          existingCards={cards}
          onClose={closeAdd}
          onSave={handleSave}
          onToast={showToast}
        />
      )}

      {dialog && (
        <Sheet title={dialog.title} onClose={() => setDialog(null)}>
          <p class="sheet-text preline">{dialog.text}</p>
          <div class="sheet-actions">
            <button type="button" class="btn btn-primary" onClick={() => setDialog(null)}>
              Понятно
            </button>
          </div>
        </Sheet>
      )}

      <Toast message={toast} />
    </div>
  );
}

function CorruptScreen({ onReset, onOpenPrivacy }: { onReset: () => void; onOpenPrivacy: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <div class="lock-screen">
      <div class="lock-card" role="main" aria-labelledby="corrupt-title">
        <div class="lock-icon" aria-hidden="true">
          <Icon name="info" size={34} />
        </div>
        <h1 id="corrupt-title">Хранилище повреждено</h1>
        <p class="lock-sub">
          Не удалось прочитать зашифрованные данные или параметры PIN-кода. Восстановить их нельзя —
          можно стереть данные на этом устройстве и начать заново.
        </p>
        {!armed ? (
          <button type="button" class="btn btn-danger lock-submit" onClick={() => setArmed(true)}>
            Стереть данные
          </button>
        ) : (
          <div class="lock-reset">
            <p class="lock-reset-text">
              Все карты, настройки и ключи на этом устройстве будут удалены без возможности
              восстановления.
            </p>
            <div class="lock-reset-actions">
              <button type="button" class="btn btn-danger btn-small" onClick={onReset}>
                Стереть всё
              </button>
              <button type="button" class="btn btn-secondary btn-small" onClick={() => setArmed(false)}>
                Отмена
              </button>
            </div>
          </div>
        )}
        <button type="button" class="link-btn lock-reset-link" onClick={onOpenPrivacy}>
          Политика конфиденциальности
        </button>
      </div>
    </div>
  );
}

function BootScreen() {
  return (
    <div class="boot" role="status" aria-live="polite">
      <div class="boot-logo" aria-hidden="true">
        К
      </div>
      <div class="boot-text">Загружаем карты…</div>
    </div>
  );
}
