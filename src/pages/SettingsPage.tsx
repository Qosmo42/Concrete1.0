import { useRef, useState } from 'react';
import {
  Database,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { fetchD1Health, type D1HealthReport } from '../lib/api';
import { studioRepo } from '../lib/storage';
import {
  BUSINESS_TYPES,
  CONTENT_GOALS,
  CONTENT_STYLES,
  LANGUAGE_OPTIONS,
  PLATFORMS,
  type AuthUserInfo,
  type BusinessType,
  type CreatorSettings,
  type Platform,
} from '../types/studio';

interface SettingsPageProps {
  settings: CreatorSettings;
  authUser: AuthUserInfo | null;
  geminiConfigured: boolean | null;
  d1Report: D1HealthReport | null;
  draftCount: number;
  scheduleCount: number;
  analyticsCount: number;
  clientCount: number;
  assetCount: number;
  onD1ReportChange: (report: D1HealthReport) => void;
  onSaveSettings: (next: CreatorSettings) => Promise<void> | void;
  onLogout: () => Promise<void> | void;
  onDataImported: () => void;
  onResetAll: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsPage({
  settings,
  authUser,
  geminiConfigured,
  d1Report,
  draftCount,
  scheduleCount,
  analyticsCount,
  clientCount,
  assetCount,
  onD1ReportChange,
  onSaveSettings,
  onLogout,
  onDataImported,
  onResetAll,
  onNotify,
}: SettingsPageProps) {
  const [form, setForm] = useState<CreatorSettings>(settings);
  const [checkingD1, setCheckingD1] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const storageBytes = studioRepo.estimateStorageBytes();
  const storageKb = (storageBytes / 1024).toFixed(1);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await onSaveSettings(form);
      onNotify(
        'success',
        d1Report?.d1Connected && authUser
          ? 'Pengaturan default disimpan ke Cloudflare D1.'
          : 'Pengaturan default disimpan secara lokal (mode preview).'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  }

  async function handleCheckD1() {
    setCheckingD1(true);
    try {
      const report = await fetchD1Health();
      onD1ReportChange(report);
      onNotify(
        report.d1Connected && report.status === 'ok' ? 'success' : 'info',
        report.message
      );
    } catch {
      onNotify('error', 'Gagal memanggil endpoint /api/health/d1.');
    } finally {
      setCheckingD1(false);
    }
  }

  function handleExport() {
    try {
      const backup = studioRepo.exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-creator-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify('success', 'File cadangan JSON berhasil diunduh.');
    } catch {
      onNotify('error', 'Gagal mengekspor cadangan data.');
    }
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const res = studioRepo.importBackup(parsed);
        onDataImported();
        onNotify(
          'success',
          `Cadangan lokal dipulihkan: ${res.drafts} draft, ${res.schedules} jadwal, ${res.analytics} analytics.`
        );
      } catch {
        onNotify('error', 'File JSON tidak valid atau gagal dipulihkan.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            Pengaturan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola nilai default formulir produksi, pantau koneksi Cloudflare D1 secara nyata, dan
            atur akun Anda.
          </p>
        </div>

        {authUser && (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            Keluar ({authUser.email} · {authUser.role === 'admin' ? 'Admin' : 'User Umum'})
          </button>
        )}
      </header>

      {/* Real D1 Health Check Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Status Koneksi Cloudflare D1
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {d1Report ? d1Report.message : 'Belum diperiksa.'}
              </p>
              {d1Report && (
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Runtime: {d1Report.runtime} · Status: {d1Report.status}
                  {d1Report.latencyMs !== undefined ? ` · ${d1Report.latencyMs} ms` : ''} · Tabel
                  terdeteksi: {d1Report.tablesFound.length}/
                  {d1Report.tablesFound.length + d1Report.missingTables.length}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckD1()}
            disabled={checkingD1}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            {checkingD1 ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Uji Koneksi D1
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold text-[#0B162C]">
              Tabel Cloudflare D1 (file <span className="font-mono">schema.sql</span>)
            </p>
            <p className="mt-1 font-mono text-xs leading-relaxed text-slate-600">
              users, sessions, projects ({draftCount}), ideas, scripts, prompts, clients (
              {clientCount}), calendar ({scheduleCount}), assets ({assetCount}), analytics (
              {analyticsCount}), chat_history
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#0B162C]">
              Arsitektur Penyimpanan & Secret
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Satu-satunya database adalah <strong>Cloudflare D1 (SQLite)</strong>. Tanpa Firebase,
              Supabase, atau R2. File media disimpan di Google Drive (URL dicatat di tabel{' '}
              <span className="font-mono">assets</span>). Gemini API key disimpan sebagai{' '}
              <strong>Cloudflare Secret</strong> (<span className="font-mono">GEMINI_API_KEY</span>
              ).
            </p>
          </div>
        </div>
      </section>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <h2 className="font-display text-base font-semibold text-[#0B162C]">
          Profil & Pilihan Default Generator
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Nama Kreator / Studio
            </label>
            <input
              type="text"
              value={form.creatorName}
              onChange={(e) => setForm({ ...form, creatorName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Mesin Bisnis Default
            </label>
            <select
              value={form.defaultBusiness}
              onChange={(e) =>
                setForm({ ...form, defaultBusiness: e.target.value as BusinessType })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {BUSINESS_TYPES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Platform Default
            </label>
            <select
              value={form.defaultPlatform}
              onChange={(e) => setForm({ ...form, defaultPlatform: e.target.value as Platform })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Bahasa Output Default
            </label>
            <select
              value={form.defaultLanguage}
              onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Gaya Konten Default
            </label>
            <select
              value={form.defaultStyle}
              onChange={(e) => setForm({ ...form, defaultStyle: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {CONTENT_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Tujuan Konten Default
            </label>
            <select
              value={form.defaultGoal}
              onChange={(e) => setForm({ ...form, defaultGoal: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {CONTENT_GOALS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Save className="h-4 w-4" />
          Simpan Pengaturan
        </button>
      </form>

      {/* Server Info & Local Backup (only relevant in preview / migration export) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-[#0B162C]">
            Integrasi Gemini (Server-Side)
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Seluruh panggilan Gemini diproses di backend (Cloudflare Workers saat produksi, atau
            Express pada mode preview). API key tidak pernah dikirim ke browser atau disimpan di
            GitHub.
          </p>
          <p className="text-xs text-slate-700">
            Status kunci API backend:{' '}
            <strong>
              {geminiConfigured === null
                ? 'Memeriksa...'
                : geminiConfigured
                  ? 'Tersedia di server'
                  : 'GEMINI_API_KEY belum terdeteksi di server'}
            </strong>
          </p>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-[#0B162C]">
            Ekspor & Cadangan Lokal Preview
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            Penggunaan penyimpanan lokal browser (khusus mode preview sebelum deploy ke D1):{' '}
            <span className="font-mono font-semibold tabular-nums text-[#0B162C]">
              {storageKb} KB
            </span>
          </p>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Ekspor JSON
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Impor JSON
            </button>
          </div>

          <div className="border-t border-slate-100 pt-3">
            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    onNotify('info', 'Data lokal preview telah direset.');
                  }}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                >
                  Ya, Hapus Data Lokal
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" />
                Reset Data Lokal Preview
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
