'use client';

import React, { useEffect, useState } from 'react';
import { type Locale } from '@hkbarbell/i18n';
import { X, Mail, Lock, User, ShieldCheck, Cloud, Sparkles, AlertTriangle, ExternalLink } from 'lucide-react';
import { detectInAppBrowser, type InAppBrowserInfo } from '@/lib/browserEnv';
import { useAuth } from './AuthContext';

export type AuthTab = 'signup' | 'signin' | 'magic';

interface Props {
  locale: Locale;
  onClose: () => void;
  initialTab?: AuthTab;
  triggerReason?: string;
}

export default function AuthModal({ locale, onClose, initialTab = 'signup', triggerReason }: Props) {
  const isZh = locale === 'zh-HK';
  const {
    cloudEnabled,
    signInWithPassword,
    signUpWithPassword,
    signInWithMagicLink,
    signInWithGoogle,
    signInDemo,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [inAppInfo, setInAppInfo] = useState<InAppBrowserInfo>({ isInApp: false, appName: null });

  useEffect(() => {
    setInAppInfo(detectInAppBrowser());
  }, []);

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) {
        setErrorMsg(res.error);
        setGoogleLoading(false);
      }
    } catch {
      setErrorMsg(isZh ? 'Google 登入啟動失敗，請改用下方電郵開戶。' : 'Google sign-in failed. Please use email below.');
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg(isZh ? '請輸入電郵地址' : 'Please enter your email');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'magic') {
        const res = await signInWithMagicLink(email.trim());
        if (res.error) setErrorMsg(res.error);
        else setInfoMsg(isZh ? '已寄出 Magic Link 登入連結，請檢查電郵信箱。' : 'Magic link sent! Please check your inbox.');
      } else if (tab === 'signup') {
        if (password.length < 6) {
          setErrorMsg(isZh ? '密碼最少需要 6 個字元' : 'Password must be at least 6 characters');
          return;
        }
        const res = await signUpWithPassword(email.trim(), password, displayName.trim());
        if (res.error) setErrorMsg(res.error);
        else if (res.needsConfirm) {
          setInfoMsg(
            isZh
              ? '註冊成功！請到電郵點擊驗證連結完成開戶（若管理員已關閉電郵驗證則會即時登入）。'
              : 'Signed up! Please check your email to confirm your account.',
          );
        } else {
          onClose();
        }
      } else {
        const res = await signInWithPassword(email.trim(), password);
        if (res.error) setErrorMsg(res.error);
        else onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="surface-card max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className={`h-4 w-4 ${cloudEnabled ? 'text-emerald-400' : 'text-amber-400'}`} />
            <h2 className="text-base font-bold text-white">
              {tab === 'signup'
                ? isZh
                  ? '3 秒免費開戶 · 永久雲端同步'
                  : 'Free Account · Cloud Sync'
                : isZh
                  ? '港力會員登入'
                  : 'HKBarbell Member Sign In'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#9aa3b2] hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contextual Soft Gate Reason Banner */}
        {triggerReason && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
            {triggerReason}
          </div>
        )}

        {/* Google One-Click Login (Only in Normal Browsers — Auto-Diverted in IG/FB/Threads WebViews) */}
        {cloudEnabled && !inAppInfo.isInApp && (
          <div className="space-y-2.5">
            <button
              type="button"
              id="btn-google-oauth"
              onClick={handleGoogleLogin}
              disabled={googleLoading}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#111317] shadow transition hover:bg-neutral-100 active:scale-[0.99] disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.16-4.06 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.99-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.99 3.1C6.23 6.86 8.88 4.75 12 4.75Z"
                />
              </svg>
              {googleLoading
                ? isZh
                  ? '正在跳轉 Google...'
                  : 'Redirecting to Google...'
                : isZh
                  ? '用 Google 3 秒免費登入'
                  : 'Continue with Google (3s)'}
            </button>
            <div className="flex items-center gap-2 text-[11px] text-[#6b7485]">
              <span className="h-px flex-1 bg-white/10" />
              <span>{isZh ? '或使用電郵即時開戶／登入' : 'or use email below'}</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </div>
        )}

        {/* IG / FB / Threads In-App Browser Smart Divert Banner (Prevents Google 403 disallowed_useragent) */}
        {cloudEnabled && inAppInfo.isInApp && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <div className="font-bold text-amber-100">
                  {isZh
                    ? `偵測到 ${inAppInfo.appName} 內置瀏覽器`
                    : `${inAppInfo.appName} In-App Browser Detected`}
                </div>
                <p className="text-[11px] text-amber-200/90">
                  {isZh
                    ? 'Google 登入受限於內置瀏覽器安全規定。直接用下方電郵＋密碼 5 秒即開戶（無需離頁收信），或按右上角 ••• 用 Safari 開啟即可用 Google 登入。'
                    : 'Google Sign-In is blocked inside embedded app browsers. Use the instant email form below, or tap ••• → Open in Safari for Google Sign-In.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Cloud / Offline status strip */}
        {!triggerReason && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              cloudEnabled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            {cloudEnabled
              ? isZh
                ? '✓ 免費開戶後自動同步：訓練日誌、自動生成課表、常用場地收藏及全港場地評分。'
                : '✓ Free cloud sync for training logs, generated programs, favorite gyms & ratings.'
              : isZh
                ? '目前未偵測到 Supabase 環境變數，系統自動啟用本地預覽模式。你可以直接點下方按鈕體驗！'
                : 'Supabase env vars not configured yet. Use Demo Mode below to preview Member or Admin flows.'}
          </div>
        )}

        {/* Mode tabs — Default to Free Sign Up first */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0d0f12] p-1 text-xs font-semibold">
          {(
            [
              { id: 'signup', zh: '免費註冊', en: 'Free Sign Up' },
              { id: 'signin', zh: '會員登入', en: 'Sign In' },
              { id: 'magic', zh: '電郵免密', en: 'Magic Link' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`rounded-md py-1.5 transition ${
                tab === item.id ? 'bg-[#171b22] text-white' : 'text-[#9aa3b2] hover:text-white'
              }`}
            >
              {isZh ? item.zh : item.en}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {tab === 'signup' && (
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">
                {isZh ? '顯示名稱（選填，場地評分時顯示）' : 'Display Name (optional)'}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6b7485]" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isZh ? '例如：Ken (83kg)' : 'e.g. Ken (83kg)'}
                  className="input-dark w-full rounded-lg py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-[#9aa3b2]">
              {isZh ? '電郵地址' : 'Email Address'}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6b7485]" />
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-dark w-full rounded-lg py-2 pl-9 pr-3 text-sm"
              />
            </div>
          </div>

          {tab !== 'magic' && (
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">
                {isZh ? '密碼（最少 6 位）' : 'Password (min 6 chars)'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#6b7485]" />
                <input
                  type="password"
                  autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-dark w-full rounded-lg py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {infoMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full rounded-lg py-2.5 text-sm font-bold disabled:opacity-50"
          >
            {submitting
              ? isZh
                ? '處理中...'
                : 'Processing...'
              : tab === 'signup'
                ? isZh
                  ? '3 秒免費建立帳號（立即同步）'
                  : 'Create Free Account (Instant Sync)'
                : tab === 'signin'
                  ? isZh
                    ? '登入帳號'
                    : 'Sign In'
                  : isZh
                    ? '寄出免密碼登入連結'
                    : 'Send Magic Link'}
          </button>

          {inAppInfo.isInApp && (
            <div className="flex items-center justify-center gap-1 text-[11px] text-[#9aa3b2]">
              <ExternalLink className="h-3 w-3" />
              <span>
                {isZh
                  ? '提示：隨時可用同一電郵喺 Safari 登入取回全部紀錄'
                  : 'Tip: Sign in with the same email in Safari anytime to restore all logs'}
              </span>
            </div>
          )}
        </form>

        {/* Quick Demo Access when Supabase env vars aren't configured yet */}
        {!cloudEnabled && (
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9aa3b2]">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              {isZh ? '快速體驗（本地預覽模式）' : 'Quick Demo Access'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  signInDemo('member');
                  onClose();
                }}
                className="btn-secondary rounded-lg px-3 py-2 text-xs font-semibold"
              >
                {isZh ? '以一般會員登入' : 'Demo Member'}
              </button>
              <button
                type="button"
                onClick={() => {
                  signInDemo('admin');
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isZh ? '以管理員登入 (/admin)' : 'Demo Admin (/admin)'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
