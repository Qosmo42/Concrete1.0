'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { type WeightUnit } from '@hkbarbell/core';
import { DICTIONARY, type Locale } from '@hkbarbell/i18n';
import { Dumbbell, Calculator, MapPin, Trophy, WifiOff, Globe, Shield, X, LogIn, LogOut, ShieldCheck, AlertTriangle, Cloud } from 'lucide-react';
import { detectInAppBrowser, type InAppBrowserInfo } from '@/lib/browserEnv';
import TrainingModule, { type SbdBestKg } from './TrainingModule';
import CalculatorsModule from './CalculatorsModule';
import GymsModule from './GymsModule';
import MeetsRecordsModule from './MeetsRecordsModule';
import { useAuth } from './AuthContext';
import AuthModal, { type AuthTab } from './AuthModal';

type NavTab = 'gyms' | 'tools' | 'train' | 'meets';

interface SoftGateReason {
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
}

export default function HKBarbellApp() {
  const { user, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('gyms');
  const [locale, setLocale] = useState<Locale>('zh-HK');
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [syncedSbd, setSyncedSbd] = useState<SbdBestKg>({ squat: 200, bench: 130, deadlift: 245 });
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<AuthTab>('signup');
  const [authTriggerReason, setAuthTriggerReason] = useState<string | undefined>(undefined);
  const [showQuickHub, setShowQuickHub] = useState(true);
  const [inAppInfo, setInAppInfo] = useState<InAppBrowserInfo>({ isInApp: false, appName: null });
  const [dismissedInAppBar, setDismissedInAppBar] = useState(false);
  const [softGateBanner, setSoftGateBanner] = useState<SoftGateReason | null>(null);

  const t = DICTIONARY[locale];
  const isZh = locale === 'zh-HK';

  useEffect(() => {
    setInAppInfo(detectInAppBrowser());
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // ignore SW registration errors in dev
      });
    }
  }, []);

  // Automatically clear Soft Gate banner once user logs in
  useEffect(() => {
    if (user) {
      setSoftGateBanner(null);
    }
  }, [user]);

  const openAuthModal = (tab: AuthTab = 'signup', reason?: string) => {
    setAuthInitialTab(tab);
    setAuthTriggerReason(reason);
    setShowAuthModal(true);
  };

  const handleTriggerSoftGate = (reason: SoftGateReason) => {
    if (user) return;
    setSoftGateBanner(reason);
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortSubZh: string;
    shortSubEn: string;
    badgeZh?: string;
    badgeEn?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'gyms',
      label: t.nav.gyms,
      shortSubZh: '256 間 · GPS/港鐵地圖',
      shortSubEn: '256 Gyms · GPS & MTR Map',
      badgeZh: '核心',
      badgeEn: 'Core',
      icon: MapPin,
    },
    {
      id: 'tools',
      label: t.nav.tools,
      shortSubZh: 'IPF 槓片 · GL · RPE',
      shortSubEn: 'Plates · GL · RPE',
      icon: Calculator,
    },
    {
      id: 'train',
      label: t.nav.train,
      shortSubZh: 'SBD 月曆 · 一鍵生成課表',
      shortSubEn: 'SBD Log · Auto Programs',
      icon: Dumbbell,
    },
    {
      id: 'meets',
      label: t.nav.meets,
      shortSubZh: 'HKWPA 賽程 · 紀錄庫',
      shortSubEn: 'Meets · HK Records',
      icon: Trophy,
    },
  ];

  const switchTab = (tab: NavTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0d0f12] text-[#f3f5f8]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d0f12]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            {/* Minimalist IPF Plate Mark */}
            <div className="flex items-center gap-0.5">
              <span className="h-5 w-1.5 rounded-[1px] bg-red-600" />
              <span className="h-5 w-1.5 rounded-[1px] bg-blue-600" />
              <span className="h-4 w-1 rounded-[1px] bg-yellow-400" />
            </div>
            <span className="text-base font-bold tracking-tight text-white">{t.brand}</span>
            <span className="hidden items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-[11px] font-medium text-[#9aa3b2] sm:inline-flex">
              <WifiOff className="h-3 w-3 text-emerald-400" />
              {t.offlineReady}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* KG / LB toggle */}
            <button
              type="button"
              id="btn-toggle-unit"
              onClick={() => setUnit((u) => (u === 'kg' ? 'lb' : 'kg'))}
              className="btn-secondary font-mono-num rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase"
            >
              {unit}
            </button>

            {/* zh-HK / EN toggle */}
            <button
              type="button"
              id="btn-toggle-locale"
              onClick={() => setLocale((l) => (l === 'zh-HK' ? 'en' : 'zh-HK'))}
              className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
            >
              <Globe className="h-3.5 w-3.5 text-[#9aa3b2]" />
              {locale === 'zh-HK' ? 'EN' : '繁中'}
            </button>

            {/* Member Auth / Admin Entry */}
            {user ? (
              <div className="flex items-center gap-1.5">
                {user.role === 'admin' && (
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">/admin</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => signOut()}
                  title={user.email}
                  className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                >
                  <span className="max-w-[72px] truncate sm:max-w-[84px]">{user.display_name}</span>
                  <LogOut className="h-3.5 w-3.5 text-[#9aa3b2]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                id="btn-open-auth"
                onClick={() => openAuthModal('signup')}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="sm:hidden">{isZh ? '註冊/登入' : 'Sign Up'}</span>
                <span className="hidden sm:inline">{isZh ? '免費註冊 / 登入' : 'Free Sign Up'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* IG / FB / Threads In-App Browser Warning Bar (Only for unsigned guests inside embedded WebViews) */}
      {!user && inAppInfo.isInApp && !dismissedInAppBar && (
        <div className="border-b border-amber-500/30 bg-amber-500/12 px-4 py-2 text-xs text-amber-200">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="leading-snug">
                {isZh
                  ? `你目前喺 ${inAppInfo.appName} 內置瀏覽器離線試用，關頁易失紀錄！按右上角 ••• 用 Safari 開啟，或`
                  : `Using ${inAppInfo.appName} in-app browser — offline logs may clear on close. Tap ••• → Safari or`}
              </span>
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'signup',
                    isZh
                      ? `⚠️ 你目前喺 ${inAppInfo.appName} 內置瀏覽器試用，3 秒免費開戶即自動雲端同步訓練日誌、課表與常用場地！`
                      : `Create a free account in 3s to safely sync your logs, programs & favorite gyms out of ${inAppInfo.appName} browser.`,
                  )
                }
                className="shrink-0 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-black hover:bg-amber-300"
              >
                {isZh ? '3 秒免費開戶同步' : '3s Free Sync'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDismissedInAppBar(true)}
              aria-label="Dismiss"
              className="rounded p-1 text-amber-300/80 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Layout */}
      <div className="mx-auto flex max-w-6xl gap-6 px-4 pb-32 pt-4 md:pb-12 md:pt-6">
        {/* Desktop Left Sidebar */}
        <aside className="hidden w-52 shrink-0 md:block">
          <nav className="sticky top-20 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  id={`nav-desktop-${item.id}`}
                  onClick={() => switchTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-red-600 text-white'
                      : 'text-[#9aa3b2] hover:bg-[#171b22] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.badgeZh && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-red-600/20 text-red-400'
                      }`}
                    >
                      {isZh ? item.badgeZh : item.badgeEn}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="space-y-1 pt-6">
              <Link
                href="/admin"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#9aa3b2] hover:bg-white/5 hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {isZh ? '場主審核後台 (/admin)' : 'Admin Review (/admin)'}
              </Link>
              <button
                type="button"
                onClick={() => setShowLegalModal(true)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#6b7485] hover:bg-white/5 hover:text-[#9aa3b2]"
              >
                <Shield className="h-3.5 w-3.5" />
                {isZh ? '私隱與免責聲明' : 'Privacy & Disclaimer'}
              </button>
            </div>
          </nav>
        </aside>

        {/* Active Module Viewport */}
        <main className="min-w-0 flex-1 space-y-5">
          {/* Mobile-First Instant 4-Feature Quick-Launch Hub (First-3-Second Hook) */}
          {showQuickHub && (
            <section
              aria-label="Quick Launch"
              className="relative overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br from-[#191f2a] via-[#131720] to-[#0f1218] p-3.5 shadow-lg sm:p-4"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-400">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
                    {isZh ? '香港健力免費工具箱 · 免下載即用' : 'HK Powerlifting Free Hub'}
                  </div>
                  <p className="mt-0.5 text-xs text-[#c7cfdc]">
                    {isZh
                      ? '揀選你想用嘅功能 — 查全港 256 間場地評分、計 IPF 槓片配重或記錄 SBD'
                      : 'Jump straight into 256 HK gym ratings, IPF plate math, SBD log or HKWPA meets'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickHub(false)}
                  aria-label="Hide quick menu"
                  className="rounded-lg p-1 text-[#6b7485] hover:bg-white/5 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => switchTab(item.id)}
                      className={`group flex flex-col items-start rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                        isActive
                          ? 'border-red-500/70 bg-red-600/20 shadow-[0_0_20px_rgba(220,38,38,0.18)]'
                          : 'border-white/10 bg-[#0d1016]/80 hover:border-white/25 hover:bg-[#171c26]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                            isActive
                              ? 'bg-red-600 text-white'
                              : 'bg-white/8 text-[#d4dae4] group-hover:bg-white/15 group-hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        {item.badgeZh && (
                          <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
                            {isZh ? item.badgeZh : item.badgeEn}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-sm font-bold text-white">{item.label}</div>
                      <div className="mt-0.5 text-[11px] leading-tight text-[#9aa3b2]">
                        {isZh ? item.shortSubZh : item.shortSubEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Action-Triggered High-Value Soft Gate Banner (Fires after guest logs set / generates program / saves favorite) */}
          {!user && softGateBanner && (
            <div
              id="soft-gate-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-500/18 via-[#171b22] to-[#171b22] px-4 py-3 shadow-lg"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white sm:text-sm">
                    {isZh ? softGateBanner.titleZh : softGateBanner.titleEn}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/85">
                    {isZh ? softGateBanner.descZh : softGateBanner.descEn}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    openAuthModal('signup', isZh ? softGateBanner.descZh : softGateBanner.descEn)
                  }
                  className="btn-primary rounded-lg px-3.5 py-2 text-xs font-bold"
                >
                  {isZh ? '3 秒免費開戶同步' : '3s Free Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => setSoftGateBanner(null)}
                  aria-label="Dismiss reminder"
                  className="rounded-lg p-1.5 text-[#9aa3b2] hover:bg-white/5 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {activeTab === 'train' && (
            <TrainingModule
              locale={locale}
              unit={unit}
              onSyncSbdBest={setSyncedSbd}
              onTriggerSoftGate={handleTriggerSoftGate}
            />
          )}
          {activeTab === 'tools' && (
            <CalculatorsModule locale={locale} unit={unit} syncedSbd={syncedSbd} />
          )}
          {activeTab === 'gyms' && (
            <GymsModule
              locale={locale}
              onOpenAuth={() =>
                openAuthModal(
                  'signup',
                  isZh
                    ? '3 秒免費開戶即可為全港 256 間場地評分健力友好度與發表短評！'
                    : 'Create a free account in 3s to rate & review all 256 Hong Kong gyms!',
                )
              }
              onTriggerSoftGate={handleTriggerSoftGate}
            />
          )}
          {activeTab === 'meets' && (
            <MeetsRecordsModule locale={locale} unit={unit} syncedSbd={syncedSbd} />
          )}

          {/* Subtle Legal Footer */}
          <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-4 text-xs text-[#6b7485]">
            <span>© 2026 港力 HKBarbell · Hong Kong Powerlifting Hub</span>
            <button
              type="button"
              onClick={() => setShowLegalModal(true)}
              className="underline-offset-2 hover:text-[#9aa3b2] hover:underline"
            >
              {isZh ? '私隱政策（香港 PDPO）與免責聲明' : 'Privacy Policy (HK PDPO) & Disclaimer'}
            </button>
          </footer>
        </main>
      </div>

      {/* High-Visibility iPhone-Optimized Bottom 4-Tab Bar */}
      <nav
        aria-label="Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/15 bg-[#131822]/96 px-2 pt-2 pb-[calc(0.65rem+env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(0,0,0,0.78)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-mobile-${item.id}`}
                onClick={() => switchTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 transition active:scale-95 ${
                  isActive
                    ? 'bg-red-600/20 text-white ring-1 ring-red-500/50'
                    : 'text-[#b8c1d1] hover:bg-white/5 hover:text-white'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-full bg-red-500" />
                )}
                <Icon className={`h-6 w-6 ${isActive ? 'text-red-400' : 'text-[#b8c1d1]'}`} />
                <span className="text-[12px] font-bold leading-none tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* HK PDPO Privacy & Disclaimer Modal */}
      {showLegalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-card max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-white">
                <Shield className="h-4 w-4 text-emerald-400" />
                <h2>{isZh ? '私隱政策（香港 PDPO）與免責聲明' : 'Privacy Policy (HK PDPO) & Disclaimer'}</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="rounded p-1 text-[#9aa3b2] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-[#c7cfdc]">
              <div>
                <h3 className="font-bold text-white">
                  {isZh ? '1. 個人資料私隱聲明（香港《個人資料（私隱）條例》PDPO）' : '1. Privacy Notice (Hong Kong PDPO)'}
                </h3>
                <p className="mt-1 text-[#9aa3b2]">
                  {isZh
                    ? '本 MVP 版本之訓練日誌、自訂動作、收藏場地及評分紀錄均優先儲存於閣下裝置之本地瀏覽器（localStorage），我們不會在未經同意下向第三方出售或轉移任何個人資料。場主提交認證憑證（如商業登記編號或官方 IG）僅作場地真實性核實用途。'
                    : 'Your training logs, custom exercises, favorite gyms, and ratings in this MVP are stored locally on your device (localStorage). We do not sell or share personal data with third parties. Owner verification details are used strictly to verify gym authenticity.'}
                </p>
              </div>
              <div>
                <h3 className="font-bold text-white">
                  {isZh ? '2. 訓練與計算工具免責聲明' : '2. Training & Calculator Disclaimer'}
                </h3>
                <p className="mt-1 text-[#9aa3b2]">
                  {isZh
                    ? '本平台提供之 IPF GL Points、DOTS、RPE 推算 1RM、熱身組及試舉策略僅供健力訓練參考，並不構成任何醫療、物理治療或專業運動指導意見。進行大重量訓練前請評估自身狀態並使用安全護槓或尋求合資格教練協助。'
                    : 'IPF GL Points, DOTS, RPE 1RM estimates, warm-ups, and attempt plans are for informational training purposes only and do not constitute medical or professional coaching advice. Always use safeties or qualified spotters when lifting heavy.'}
                </p>
              </div>
              <div>
                <h3 className="font-bold text-white">
                  {isZh ? '3. 場地、賽事與紀錄資料準確性' : '3. Third-Party Gym & Federation Info'}
                </h3>
                <p className="mt-1 text-[#9aa3b2]">
                  {isZh
                    ? '香港連鎖及獨立健身室地址、營業時間、鎂粉規定及收費可能隨時調整；賽事日期及香港紀錄請以 HKWPA (IPF) 或各主辦聯盟之官方最新公告為準。'
                    : 'Gym addresses, hours, chalk policies, and fees may change without notice. Always verify official meet dates and national records with HKWPA (IPF) or the respective federation.'}
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold"
              >
                {isZh ? '我明白' : 'Got It'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Member Auth Modal */}
      {showAuthModal && (
        <AuthModal
          locale={locale}
          initialTab={authInitialTab}
          triggerReason={authTriggerReason}
          onClose={() => {
            setShowAuthModal(false);
            setAuthTriggerReason(undefined);
          }}
        />
      )}
    </div>
  );
}
