import { useState, useEffect } from 'react';
import { ShieldCheck, Mic, Globe, ArrowRight, Eye, EyeOff, KeyRound, CheckCircle2, Lock } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { LANGUAGES, getTranslations } from '../i18n/translations';
import type { LanguageCode, UserProfile, UserSettings } from '../types';
import { Avatar } from './Avatar';

const HERO_IMG = '/src/assets/images/hero_accessible_pay_1797782812990.jpg';

const DEMO_USERS = [
  {
    name: 'Arjun Kumar',
    mobile: '9876543210',
    email: 'arjun@accessiblepay.demo',
    roleLabel: 'Student · ₹25,000',
    avatar: '/src/assets/images/avatar_arjun_1797782814423.jpg',
  },
  {
    name: 'Priya Sharma',
    mobile: '9123456780',
    email: 'priya@accessiblepay.demo',
    roleLabel: 'Receiver · ₹18,500',
    avatar: '/src/assets/images/avatar_priya_1797782815174.jpg',
  },
  {
    name: 'Ramesh Nair',
    mobile: '9988776655',
    email: 'ramesh@accessiblepay.demo',
    roleLabel: 'Senior User · ₹42,000',
    avatar: '/src/assets/images/avatar_ramesh_1797782814247.jpg',
  },
];

