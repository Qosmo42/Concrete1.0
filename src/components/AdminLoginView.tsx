import { FormEvent, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { AuthSession, Language, NotificationKind } from '../shared/types';

interface AdminLoginViewProps {
  lang: Language;
  setupRequired: boolean;
  onSessionChange: (session: AuthSession) => void;
  onSetupComplete: () => void;
  notify: (kind: NotificationKind, title: string, message: string, hint?: string) => void;
}

export function AdminLoginView({
  lang,
  setupRequired,
  onSessionChange,
  onSetupComplete,
  notify,
}: AdminLoginViewProps) {
  const t = getTranslations(lang);
  const [username, setUsername] = useState('admin');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || username.trim().length < 3) {
      notify('validation', 'Invalid Username', 'Username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      notify('validation', 'Weak Password', 'Administrator password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      notify('validation', 'Password Mismatch', 'Password and confirmation do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.setupAdmin({
        username: username.trim(),
        fullName: fullName.trim() || 'Contest Administrator',
        password,
      });
      onSetupComplete();
      onSessionChange(res.session);
      notify(
        'success',
        'Administrator Account Claimed',
        'Only your account now has administrator access to STAR VISION 09.'
      );
    } catch (err) {
      notify(
        'error',
        'Setup Failed',
        err instanceof Error ? err.message : 'Unable to save administrator credentials.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      notify('validation', 'Password Required', 'Please enter your administrator password.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.login({
        mode: 'admin',
        username: username.trim(),
        password,
      });
      onSessionChange(res.session);
      setPassword('');
      notify('success', 'Administrator Signed In', 'Welcome to the STAR VISION 09 control panel.');
    } catch (err) {
      notify(
        'error',
        'Access Denied',
        err instanceof Error ? err.message : 'Invalid administrator credentials.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setBusy(false);
    }
  };

  if (setupRequired) {
    return (
      <div className="max-w-lg mx-auto py-10 space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex w-12 h-12 rounded-xl bg-[var(--sv-accent)]/15 border border-[var(--sv-accent)]/40 items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6 text-[var(--sv-accent)]" />
          </div>
          <h1 className="font-display text-3xl font-bold text-white">{t.admin.setupTitle}</h1>
          <p className="text-sm text-[var(--sv-muted)]">{t.admin.setupSub}</p>
        </div>

        <form onSubmit={handleSetup} className="sv-surface-festive rounded-2xl p-6 sm:p-8 space-y-4">
          <p className="text-xs text-[var(--sv-accent)] leading-relaxed">
            {lang === 'uk'
              ? 'Це одноразове налаштування. Після збереження пароля доступ до панелі адміністратора матимете лише ви.'
              : 'This is a one-time setup. Once claimed, this setup locks permanently and only your account can sign in as administrator.'}
          </p>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.admin.fullName}
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={lang === 'uk' ? 'Головний адміністратор' : 'Contest Organizer'}
              className="sv-input w-full rounded-xl px-4 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.admin.username}
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              className="sv-input w-full rounded-xl px-4 py-2.5 text-sm"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.admin.password}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="sv-input w-full rounded-xl px-4 py-2.5 text-sm"
              placeholder="Minimum 6 characters"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.admin.confirmPassword}
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="sv-input w-full rounded-xl px-4 py-2.5 text-sm"
              required
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="sv-btn-primary w-full rounded-xl py-3 text-sm font-semibold cursor-pointer mt-2"
          >
            {busy ? t.admin.saving : t.admin.setupBtn}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-10 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex w-12 h-12 rounded-xl bg-[var(--sv-accent)]/15 border border-[var(--sv-accent)]/40 items-center justify-center mx-auto">
          <Lock className="w-6 h-6 text-[var(--sv-accent)]" />
        </div>
        <h1 className="font-display text-3xl font-bold text-white">{t.admin.loginTitle}</h1>
        <p className="text-sm text-[var(--sv-muted)]">{t.admin.loginSub}</p>
      </div>

      <form onSubmit={handleLogin} className="sv-surface-festive rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="admin-user" className="block text-xs font-medium text-[var(--sv-muted)]">
            {t.admin.username}
          </label>
          <input
            id="admin-user"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            className="sv-input w-full rounded-xl px-4 py-3 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="admin-pass" className="block text-xs font-medium text-[var(--sv-muted)]">
            {t.admin.password}
          </label>
          <input
            id="admin-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="sv-input w-full rounded-xl px-4 py-3 text-sm"
            required
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="sv-btn-primary w-full rounded-xl py-3 text-sm font-semibold cursor-pointer"
        >
          {busy ? t.common.loading : t.admin.signInBtn}
        </button>
      </form>
    </div>
  );
}
