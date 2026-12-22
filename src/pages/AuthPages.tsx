import { Activity, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { GitHubConnectButton } from '../components/GitHubConnectButton';
import { apiFetch } from '../lib/api';
import type { PageRoute, PublicUser } from '../types';

interface AuthPageProps {
  mode: 'login' | 'register';
  onNavigate: (route: PageRoute) => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
  onEnterDemo: () => void;
  onGitHubAuthSuccess: () => void;
  onOAuthSetupNotice: (callbackUrl: string, message: string) => void;
}

export function AuthPage({
  mode,
  onNavigate,
  onAuthenticated,
  onEnterDemo,
  onGitHubAuthSuccess,
  onOAuthSetupNotice,
}: AuthPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      if (forgotMode) {
        const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setSuccessMsg(res.message);
      } else if (mode === 'register') {
        const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white dark:bg-[#0b1120] text-slate-900 dark:text-slate-100">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#0f172a] text-slate-100 flex-col justify-between p-12 border-r border-slate-800">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2.5 w-fit cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-white">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-white">
            DeployFlow
          </span>
        </button>

        <div className="space-y-6 max-w-md">
          <div className="overflow-hidden rounded-xl border border-slate-800">
            <img
              src="/src/assets/images/hero_deployflow_platform_1797764022863.jpg"
              alt="DeployFlow CI/CD pipeline visualization"
              referrerPolicy="no-referrer"
              className="w-full h-52 object-cover"
            />
          </div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-white" style={{ textWrap: 'balance' }}>
            One control plane for GitHub Actions, builds, and deployments
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Sign in with your account, connect GitHub OAuth with encrypted token storage, or explore our clearly labeled Demo Workspace with no setup required.
          </p>
        </div>

        <p className="text-xs text-slate-500">
          Tokens encrypted with AES-256-GCM · Passwords hashed with scrypt
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white mb-8 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to home</span>
          </button>

          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            {forgotMode
              ? 'Reset your password'
              : mode === 'register'
                ? 'Create your DeployFlow account'
                : 'Sign in to DeployFlow'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {forgotMode
              ? 'Enter your email address to request a password reset.'
              : mode === 'register'
                ? 'Set up a workspace to connect repositories and automate CI/CD pipelines.'
                : 'Welcome back. Sign in to manage your projects and deployments.'}
          </p>

          {!forgotMode && (
            <div className="mt-6 space-y-3">
              <GitHubConnectButton
                purpose="login"
                label={mode === 'register' ? 'Sign up with GitHub' : 'Continue with GitHub'}
                variant="dark"
                fullWidth
                onSuccess={onGitHubAuthSuccess}
                onSetupRequired={onOAuthSetupNotice}
              />
              <button
                type="button"
                onClick={onEnterDemo}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Try Demo Workspace (no GitHub required)
              </button>
              <div className="relative py-2 flex items-center">
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                <span className="px-3 text-xs text-slate-400">or continue with email</span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {!forgotMode && mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="developer@example.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {!forgotMode && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(true);
                        setError(null);
                        setSuccessMsg(null);
                      }}
                      className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {error}
              </p>
            )}

            {successMsg && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {forgotMode
                  ? 'Send reset request'
                  : mode === 'register'
                    ? 'Create account'
                    : 'Sign in'}
              </span>
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
            {forgotMode ? (
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError(null);
                }}
                className="font-medium text-blue-600 hover:underline cursor-pointer"
              >
                Return to sign in
              </button>
            ) : mode === 'register' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to DeployFlow?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
