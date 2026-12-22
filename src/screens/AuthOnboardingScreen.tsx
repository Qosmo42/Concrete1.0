import React, { useCallback, useEffect, useState } from 'react';
import { WisteriaCanopyBg } from '../components/WisteriaCanopyBg';
import { useLifeOS } from '../context/LifeOSContext';
import { CURRENCY_META } from '../data/initialData';
import {
  acquireAuthLock,
  classifySupabaseAuthError,
  getRemainingCooldownSeconds,
  isValidEmail,
  normalizeEmail,
  releaseAuthLock,
} from '../lib/authEmailGuard';
import { supabase } from '../supabaseClient.js';
import { CurrencyCode } from '../types';

type AuthTab = 'login' | 'signup' | 'forgot' | 'onboarding';

const INPUT_CLASS =
  'w-full px-4 py-3 rounded-xl bg-[rgba(255,250,242,0.06)] border border-[rgba(245,239,226,0.18)] text-sm text-[#f5efe2] placeholder:text-[#f5efe2]/40 focus:outline-none focus:border-[#dcc8ff]/80 focus:ring-2 focus:ring-[#9c7be0]/35 transition-all';

const LABEL_CLASS =
  'block text-[11px] font-medium uppercase tracking-[0.14em] text-[#f5efe2]/70 mb-1.5';

const PRIMARY_BTN_CLASS =
  'w-full py-3.5 px-5 rounded-full bg-[#f5efe2] hover:bg-[#fffaf0] text-[#151510] font-semibold text-sm tracking-wide shadow-[0_8px_30px_-8px_rgba(220,200,255,0.45)] transition-all duration-300 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed flex items-center justify-center gap-2';

export interface AuthOnboardingScreenProps {
  /** When true, parent renders the shared WisteriaCanopyBg so it persists seamlessly into the post-login portal transition. */
  hideBackground?: boolean;
  externalSceneReady?: boolean;
  onDispersingChange?: (dispersing: boolean) => void;
  externalSoundEnabled?: boolean;
  onToggleSound?: () => void;
}