export function OnboardingAuth({
  initialLang,
  onLanguageChange,
  onAuthenticated,
}: {
  initialLang: LanguageCode;
  onLanguageChange: (code: LanguageCode) => void;
  onAuthenticated: (user: UserProfile, settings: UserSettings | null) => void;
}) {
  const [stage, setStage] = useState<'splash' | 'onboarding' | 'login' | 'register' | 'forgot'>('splash');
  const [slide, setSlide] = useState(0);
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Login state
  const [identifier, setIdentifier] = useState('9876543210');
  const [loginPassword, setLoginPassword] = useState('Demo@2026');

  // Register state
  const [fullName, setFullName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPin, setRegPin] = useState('');

  // Forgot PIN demo state
  const [fpMobile, setFpMobile] = useState('');
  const [fpPassword, setFpPassword] = useState('');
  const [fpNewPin, setFpNewPin] = useState('');

  const t = getTranslations(initialLang);

  useEffect(() => {
    if (stage === 'splash') {
      const timer = setTimeout(() => setStage('login'), 950);
      return () => clearTimeout(timer);
    }
  }, [stage]);

  const slides = [
    {
      title: 'Payments built for every ability and language',
      body: 'Use voice commands in Tamil, English, Hindi, and nine more Indian languages with clear captions, high contrast, and large touch controls.',
      icon: Globe,
    },
    {
      title: 'Explainable AI checks every transfer before PIN',
      body: 'See a transparent 0–100 risk score with feature-by-feature reasoning. High-risk patterns are blocked before money ever leaves your wallet.',
      icon: ShieldCheck,
    },
    {
      title: 'Two-step trust: Blue Tick sent, Green Tick confirmed',
      body: 'Sends record a Blue Tick instantly. When the receiver confirms receipt in their account, it turns into a verified Green Tick.',
      icon: Mic,
    },
  ];

  async function handleLogin(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const resp = await apiFetch<{ token: string; user: UserProfile; settings: UserSettings | null }>(
        '/api/auth/login',
        { method: 'POST', body: JSON.stringify({ identifier, password: loginPassword }) }
      );
      setAuthToken(resp.token);
      onAuthenticated(resp.user, resp.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoQuickLogin(mobile: string) {
    setIdentifier(mobile);
    setLoginPassword('Demo@2026');
    setError('');
    setLoading(true);
    try {
      const resp = await apiFetch<{ token: string; user: UserProfile; settings: UserSettings | null }>(
        '/api/auth/login',
        { method: 'POST', body: JSON.stringify({ identifier: mobile, password: 'Demo@2026' }) }
      );
      setAuthToken(resp.token);
      onAuthenticated(resp.user, resp.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const resp = await apiFetch<{ token: string; user: UserProfile; settings: UserSettings | null }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            mobile: regMobile,
            email: regEmail,
            password: regPassword,
            pin: regPin,
            language: initialLang,
          }),
        }
      );
      setAuthToken(resp.token);
      onAuthenticated(resp.user, resp.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const resp = await apiFetch<{ message: string }>('/api/auth/forgot-pin-demo', {
        method: 'POST',
        body: JSON.stringify({ mobile: fpMobile, password: fpPassword, newPin: fpNewPin }),
      });
      setInfo(resp.message || 'Demo PIN reset complete.');
      setFpPassword('');
      setFpNewPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset PIN.');
    } finally {
      setLoading(false);
    }
  }

  if (stage === 'splash') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#06101e] text-white px-6">
        <div className="animate-scale-in flex flex-col items-center text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center mb-6">
            <ShieldCheck className="w-9 h-9 text-sky-400" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">AccessiblePay AI</h1>
          <p className="text-slate-300 text-sm mt-2">Inclusive smart digital wallet &amp; explainable payment safety</p>
          <button
            type="button"
            onClick={() => setStage('onboarding')}
            className="mt-8 text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-4 cursor-pointer"
          >
            Skip to intro
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#f6f8fb] dark:bg-[#06101e]">
      {/* Left Brand / Hero Panel */}
      <div className="relative lg:col-span-6 bg-[#0b192c] text-white overflow-hidden flex flex-col justify-between p-8 lg:p-12 min-h-[280px] lg:min-h-screen">
        <img
          src={HERO_IMG}
          alt="Deep navy architectural glass planes representing secure inclusive digital finance"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06101e] via-[#0b192c]/70 to-[#0b192c]/50" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <span className="text-xl font-bold tracking-tight whitespace-nowrap shrink-0">
            AccessiblePay AI
          </span>
          <select
            aria-label="Choose language"
            value={initialLang}
            onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
            className="bg-white/10 text-white border border-white/20 rounded-lg px-3 py-1.5 text-xs font-medium backdrop-blur-sm cursor-pointer"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="text-slate-900">
                {l.nativeName} · {l.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative z-10 max-w-lg my-8 lg:my-0">
          {stage === 'onboarding' ? (
            <div className="animate-fade-up">
              <p className="text-xs font-medium text-sky-300 mb-3">
                Step {slide + 1} of {slides.length}
              </p>
              <h1 className="text-3xl lg:text-4xl font-bold leading-tight tracking-tight">
                {slides[slide].title}
              </h1>
              <p className="text-slate-200/90 mt-4 text-base leading-relaxed">
                {slides[slide].body}
              </p>
              <div className="flex items-center gap-3 mt-6">
                {slides.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Slide ${i + 1}`}
                    onClick={() => setSlide(i)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      i === slide ? 'w-8 bg-sky-400' : 'w-2.5 bg-white/30'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-3 mt-8">
                {slide < slides.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setSlide((s) => s + 1)}
                    className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    Next <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStage('login')}
                    className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    Get Started <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStage('login')}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:text-white cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h1 className="text-3xl lg:text-4xl font-bold leading-tight tracking-tight">
                Digital payments made clear, safe, and inclusive.
              </h1>
              <p className="text-slate-200/90 mt-4 text-sm lg:text-base leading-relaxed">
                Voice-assisted wallet transfers with explainable fraud scoring, 12 Indian languages, high-contrast viewing, and two-step Blue/Green tick confirmations.
              </p>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
                <span>Explainable Risk Score</span>
                <span aria-hidden="true">·</span>
                <span>Tamil &amp; 11 Languages</span>
                <span aria-hidden="true">·</span>
                <span>SQLite Atomic Ledger</span>
              </div>
            </div>
          )}
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>{t.demoDisclaimer}</span>
          <button
            type="button"
            onClick={() => setStage(stage === 'onboarding' ? 'login' : 'onboarding')}
            className="text-sky-300 hover:text-sky-200 font-medium underline underline-offset-4 whitespace-nowrap cursor-pointer"
          >
            {stage === 'onboarding' ? 'Back to Sign In' : 'View Feature Tour'}
          </button>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md hc-surface">
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 mb-6">
            <button
              type="button"
              onClick={() => {
                setStage('login');
                setError('');
                setInfo('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                stage === 'login' || stage === 'onboarding'
                  ? 'bg-white dark:bg-[#0b192c] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setStage('register');
                setError('');
                setInfo('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                stage === 'register'
                  ? 'bg-white dark:bg-[#0b192c] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setStage('forgot');
                setError('');
                setInfo('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                stage === 'forgot'
                  ? 'bg-white dark:bg-[#0b192c] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Reset PIN
            </button>
          </div>

          {error && (
            <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm">
              {error}
            </div>
          )}
          {info && (
            <div role="status" className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          {stage === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Create Demo Wallet</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  New accounts receive ₹10,000.00 sandbox funds automatically.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Karthik Sundaram"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">10-Digit Mobile</label>
                  <input
                    required
                    type="tel"
                    maxLength={10}
                    value={regMobile}
                    onChange={(e) => setRegMobile(e.target.value.replace(/\D/g, ''))}
                    placeholder="9876500001"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment PIN (4 or 6 digits)</label>
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={regPin}
                    onChange={(e) => setRegPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="1234"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="name@example.edu"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Password (min 6 characters)</label>
                <input
                  required
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Choose a secure password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg bg-[#0b192c] hover:bg-[#102a43] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm transition-colors disabled:opacity-60 hc-btn-primary cursor-pointer"
              >
                {loading ? 'Creating Wallet…' : 'Create Account & Start'}
              </button>
            </form>
          ) : stage === 'forgot' ? (
            <form onSubmit={handleForgotPin} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-sky-600" /> Forgot Payment PIN
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Demo reset flow: verify your registered mobile number and account password to set a new PIN.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Registered Mobile Number</label>
                <input
                  required
                  type="tel"
                  maxLength={10}
                  value={fpMobile}
                  onChange={(e) => setFpMobile(e.target.value.replace(/\D/g, ''))}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Account Password</label>
                <input
                  required
                  type="password"
                  value={fpPassword}
                  onChange={(e) => setFpPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">New 4 or 6 Digit PIN</label>
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={fpNewPin}
                  onChange={(e) => setFpNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="5678"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg bg-[#0b192c] hover:bg-[#102a43] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Verifying…' : 'Reset Demo Payment PIN'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Welcome back</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Sign in with your mobile number or email to open your wallet.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Mobile Number or Email</label>
                <input
                  required
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="9876543210 or email"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <div className="relative">
                  <input
                    required
                    type={showPass ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg bg-[#0b192c] hover:bg-[#102a43] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold text-sm transition-colors disabled:opacity-60 hc-btn-primary flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Signing In…' : 'Sign In to Wallet'}
              </button>

              {/* Quick Demo Account Switchers for Two-User Testing */}
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Sandbox Demo Accounts</span>
                  <span className="font-mono">PIN: 1234</span>
                </div>
                <div className="space-y-2">
                  {DEMO_USERS.map((u) => (
                    <button
                      key={u.mobile}
                      type="button"
                      disabled={loading}
                      onClick={() => handleDemoQuickLogin(u.mobile)}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500 dark:hover:border-sky-500 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={u.avatar} name={u.name} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{u.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {u.mobile} · {u.roleLabel}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-sky-600 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
