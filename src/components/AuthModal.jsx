import { useEffect, useState } from 'react';
import {
  X,
  Mail,
  Lock,
  User,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Check,
  Circle,
  ShieldCheck,
  RotateCw,
} from 'lucide-react';
import SaarthiLogo from './SaarthiLogo';
import { authConfig, authLogin, authSendOtp, authSignup } from '../api/client';
import { useApp } from '../context/AppContext';
import { PEC_BRANCHES } from '../data/pecStudyData';

const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/i;

function isValidEmail(raw) {
  const email = (raw || '').trim().toLowerCase();
  if (email.length < 3 || email.length > 254 || email.includes('..')) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.')) {
    return false;
  }
  if (!domain || domain.startsWith('.') || domain.endsWith('.')) return false;
  return EMAIL_RE.test(email);
}

const PASSWORD_RULES = [
  { id: 'length', label: '8+ characters', test: (pw) => pw.length >= 8 },
  { id: 'upper', label: '1 uppercase (A–Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'lower', label: '1 lowercase (a–z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'number', label: '1 number (0–9)', test: (pw) => /\d/.test(pw) },
  {
    id: 'special',
    label: '1 special char (!@#$...)',
    test: (pw) => /[^A-Za-z0-9\s]/.test(pw),
  },
];

function getPasswordStrength(passedCount) {
  if (passedCount <= 1) return { label: 'Weak', color: 'bg-red-500', text: 'text-red-500' };
  if (passedCount === 2) return { label: 'Weak', color: 'bg-orange-500', text: 'text-orange-500' };
  if (passedCount === 3) return { label: 'Fair', color: 'bg-amber-500', text: 'text-amber-500' };
  if (passedCount === 4) return { label: 'Good', color: 'bg-lime-500', text: 'text-lime-600 dark:text-lime-400' };
  return { label: 'Strong', color: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' };
}

export default function AuthModal() {
  const {
    profile,
    authModalOpen,
    authModalMode,
    closeAuthModal,
    continueAsGuest,
    applyAuthenticatedUser,
  } = useApp();

  const [tab, setTab] = useState(authModalMode || 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [year, setYear] = useState(profile.year || '1st Year');
  const [branch, setBranch] = useState(
    PEC_BRANCHES.includes(profile.branch) ? profile.branch : 'CSE'
  );
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [otpEnabled, setOtpEnabled] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (authModalOpen) {
      setTab(authModalMode || 'login');
      setError('');
      setPassword('');
      setOtpStep(false);
      setOtpCode('');
      setOtpNotice('');
      setResendCooldown(0);
      setYear(profile.year || '1st Year');
      setBranch(PEC_BRANCHES.includes(profile.branch) ? profile.branch : 'CSE');
      authConfig()
        .then((cfg) => setOtpEnabled(Boolean(cfg?.otpEnabled)))
        .catch(() => setOtpEnabled(false));
    }
  }, [authModalOpen, authModalMode, profile.year, profile.branch]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!authModalOpen) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') closeAuthModal();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const passwordChecks = PASSWORD_RULES.map((rule) => ({
    ...rule,
    met: rule.test(password),
  }));
  const passedCount = passwordChecks.filter((r) => r.met).length;
  const strength = getPasswordStrength(passedCount);

  async function handleResendOtp() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || resendCooldown > 0 || resending) return;
    setError('');
    setResending(true);
    try {
      const res = await authSendOtp({ email: cleanEmail, name: name.trim() });
      setResendCooldown(res?.cooldownSeconds || 30);
      setOtpNotice(`New 6-digit code sent to ${cleanEmail}`);
    } catch (err) {
      setError(err?.message || 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (tab === 'signup' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (tab === 'signup') {
      const failing = passwordChecks.find((r) => !r.met);
      if (failing) {
        setError(
          `Please use a strong password (missing: ${failing.label.toLowerCase()}).`
        );
        return;
      }
      if (otpEnabled && !otpStep) {
        setSubmitting(true);
        try {
          const res = await authSendOtp({ email: cleanEmail, name: name.trim() });
          setOtpStep(true);
          setOtpCode('');
          setResendCooldown(res?.cooldownSeconds || 30);
          setOtpNotice(`We sent a 6-digit verification code to ${cleanEmail}`);
        } catch (err) {
          setError(err?.message || 'Unable to send verification code.');
        } finally {
          setSubmitting(false);
        }
        return;
      }
      if (otpEnabled && otpStep && !/^\d{6}$/.test(otpCode.trim())) {
        setError('Please enter the 6-digit verification code from your email.');
        return;
      }
    } else if (password.length < 1) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const data =
        tab === 'signup'
          ? await authSignup({
              name: name.trim(),
              email: cleanEmail,
              password,
              rollNo: rollNo.trim(),
              year,
              branch,
              otpCode: otpEnabled ? otpCode.trim() : '',
            })
          : await authLogin({ email: cleanEmail, password });

      if (data?.user) {
        applyAuthenticatedUser(data.user);
      } else {
        setError('Unexpected response from server. Please try again.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach authentication server.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_20px_50px_-15px_rgba(25,25,24,0.28)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <SaarthiLogo size="sm" />
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          <h2
            id="auth-modal-title"
            className="font-serif text-[23px] font-semibold tracking-tight text-[var(--text-primary)]"
          >
            {tab === 'login' ? 'Sign in to PEC-SAARTHI' : 'Create your account'}
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {tab === 'login'
              ? 'Sync your PEC profile across sessions with email & password.'
              : 'Save your profile securely with your PEC or personal email.'}
          </p>

          {/* Tabs */}
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
                setOtpStep(false);
                setOtpNotice('');
              }}
              className={`rounded-lg py-1.5 text-[12.5px] font-medium transition-colors ${
                tab === 'login'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setError('');
                setOtpStep(false);
                setOtpNotice('');
              }}
              className={`rounded-lg py-1.5 text-[12.5px] font-medium transition-colors ${
                tab === 'signup'
                  ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-[12.5px] text-red-700 dark:text-red-400">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
            {tab === 'signup' && otpEnabled && otpStep ? (
              <div className="space-y-3.5">
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{otpNotice || `We sent a 6-digit code to ${email.trim().toLowerCase()}`}</span>
                </div>

                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-center font-mono text-[22px] font-semibold tracking-[0.42em] text-[var(--text-primary)] placeholder-[var(--text-muted)]/40 outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="flex items-center justify-between text-[12px]">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep(false);
                      setOtpCode('');
                      setError('');
                    }}
                    className="inline-flex items-center gap-1 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Change email
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || resending}
                    onClick={handleResendOtp}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {tab === 'signup' && (
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter your name"
                        autoComplete="name"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pl-9 pr-3.5 text-[13.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setEmail((prev) => prev.trim().toLowerCase())}
                      placeholder="you@pec.edu.in"
                      autoComplete="email"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pl-9 pr-3.5 text-[13.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  {tab === 'signup' && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {otpEnabled
                        ? "We'll send a 6-digit verification code to this email"
                        : 'Email OTP activates automatically once mail provider is configured'}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        tab === 'signup' ? 'Create a strong password' : 'Enter your password'
                      }
                      autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pl-9 pr-3.5 text-[13.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  {tab === 'signup' && (
                    <div className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="grid flex-1 grid-cols-5 gap-1">
                          {PASSWORD_RULES.map((rule, idx) => (
                            <span
                              key={rule.id}
                              className={`h-1.5 rounded-full transition-colors ${
                                password.length > 0 && idx < passedCount
                                  ? strength.color
                                  : 'bg-[var(--border-subtle)]'
                              }`}
                            />
                          ))}
                        </div>
                        <span
                          className={`shrink-0 text-[10.5px] font-medium ${
                            password.length > 0 ? strength.text : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {password.length > 0 ? strength.label : 'Strength'}
                        </span>
                      </div>

                      <ul className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
                        {passwordChecks.map((rule) => (
                          <li
                            key={rule.id}
                            className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                              rule.met
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {rule.met ? (
                              <Check className="h-3 w-3 shrink-0" />
                            ) : (
                              <Circle className="h-2.5 w-2.5 shrink-0 opacity-60" />
                            )}
                            <span className="truncate">{rule.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {tab === 'signup' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                        Roll No.
                      </label>
                      <input
                        type="text"
                        value={rollNo}
                        onChange={(e) => setRollNo(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                        Year
                      </label>
                      <select
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      >
                        {YEARS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                        Branch
                      </label>
                      <select
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      >
                        {PEC_BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {tab === 'signup'
                    ? otpEnabled && !otpStep
                      ? 'Sending verification code...'
                      : 'Creating account...'
                    : 'Signing in...'}
                </>
              ) : (
                <>
                  {tab === 'signup'
                    ? otpEnabled
                      ? otpStep
                        ? 'Verify & Create Account'
                        : 'Send Verification Code'
                      : 'Create Account'
                    : 'Sign In'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            <span>or</span>
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>

          <button
            type="button"
            onClick={continueAsGuest}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            Continue as Guest
          </button>
        </div>
      </div>
    </div>
  );
}