export function AuthOnboardingScreen({
  hideBackground = false,
  externalSceneReady,
  onDispersingChange,
  externalSoundEnabled,
  onToggleSound,
}: AuthOnboardingScreenProps = {}) {
  const {
    state,
    signIn,
    resetPassword,
    updatePassword,
    passwordRecoveryMode,
    clearRecoveryMode,
    completeOnboarding,
    setActiveRoute,
  } = useLifeOS();

  const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const queryEmail = initialParams?.get('email') || '';

  const [tab, setTab] = useState<AuthTab>(state.authInitialTab || 'login');

  // 3D canopy ambient state (falls back to internal state when standalone)
  const [internalSceneReady, setInternalSceneReady] = useState(false);
  const [internalCtaHover, setInternalCtaHover] = useState(false);
  const [internalSoundEnabled, setInternalSoundEnabled] = useState(false);

  const sceneReady = hideBackground ? (externalSceneReady ?? true) : internalSceneReady;
  const ctaHover = internalCtaHover;
  const soundEnabled = hideBackground ? (externalSoundEnabled ?? false) : internalSoundEnabled;

  const setDispersing = useCallback(
    (next: boolean) => {
      setInternalCtaHover(next);
      onDispersingChange?.(next);
    },
    [onDispersingChange]
  );

  const handleToggleSound = useCallback(() => {
    if (hideBackground && onToggleSound) onToggleSound();
    else setInternalSoundEnabled((s) => !s);
  }, [hideBackground, onToggleSound]);

  // Login state
  const [email, setEmail] = useState(queryEmail || state.profile.email || '');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Sign Up state
  const [firstName, setFirstName] = useState(state.profile.firstName || '');
  const [lastName, setLastName] = useState(state.profile.lastName || '');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPass, setSignupPass] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');
  const [showSignupPass, setShowSignupPass] = useState(false);

  // Forgot & Recovery state
  const [forgotEmail, setForgotEmail] = useState(state.profile.email || '');
  const [forgotSuccessMessage, setForgotSuccessMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [newRecoveryPass, setNewRecoveryPass] = useState('');
  const [confirmRecoveryPass, setConfirmRecoveryPass] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  // Feedback & Locking state
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupNotice, setSignupNotice] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Onboarding wizard state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [timezone, setTimezone] = useState(state.settings.timezone);
  const [currency, setCurrency] = useState<CurrencyCode>(state.settings.currency);
  const [focus, setFocus] = useState<'pro' | 'personal'>('pro');
  const [notifDaily, setNotifDaily] = useState(state.settings.notifications.dailyDigest);
  const [notifTasks, setNotifTasks] = useState(state.settings.notifications.taskReminders);
  const [notifBudgets, setNotifBudgets] = useState(state.settings.notifications.budgetAlerts);
  const [weeklySummary, setWeeklySummary] = useState(state.settings.notifications.weeklySummary);
  const [habitStreaks, setHabitStreaks] = useState(state.settings.notifications.habitStreaks);

  // Safety reveal in case WebGL is slow on first frame
  useEffect(() => {
    if (hideBackground) return;
    const t = window.setTimeout(() => setInternalSceneReady(true), 600);
    return () => window.clearTimeout(t);
  }, [hideBackground]);

  const syncResetCooldown = useCallback(() => {
    const cleanForgotEmail = normalizeEmail(forgotEmail || email);
    setResetCooldown(cleanForgotEmail ? getRemainingCooldownSeconds('reset', cleanForgotEmail) : 0);
  }, [forgotEmail, email]);

  useEffect(() => {
    syncResetCooldown();
  }, [syncResetCooldown, tab]);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setInterval(syncResetCooldown, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldown, syncResetCooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSignupNotice(null);
    setBannerMessage(null);

    const cleanedEmail = normalizeEmail(email);
    if (!isValidEmail(cleanedEmail)) {
      setLoginError('Please enter a valid email address.');
      return;
    }

    const lockKey = `login:${cleanedEmail}`;
    if (!acquireAuthLock(lockKey)) return;

    setAuthLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanedEmail,
        password,
      });

      if (error) {
        const classified = classifySupabaseAuthError(error, 'login');
        if (classified.category === 'email_not_confirmed') {
          setLoginError(
            'Your Supabase project still has "Confirm email" enabled. Turn it off in Supabase Dashboard → Authentication → Providers → Email to sign in without verification.'
          );
          return;
        }
        setLoginError(classified.message);
        return;
      }

      if (!data.session) {
        setLoginError('Unable to create a session. Please try signing in again.');
        return;
      }

      const meta = (data.user?.user_metadata || {}) as Record<string, string | undefined>;
      await signIn(
        data.user?.email || cleanedEmail,
        password,
        meta.first_name,
        meta.last_name,
        data.user?.id
      );
      setActiveRoute('overview');
      window.history.replaceState(null, '', '/');
    } finally {
      releaseAuthLock(lockKey);
      setAuthLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);
    setSignupNotice(null);
    setBannerMessage(null);

    const cleanedEmail = normalizeEmail(signupEmail);
    if (!isValidEmail(cleanedEmail)) {
      setSignupError('Please enter a valid email address.');
      return;
    }

    if (signupPass.length < 8) {
      setSignupError('Password must be at least 8 characters.');
      return;
    }

    if (signupPass !== signupConfirm) {
      setSignupError('Passwords do not match. Please re-enter.');
      return;
    }

    const lockKey = `signup:${cleanedEmail}`;
    if (!acquireAuthLock(lockKey)) return;

    setAuthLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanedEmail,
        password: signupPass,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
          },
        },
      });

      if (error) {
        const classified = classifySupabaseAuthError(error, 'signup');
        setSignupError(classified.message);
        return;
      }

      // Sign straight in when a session is returned immediately (no email verification)
      if (data.session) {
        await signIn(
          data.user?.email || cleanedEmail,
          signupPass,
          firstName.trim(),
          lastName.trim(),
          data.user?.id
        );
        setActiveRoute('overview');
        window.history.replaceState(null, '', '/');
        return;
      }

      // If no session returned, try immediate password sign-in (works if auto-confirm is on)
      const signInAttempt = await supabase.auth.signInWithPassword({
        email: cleanedEmail,
        password: signupPass,
      });

      if (signInAttempt.data?.session) {
        await signIn(
          signInAttempt.data.user?.email || cleanedEmail,
          signupPass,
          firstName.trim(),
          lastName.trim(),
          signInAttempt.data.user?.id
        );
        setActiveRoute('overview');
        window.history.replaceState(null, '', '/');
        return;
      }

      // Server-side Supabase setting still requires confirmation
      setEmail(cleanedEmail);
      setSignupNotice(
        'Account created. If sign-in is blocked, disable "Confirm email" in Supabase Dashboard → Authentication → Providers → Email.'
      );
      setTab('login');
    } finally {
      releaseAuthLock(lockKey);
      setAuthLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccessMessage(null);
    setBannerMessage(null);

    const targetEmail = normalizeEmail(forgotEmail || email);
    if (!isValidEmail(targetEmail)) {
      setForgotError('Please enter a valid email address.');
      return;
    }

    const remaining = getRemainingCooldownSeconds('reset', targetEmail);
    if (remaining > 0) {
      setResetCooldown(remaining);
      setForgotError(`Please wait ${remaining}s before requesting another password reset email.`);
      return;
    }

    setAuthLoading(true);
    try {
      const res = await resetPassword(targetEmail);
      syncResetCooldown();
      if (res.error) {
        setForgotError(res.error);
        return;
      }
      setForgotEmail(targetEmail);
      setEmail(targetEmail);
      setForgotSuccessMessage(
        `Password reset instructions sent to ${targetEmail}. Please check your inbox and spam folder.`
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRecoveryPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    if (newRecoveryPass.length < 8) {
      setRecoveryError('Password must be at least 8 characters.');
      return;
    }
    if (newRecoveryPass !== confirmRecoveryPass) {
      setRecoveryError('Passwords do not match. Please re-enter.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await updatePassword(newRecoveryPass);
      if (res.error) {
        setRecoveryError(res.error);
        return;
      }
      setNewRecoveryPass('');
      setConfirmRecoveryPass('');
      setActiveRoute('overview');
      window.history.replaceState(null, '', '/');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleFinishOnboarding = async () => {
    setAuthLoading(true);
    setBannerMessage(null);
    const res = await completeOnboarding(
      {
        timezone,
        currency,
        notifications: {
          ...state.settings.notifications,
          dailyDigest: notifDaily,
          taskReminders: notifTasks,
          budgetAlerts: notifBudgets,
          weeklySummary,
          habitStreaks,
        },
      },
      firstName,
      lastName
    );
    setAuthLoading(false);
    if (res.error) {
      setBannerMessage(res.error);
    }
  };

  const symbol = CURRENCY_META[currency]?.symbol || '₹';

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setBannerMessage(null);
    setLoginError(null);
    setSignupError(null);
    setForgotError(null);
    if (next !== 'login') {
      setSignupNotice(null);
    }
  };

  const ctaHoverHandlers = {
    onPointerEnter: () => setDispersing(true),
    onPointerLeave: () => setDispersing(false),
    onBlur: () => setDispersing(false),
  };

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden ${
        hideBackground ? 'bg-transparent' : 'bg-black'
      } text-[#f5efe2] font-['Manrope','Plus_Jakarta_Sans',sans-serif] antialiased`}
    >
      {/* 3D Hanging Wisteria Canopy (WebGL z-0) + Falling Petals (2D z-10) */}
      {!hideBackground && (
        <WisteriaCanopyBg
          dispersing={ctaHover}
          soundEnabled={soundEnabled}
          onReady={() => setInternalSceneReady(true)}
        />
      )}

      {/* Soft dark radial scrim behind center so text & inputs stay effortlessly legible */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[12]"
        style={{
          background:
            'radial-gradient(ellipse 48% 58% at 50% 52%, rgba(9,7,13,0.72) 0%, rgba(9,7,13,0.28) 55%, rgba(9,7,13,0.0) 100%)',
        }}
      />

      {/* Foreground UI Layer */}
      <div
        className={`relative z-20 min-h-screen flex flex-col justify-between transition-opacity duration-[1200ms] ease-out ${
          sceneReady ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Minimal Editorial Header */}
        <header className="w-full flex items-center justify-between px-5 sm:px-11 pt-5 sm:pt-7">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className="flex items-center gap-2.5 text-[#f5efe2] cursor-pointer group"
          >
            <span className="w-8 h-8 rounded-full border border-[#f5efe2]/35 bg-[rgba(245,239,226,0.08)] flex items-center justify-center transition-colors group-hover:bg-[#f5efe2] group-hover:text-[#151510]">
              <span className="material-symbols-outlined text-[17px]">bolt</span>
            </span>
            <span className="text-[20px] sm:text-[22px] font-medium tracking-[-0.02em]">LifeOS</span>
          </button>

          <nav aria-label="Authentication navigation" className="flex items-center gap-5 sm:gap-8">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`hidden sm:inline-block text-[12px] font-medium uppercase tracking-[0.16em] transition-opacity cursor-pointer ${
                tab === 'login' ? 'text-[#f5efe2]' : 'text-[#f5efe2]/65 hover:text-[#f5efe2]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('forgot')}
              className={`hidden sm:inline-block text-[12px] font-medium uppercase tracking-[0.16em] transition-opacity cursor-pointer ${
                tab === 'forgot' ? 'text-[#f5efe2]' : 'text-[#f5efe2]/65 hover:text-[#f5efe2]'
              }`}
            >
              Recovery
            </button>
            <button
              type="button"
              onClick={() => switchTab(tab === 'signup' ? 'login' : 'signup')}
              {...ctaHoverHandlers}
              className="h-10 sm:h-11 px-5 sm:px-6 rounded-full bg-[#f5efe2] text-[#151510] text-[12px] sm:text-[12.5px] font-semibold uppercase tracking-[0.14em] hover:-translate-y-[1px] hover:bg-white transition-all cursor-pointer"
            >
              {tab === 'signup' ? 'Sign In' : 'Create Account'}
            </button>
          </nav>
        </header>

        {/* Centered Open-Canopy Auth Stage */}
        <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
          {/* Editorial Heading above form */}
          <div className="text-center mb-6 sm:mb-7 max-w-xl">
            <h1 className="font-['Antonio','Plus_Jakarta_Sans',sans-serif] font-normal text-[48px] sm:text-[68px] leading-[0.95] tracking-[-0.012em] text-[#f5efe2]">
              {passwordRecoveryMode
                ? 'New passcode.'
                : tab === 'login'
                ? 'Welcome back.'
                : tab === 'signup'
                ? 'Begin quietly.'
                : tab === 'forgot'
                ? 'Restore access.'
                : 'Make it yours.'}
            </h1>
            <p className="mt-2.5 text-xs sm:text-sm text-[#f5efe2]/72 tracking-[0.02em]">
              Calendar, tasks, finances, and habits — held in one calm workspace.
            </p>
          </div>

          {/* Translucent Dark Card */}
          <div className="w-full max-w-[436px] rounded-[26px] border border-[rgba(245,239,226,0.16)] bg-[rgba(14,11,18,0.82)] shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)] p-6 sm:p-7">
            {bannerMessage && (
              <div className="mb-5 p-3.5 rounded-xl bg-[#9c7be0]/20 border border-[#dcc8ff]/30 text-[#f5efe2] text-xs font-medium flex items-center justify-between gap-2">
                <span>{bannerMessage}</span>
                <button
                  type="button"
                  onClick={() => setBannerMessage(null)}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            )}

            {/* PASSWORD RECOVERY VIEW */}
            {passwordRecoveryMode ? (
              <div className="space-y-5">
                <p className="text-xs sm:text-sm text-[#f5efe2]/70 leading-relaxed">
                  Choose a strong new password (at least 8 characters) to secure your LifeOS account.
                </p>
                <form onSubmit={handleRecoveryPasswordSubmit} className="space-y-4">
                  <div>
                    <label className={LABEL_CLASS}>New Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newRecoveryPass}
                      onChange={(e) => setNewRecoveryPass(e.target.value)}
                      placeholder="At least 8 characters"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Confirm New Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmRecoveryPass}
                      onChange={(e) => setConfirmRecoveryPass(e.target.value)}
                      placeholder="Re-enter new password"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    {...ctaHoverHandlers}
                    className={PRIMARY_BTN_CLASS}
                  >
                    <span>{authLoading ? 'Updating password...' : 'Update Password & Continue'}</span>
                  </button>
                </form>
                {recoveryError && (
                  <p role="alert" className="text-xs font-medium text-[#ff9bb5] mt-2">
                    {recoveryError}
                  </p>
                )}
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      clearRecoveryMode();
                      setTab('login');
                    }}
                    className="text-xs font-semibold text-[#dcc8ff] hover:underline cursor-pointer"
                  >
                    ← Back to Login
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Compact Mode Switcher */}
                <div className="bg-[rgba(245,239,226,0.06)] p-1 rounded-full flex mb-6 border border-[rgba(245,239,226,0.1)]">
                  {(
                    [
                      { id: 'login', label: 'Login' },
                      { id: 'signup', label: 'Sign Up' },
                      { id: 'forgot', label: 'Forgot' },
                      { id: 'onboarding', label: 'Setup' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => switchTab(t.id)}
                      className={`flex-1 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] rounded-full transition-all cursor-pointer ${
                        tab === t.id
                          ? 'bg-[#f5efe2] text-[#151510]'
                          : 'text-[#f5efe2]/65 hover:text-[#f5efe2]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* 1. LOGIN (Direct Email + Password) */}
                {tab === 'login' && (
                  <div className="space-y-5">
                    {signupNotice && (
                      <div
                        role="status"
                        className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-300/30 text-amber-100 text-xs font-medium flex items-start gap-2"
                      >
                        <span className="material-symbols-outlined text-base text-amber-300 shrink-0">
                          info
                        </span>
                        <span>{signupNotice}</span>
                      </div>
                    )}

                    <form onSubmit={handleLogin} className="space-y-4">
                      <div>
                        <label className={LABEL_CLASS}>Email Address</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@company.com"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#f5efe2]/70">
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setForgotEmail(normalizeEmail(email));
                              setTab('forgot');
                            }}
                            className="text-[11px] font-medium text-[#dcc8ff] hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showPass ? 'text' : 'password'}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className={`${INPUT_CLASS} pr-14`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPass((v) => !v)}
                            className="absolute right-3.5 top-3 text-[#f5efe2]/55 hover:text-[#f5efe2] text-xs font-medium cursor-pointer"
                          >
                            {showPass ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>
                      <label className="flex items-center text-xs text-[#f5efe2]/72 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          defaultChecked
                          className="w-3.5 h-3.5 rounded accent-[#b08ff0] mr-2"
                        />
                        Remember me for 30 days
                      </label>
                      <button
                        type="submit"
                        disabled={authLoading}
                        {...ctaHoverHandlers}
                        className={PRIMARY_BTN_CLASS}
                      >
                        <span>{authLoading ? 'Signing in...' : 'Sign In to LifeOS'}</span>
                        <svg
                          viewBox="0 0 24 24"
                          className="w-4 h-4 stroke-current fill-none"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M4 12h16M14 6l6 6-6 6" />
                        </svg>
                      </button>
                    </form>

                    {loginError && (
                      <p role="alert" className="text-xs font-medium text-[#ff9bb5] leading-relaxed">
                        {loginError}
                      </p>
                    )}

                    <p className="text-center text-xs text-[#f5efe2]/65 pt-1">
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setTab('signup');
                          setLoginError(null);
                          setSignupNotice(null);
                        }}
                        className="font-semibold text-[#ffd8a8] hover:underline cursor-pointer"
                      >
                        Create one now
                      </button>
                    </p>
                  </div>
                )}

                {/* 2. SIGN UP (Direct, No Email Verification Step) */}
                {tab === 'signup' && (
                  <div className="space-y-5">
                    <form onSubmit={handleSignup} className="space-y-3.5">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLASS}>First Name</label>
                          <input
                            type="text"
                            required
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            placeholder="First name"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Last Name</label>
                          <input
                            type="text"
                            required
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            placeholder="Last name"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Work Email</label>
                        <input
                          type="email"
                          required
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          placeholder="name@company.com"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLASS}>Password</label>
                          <div className="relative">
                            <input
                              type={showSignupPass ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={signupPass}
                              onChange={(e) => setSignupPass(e.target.value)}
                              placeholder="8+ characters"
                              className={`${INPUT_CLASS} pr-12`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowSignupPass((v) => !v)}
                              className="absolute right-3 top-3 text-[#f5efe2]/50 hover:text-[#f5efe2] text-[11px] font-medium cursor-pointer"
                            >
                              {showSignupPass ? 'Hide' : 'Show'}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Confirm</label>
                          <input
                            type={showSignupPass ? 'text' : 'password'}
                            required
                            minLength={8}
                            value={signupConfirm}
                            onChange={(e) => setSignupConfirm(e.target.value)}
                            placeholder="Re-enter"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={authLoading}
                        {...ctaHoverHandlers}
                        className={`${PRIMARY_BTN_CLASS} mt-1`}
                      >
                        <span>{authLoading ? 'Creating account...' : 'Create Account'}</span>
                        <svg
                          viewBox="0 0 24 24"
                          className="w-4 h-4 stroke-current fill-none"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M4 12h16M14 6l6 6-6 6" />
                        </svg>
                      </button>
                    </form>
                    {signupError && (
                      <p role="alert" className="text-xs font-medium text-[#ff9bb5] leading-relaxed">
                        {signupError}
                      </p>
                    )}
                    <p className="text-center text-xs text-[#f5efe2]/65 pt-1">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setTab('login');
                          setSignupError(null);
                        }}
                        className="font-semibold text-[#ffd8a8] hover:underline cursor-pointer"
                      >
                        Sign in
                      </button>
                    </p>
                  </div>
                )}

                {/* 3. FORGOT PASSWORD */}
                {tab === 'forgot' && (
                  <div className="space-y-5">
                    <p className="text-xs sm:text-sm text-[#f5efe2]/72 leading-relaxed">
                      Enter your account email and we&apos;ll send you a secure link to reset your password.
                    </p>

                    {forgotSuccessMessage && (
                      <div
                        role="status"
                        className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-300/30 text-emerald-100 text-xs font-medium flex items-start gap-2"
                      >
                        <span className="material-symbols-outlined text-base text-emerald-300 shrink-0">
                          check_circle
                        </span>
                        <span>{forgotSuccessMessage}</span>
                      </div>
                    )}

                    <form onSubmit={handleForgot} className="space-y-4">
                      <div>
                        <label className={LABEL_CLASS}>Email Address</label>
                        <input
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="name@company.com"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={authLoading || resetCooldown > 0}
                        {...ctaHoverHandlers}
                        className={PRIMARY_BTN_CLASS}
                      >
                        <span>
                          {authLoading
                            ? 'Sending reset link...'
                            : resetCooldown > 0
                            ? `Resend reset link in ${resetCooldown}s`
                            : 'Send Reset Link'}
                        </span>
                      </button>
                    </form>

                    {forgotError && (
                      <p role="alert" className="text-xs font-medium text-[#ff9bb5]">
                        {forgotError}
                      </p>
                    )}

                    <div className="text-center pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotError(null);
                          setForgotSuccessMessage(null);
                          setTab('login');
                        }}
                        className="text-xs font-semibold text-[#dcc8ff] hover:underline cursor-pointer"
                      >
                        ← Back to Login
                      </button>
                    </div>
                  </div>
                )}

                {/* 4. 3-STEP ONBOARDING WIZARD */}
                {tab === 'onboarding' && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#dcc8ff]">
                        {step === 1
                          ? 'Step 1 of 3 · Preferences'
                          : step === 2
                          ? 'Step 2 of 3 · Alerts'
                          : 'Step 3 of 3 · Ready'}
                      </span>
                      <span className="text-[11px] text-[#f5efe2]/55">Setup</span>
                    </div>

                    {step === 1 && (
                      <div className="space-y-4">
                        <div>
                          <label className={LABEL_CLASS}>Default Timezone</label>
                          <select
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                            className={`${INPUT_CLASS} bg-[#1b1523]`}
                          >
                            <option>(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi</option>
                            <option>(GMT-08:00) Pacific Time (US &amp; Canada)</option>
                            <option>(GMT+00:00) Greenwich Mean Time</option>
                            <option>(GMT+01:00) Central European Time</option>
                          </select>
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Preferred Currency</label>
                          <select
                            value={currency}
                            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                            className={`${INPUT_CLASS} bg-[#1b1523]`}
                          >
                            <option value="INR">₹ Indian Rupee (INR)</option>
                            <option value="USD">$ US Dollar (USD)</option>
                            <option value="EUR">€ Euro (EUR)</option>
                            <option value="GBP">£ British Pound (GBP)</option>
                          </select>
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Primary Focus</label>
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => setFocus('pro')}
                              className={`p-3 rounded-xl flex items-center gap-2 border text-left cursor-pointer transition-all ${
                                focus === 'pro'
                                  ? 'border-[#dcc8ff]/60 bg-[#9c7be0]/25 text-[#f5efe2]'
                                  : 'border-[rgba(245,239,226,0.14)] text-[#f5efe2]/68 hover:text-[#f5efe2]'
                              }`}
                            >
                              <span className="material-symbols-outlined text-base text-[#dcc8ff]">work</span>
                              <span className="text-xs font-medium">Professional</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFocus('personal')}
                              className={`p-3 rounded-xl flex items-center gap-2 border text-left cursor-pointer transition-all ${
                                focus === 'personal'
                                  ? 'border-[#ffd8a8]/60 bg-[#f0a060]/20 text-[#f5efe2]'
                                  : 'border-[rgba(245,239,226,0.14)] text-[#f5efe2]/68 hover:text-[#f5efe2]'
                              }`}
                            >
                              <span className="material-symbols-outlined text-base text-[#ffd8a8]">
                                self_improvement
                              </span>
                              <span className="text-xs font-medium">Personal</span>
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          {...ctaHoverHandlers}
                          className={`${PRIMARY_BTN_CLASS} mt-1`}
                        >
                          <span>Next: Alerts &amp; Preferences →</span>
                        </button>
                      </div>
                    )}

                    {step === 2 && (
                      <div className="space-y-4">
                        <div className="space-y-3 bg-[rgba(245,239,226,0.05)] p-4 rounded-2xl border border-[rgba(245,239,226,0.12)]">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#dcc8ff] block">
                            Notification Channels
                          </span>
                          <label className="flex items-center justify-between text-xs text-[#f5efe2]/90 cursor-pointer">
                            <span>Desktop push notifications</span>
                            <input
                              type="checkbox"
                              checked={notifTasks}
                              onChange={(e) => setNotifTasks(e.target.checked)}
                              className="w-4 h-4 rounded accent-[#b08ff0]"
                            />
                          </label>
                          <label className="flex items-center justify-between text-xs text-[#f5efe2]/90 cursor-pointer">
                            <span>Daily Morning Briefing Email</span>
                            <input
                              type="checkbox"
                              checked={notifDaily}
                              onChange={(e) => setNotifDaily(e.target.checked)}
                              className="w-4 h-4 rounded accent-[#b08ff0]"
                            />
                          </label>
                          <label className="flex items-center justify-between text-xs text-[#f5efe2]/90 cursor-pointer">
                            <span>Financial budget limit alerts</span>
                            <input
                              type="checkbox"
                              checked={notifBudgets}
                              onChange={(e) => setNotifBudgets(e.target.checked)}
                              className="w-4 h-4 rounded accent-[#b08ff0]"
                            />
                          </label>
                        </div>

                        <div className="space-y-3 bg-[rgba(245,239,226,0.05)] p-4 rounded-2xl border border-[rgba(245,239,226,0.12)]">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#ffd8a8] block">
                            Tracking &amp; Digest Preferences
                          </span>
                          <label className="flex items-center justify-between text-xs text-[#f5efe2]/90 cursor-pointer">
                            <span>Weekly progress summary</span>
                            <input
                              type="checkbox"
                              checked={weeklySummary}
                              onChange={(e) => setWeeklySummary(e.target.checked)}
                              className="w-4 h-4 rounded accent-[#f0a060]"
                            />
                          </label>
                          <label className="flex items-center justify-between text-xs text-[#f5efe2]/90 cursor-pointer">
                            <span>Habit streak reminders</span>
                            <input
                              type="checkbox"
                              checked={habitStreaks}
                              onChange={(e) => setHabitStreaks(e.target.checked)}
                              className="w-4 h-4 rounded accent-[#f0a060]"
                            />
                          </label>
                        </div>

                        <div className="flex gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => setStep(1)}
                            className="w-1/3 py-3 px-4 rounded-full bg-[rgba(245,239,226,0.08)] border border-[rgba(245,239,226,0.16)] text-[#f5efe2] font-semibold text-xs transition-all cursor-pointer"
                          >
                            ← Back
                          </button>
                          <button
                            type="button"
                            onClick={() => setStep(3)}
                            {...ctaHoverHandlers}
                            className="w-2/3 py-3 px-4 rounded-full bg-[#f5efe2] hover:bg-white text-[#151510] font-semibold text-xs transition-all cursor-pointer"
                          >
                            Complete Setup →
                          </button>
                        </div>
                      </div>
                    )}

                    {step === 3 && (
                      <div className="space-y-5 text-center py-4">
                        <div className="w-14 h-14 bg-[#9c7be0]/25 border border-[#dcc8ff]/40 text-[#dcc8ff] rounded-full flex items-center justify-center mx-auto text-xl">
                          ✓
                        </div>
                        <div>
                          <h3 className="text-lg font-semibold text-[#f5efe2]">
                            You&apos;re all set{firstName ? `, ${firstName}` : ''}!
                          </h3>
                          <p className="text-xs text-[#f5efe2]/70 mt-2 leading-relaxed">
                            Your LifeOS workspace is ready with {currency} ({symbol}) and your customized preferences.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={authLoading}
                          onClick={handleFinishOnboarding}
                          {...ctaHoverHandlers}
                          className={PRIMARY_BTN_CLASS}
                        >
                          <span>{authLoading ? 'Opening...' : 'Launch LifeOS Command Center'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        {/* Bottom Corner Cue & Ambient Sound Toggle */}
        <footer className="w-full flex items-center justify-center sm:justify-end px-5 sm:px-11 pb-6 sm:pb-8">
          <div className="flex items-center gap-4 text-[11px] sm:text-[12px] font-medium uppercase tracking-[0.16em] text-[#f5efe2]/78">
            <span>Scroll to wander</span>
            <i className="block w-px h-5 bg-[#f5efe2]/40" aria-hidden="true" />
            <button
              type="button"
              onClick={handleToggleSound}
              aria-pressed={soundEnabled}
              aria-label="Ambient sound"
              className="w-7 h-7 flex items-center justify-center text-[#f5efe2] hover:opacity-75 transition-opacity cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 fill-none stroke-current"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z" />
                {soundEnabled ? (
                  <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
                ) : (
                  <path d="m16 10 4 4m0-4-4 4" />
                )}
              </svg>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
