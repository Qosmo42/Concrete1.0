import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { callProductionEngine, copyTextToClipboard } from '../lib/api';
import {
  formatProductionPackageAsTxt,
  productionPackageToDraftPayload,
  triggerFileDownload,
} from '../lib/productionPackage';
import {
  BUSINESS_DEFAULTS,
  BUSINESS_TYPES,
  CONTENT_GOALS,
  CONTENT_STYLES,
  DURATION_OPTIONS,
  LANGUAGE_OPTIONS,
  type BusinessType,
  type ContentDraft,
  type GeneratorFormValues,
  type ProductionPackage,
} from '../types/studio';

type PackageTabId =
  | 'ide'
  | 'script'
  | 'storyboard'
  | 'image-prompt'
  | 'video-prompt'
  | 'audio-prompt'
  | 'caption'
  | 'seo';

const PACKAGE_TABS: Array<{ id: PackageTabId; label: string }> = [
  { id: 'ide', label: 'Ide' },
  { id: 'script', label: 'Script' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'image-prompt', label: 'Image Prompt' },
  { id: 'video-prompt', label: 'Video Prompt' },
  { id: 'audio-prompt', label: 'Audio Prompt' },
  { id: 'caption', label: 'Caption' },
  { id: 'seo', label: 'SEO' },
];

const ENGINE_PLATFORMS = [
  'TikTok',
  'Instagram Reels',
  'YouTube Shorts',
  'Facebook Reels',
] as const;

interface ProductionEnginePageProps {
  initialForm: GeneratorFormValues;
  drafts: ContentDraft[];
  isD1Mode: boolean;
  onFormChange: (next: GeneratorFormValues) => void;
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<ContentDraft | null>;
  onDeleteDraft: (id: string) => Promise<void>;
  onRefreshProjects: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ProductionEnginePage({
  initialForm,
  drafts,
  isD1Mode,
  onFormChange,
  onSaveDraft,
  onDeleteDraft,
  onRefreshProjects,
  onNotify,
}: ProductionEnginePageProps) {
  const [businessType, setBusinessType] = useState<BusinessType>(initialForm.businessType);
  const [topic, setTopic] = useState(initialForm.topic);
  const [primaryPlatform, setPrimaryPlatform] = useState<string>(
    initialForm.platform === 'Instagram'
      ? 'Instagram Reels'
      : initialForm.platform === 'YouTube'
        ? 'YouTube Shorts'
        : initialForm.platform === 'Facebook'
          ? 'Facebook Reels'
          : 'TikTok'
  );
  const [targetAudience, setTargetAudience] = useState(initialForm.targetAudience);
  const [language, setLanguage] = useState(initialForm.language);
  const [duration, setDuration] = useState(initialForm.duration);
  const [visualStyle, setVisualStyle] = useState(initialForm.contentStyle);
  const [contentGoal, setContentGoal] = useState(initialForm.contentGoal);
  const [sceneCount, setSceneCount] = useState(5);
  const [linkProjectId, setLinkProjectId] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activePackage, setActivePackage] = useState<ProductionPackage | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeApproved, setActiveApproved] = useState(false);
  const [activeStatus, setActiveStatus] = useState<ContentDraft['status']>('Ide');

  const [activeTab, setActiveTab] = useState<PackageTabId>('ide');
  const [editing, setEditing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<'all' | 'draft' | 'approved'>('all');

  const savedPackages = useMemo(() => {
    const withPkg = drafts.filter((d) => Boolean(d.seoMetadata?.productionPackage));
    if (listFilter === 'draft') return withPkg.filter((d) => !d.ownerApproved);
    if (listFilter === 'approved') return withPkg.filter((d) => d.ownerApproved);
    return withPkg;
  }, [drafts, listFilter]);

  const totalSavedPackages = useMemo(
    () => drafts.filter((d) => Boolean(d.seoMetadata?.productionPackage)).length,
    [drafts]
  );

  const linkedDraft = useMemo(
    () => (activeProjectId ? drafts.find((d) => d.id === activeProjectId) ?? null : null),
    [drafts, activeProjectId]
  );

  function handleBusinessChange(next: BusinessType) {
    setBusinessType(next);
    const preset = BUSINESS_DEFAULTS[next];
    setTargetAudience(preset.targetAudience);
    setLanguage(preset.language);
    setDuration(preset.duration);
    setVisualStyle(preset.contentStyle);
    setContentGoal(preset.contentGoal);
    setPrimaryPlatform(
      preset.platform === 'Instagram'
        ? 'Instagram Reels'
        : preset.platform === 'YouTube'
          ? 'YouTube Shorts'
          : preset.platform === 'Facebook'
            ? 'Facebook Reels'
            : 'TikTok'
    );
    onFormChange({ ...preset, topic });
  }

  function handleLoadSaved(draft: ContentDraft) {
    const pkg = draft.seoMetadata?.productionPackage;
    if (!pkg) return;
    setActivePackage({ ...pkg, projectId: draft.id });
    setActiveProjectId(draft.id);
    setActiveApproved(Boolean(draft.ownerApproved));
    setActiveStatus(draft.status);
    setBusinessType(pkg.input.businessType);
    setTopic(pkg.input.topic);
    setPrimaryPlatform(pkg.input.primaryPlatform);
    setTargetAudience(pkg.input.targetAudience);
    setLanguage(pkg.input.language);
    setDuration(pkg.input.duration);
    setVisualStyle(pkg.input.visualStyle);
    setContentGoal(pkg.input.contentGoal);
    setEditing(false);
    setError(null);
    setConfirmDeleteId(null);
  }

  function handleNewEmpty() {
    setActivePackage(null);
    setActiveProjectId(null);
    setActiveApproved(false);
    setActiveStatus('Ide');
    setEditing(false);
    setError(null);
    setConfirmDeleteId(null);
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError('Tuliskan topik atau ide konten terlebih dahulu.');
      return;
    }
    setGenerating(true);
    setError(null);
    setEditing(false);

    try {
      const res = await callProductionEngine({
        businessType,
        topic: cleanTopic,
        primaryPlatform,
        targetAudience,
        language,
        duration,
        visualStyle,
        contentGoal,
        sceneCount,
        projectId: linkProjectId || null,
      });

      const generatedPkg = res.package;
      setActivePackage(generatedPkg);
      setActiveTab('ide');

      if (isD1Mode && res.project) {
        setActiveProjectId(res.project.id);
        setActiveApproved(Boolean(res.project.ownerApproved));
        setActiveStatus(res.project.status);
        await onRefreshProjects();
        onNotify(
          'success',
          'Paket produksi lengkap dibuat dan tersimpan ke Cloudflare D1 sebagai Draft (belum disetujui).'
        );
      } else {
        setActiveProjectId(null);
        setActiveApproved(false);
        setActiveStatus('Ide');
        onNotify(
          'success',
          'Paket produksi lengkap dibuat. Klik Simpan untuk menyimpan sebagai Draft.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghasilkan paket produksi.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleSavePackage(override?: {
    pkg?: ProductionPackage;
    ownerApproved?: boolean;
    status?: ContentDraft['status'];
    toastMessage?: string;
  }) {
    const pkg = override?.pkg ?? activePackage;
    if (!pkg) return;

    const approved = override?.ownerApproved ?? activeApproved;
    const status = override?.status ?? (approved ? 'Menunggu Persetujuan' : activeStatus);

    setSaving(true);
    try {
      const payload = productionPackageToDraftPayload(pkg, {
        existingDraft: linkedDraft,
        ownerApproved: approved,
        status,
      });
      const saved = await onSaveDraft(payload);
      if (saved?.id) {
        setActiveProjectId(saved.id);
        setActivePackage((prev) => (prev ? { ...prev, projectId: saved.id } : prev));
      }
      setActiveApproved(approved);
      setActiveStatus(status);
      setEditing(false);
      onNotify(
        'success',
        override?.toastMessage ||
          (isD1Mode
            ? 'Perubahan paket produksi disimpan ke Cloudflare D1.'
            : 'Paket produksi disimpan ke penyimpanan lokal (mode preview).')
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan paket produksi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePackage(projectId: string) {
    try {
      await onDeleteDraft(projectId);
      if (activeProjectId === projectId) {
        handleNewEmpty();
      }
      setConfirmDeleteId(null);
      onNotify('info', 'Paket produksi dihapus.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus paket produksi.');
    }
  }

  function handleExportTxt() {
    if (!activePackage) return;
    const text = formatProductionPackageAsTxt(activePackage, {
      projectId: activeProjectId,
      status: activeStatus,
      ownerApproved: activeApproved,
    });
    triggerFileDownload(
      `paket-produksi-${activePackage.contentId}.txt`,
      text,
      'text/plain;charset=utf-8'
    );
    onNotify('success', 'Paket produksi diekspor sebagai file TXT.');
  }

  function handleExportJson() {
    if (!activePackage) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      projectId: activeProjectId,
      contentId: activePackage.contentId,
      status: activeApproved ? 'Disetujui Pemilik (Manual)' : `Draft (${activeStatus})`,
      ownerApproved: activeApproved,
      package: activePackage,
    };
    triggerFileDownload(
      `paket-produksi-${activePackage.contentId}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    onNotify('success', 'Paket produksi diekspor sebagai file JSON.');
  }

  async function handleCopy(label: string, text: string) {
    const ok = await copyTextToClipboard(text);
    onNotify(ok ? 'success' : 'error', ok ? `${label} disalin.` : 'Gagal menyalin teks.');
  }

  function patchPackage(updater: (prev: ProductionPackage) => ProductionPackage) {
    setActivePackage((prev) => (prev ? updater(prev) : prev));
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            AI Content Production Engine
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Ubah satu ide menjadi paket konten siap produksi untuk TikTok, Instagram Reels, YouTube
            Shorts, dan Facebook Reels dalam satu tempat. Semua hasil dimulai sebagai draft hingga
            Anda setujui secara manual.
          </p>
        </div>

        <button
          type="button"
          onClick={handleNewEmpty}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Paket Baru
        </button>
      </header>

      {/* Saved Packages Browser */}
      {totalSavedPackages > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#0B162C]">
                Paket Produksi Tersimpan ({totalSavedPackages})
              </h2>
              <p className="text-xs text-slate-500">
                Terhubung ke tabel <span className="font-mono">projects</span>,{' '}
                <span className="font-mono">ideas</span>, <span className="font-mono">scripts</span>
                , dan <span className="font-mono">prompts</span>{' '}
                {isD1Mode ? 'di Cloudflare D1.' : 'pada penyimpanan lokal preview.'}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'draft', label: 'Draft' },
                  { id: 'approved', label: 'Disetujui' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setListFilter(f.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    listFilter === f.id
                      ? 'bg-white text-[#0B162C] shadow-sm'
                      : 'text-slate-600 hover:text-[#0B162C]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {savedPackages.length === 0 ? (
            <p className="py-3 text-xs text-slate-500">
              Tidak ada paket produksi pada filter ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {savedPackages.map((draft) => {
                const pkg = draft.seoMetadata?.productionPackage;
                const isSelected = activeProjectId === draft.id;
                return (
                  <div
                    key={draft.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-2.5 px-2 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSaved(draft)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium text-[#0B162C]">{draft.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span>{draft.businessType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{draft.platform}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {pkg?.contentId || draft.seoMetadata?.contentId || draft.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            draft.ownerApproved ? 'font-medium text-emerald-700' : 'text-amber-700'
                          }
                        >
                          {draft.ownerApproved ? 'Disetujui' : 'Draft'}
                        </span>
                      </p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(draft)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Buka
                      </button>
                      {confirmDeleteId === draft.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDeletePackage(draft.id)}
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                          >
                            Hapus Permanen
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                            aria-label="Batal hapus"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(draft.id)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:text-red-600"
                          aria-label={`Hapus ${draft.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 1. INPUT KONTEN */}
      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B162C]">
              1. Input Konten
            </h2>
            <p className="text-xs text-slate-500">
              Satu topik akan dikembangkan menjadi naskah, storyboard, prompt visual, prompt audio,
              4 versi platform berbeda, dan metadata SEO.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Jenis Bisnis</label>
            <select
              value={businessType}
              onChange={(e) => handleBusinessChange(e.target.value as BusinessType)}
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
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Platform Fokus Utama
            </label>
            <select
              value={primaryPlatform}
              onChange={(e) => setPrimaryPlatform(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {ENGINE_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Bahasa</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Durasi</label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {DURATION_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 lg:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Topik atau Ide Konten
            </label>
            <textarea
              rows={3}
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Contoh: Dispenser sabun otomatis dapur minimalis anti-berantakan untuk konten affiliate faceless, atau video iklan kopi susu gula aren UMKM, atau ambience hujan di perpustakaan kayu klasik USA 2 jam."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Target Audiens</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Gaya Visual</label>
            <select
              value={visualStyle}
              onChange={(e) => setVisualStyle(e.target.value)}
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Tujuan Konten</label>
            <select
              value={contentGoal}
              onChange={(e) => setContentGoal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {CONTENT_GOALS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Jumlah Adegan Storyboard
            </label>
            <select
              value={sceneCount}
              onChange={(e) => setSceneCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            >
              {[3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} adegan
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Relasi Proyek (opsional)
            </label>
            <select
              value={linkProjectId}
              onChange={(e) => setLinkProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Buat proyek baru otomatis di database</option>
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.id})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Layers className="h-4 w-4" />
              )}
              {generating ? 'Menyusun Paket...' : 'Hasilkan Paket Produksi'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}
      </form>

      {/* Empty state */}
      {!activePackage && !generating && (
        <section className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="font-display text-base font-semibold text-[#0B162C]">
            Belum ada paket produksi aktif
          </p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-500">
            Isi form Input Konten di atas lalu klik <strong>Hasilkan Paket Produksi</strong>, atau
            buka salah satu paket yang sudah tersimpan.
          </p>
        </section>
      )}

      {/* Loading skeleton */}
      {generating && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3 text-sm font-medium text-[#0B162C]">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>
              Sedang menyusun Ide, Script, Storyboard, Prompt Visual, Prompt Audio, 4 Adaptasi
              Platform, dan SEO...
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Proses ini biasanya membutuhkan 10–25 detik karena menyusun seluruh paket secara
            terstruktur.
          </p>
        </section>
      )}

      {/* 8. PRODUCTION PACKAGE */}
      {activePackage && !generating && (
        <section className="rounded-xl border border-slate-200 bg-white">
          {/* Package header & controls */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-5 sm:p-6">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span className="font-mono text-[11px] tabular-nums">
                  Content ID: {activePackage.contentId}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] tabular-nums">
                  Project ID: {activeProjectId || activePackage.projectId || 'Belum disimpan'}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    activeApproved ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'
                  }
                >
                  {activeApproved ? 'Disetujui Pemilik (Manual)' : 'Draft — Belum Disetujui'}
                </span>
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#0B162C]">
                {activePackage.planner.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {activePackage.honestyNotice}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" />
                {editing ? 'Selesai Edit' : 'Edit'}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePackage()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B162C] px-3 py-2 text-xs font-medium text-white hover:bg-[#16294f] disabled:opacity-50 whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Simpan
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSavePackage({
                    ownerApproved: !activeApproved,
                    status: !activeApproved ? 'Menunggu Persetujuan' : 'Ide',
                    toastMessage: !activeApproved
                      ? 'Paket disetujui secara manual. Tidak ada publikasi otomatis.'
                      : 'Status dikembalikan ke Draft.',
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap ${
                  activeApproved
                    ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {activeApproved ? 'Kembalikan ke Draft' : 'Setujui Paket'}
              </button>

              <button
                type="button"
                onClick={handleExportTxt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                Ekspor TXT
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileJson className="h-3.5 w-3.5" />
                Ekspor JSON
              </button>

              {activeProjectId && (
                confirmDeleteId === activeProjectId ? (
                  <button
                    type="button"
                    onClick={() => void handleDeletePackage(activeProjectId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Konfirmasi Hapus
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeProjectId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )
              )}
            </div>
          </div>

          {/* 8 Tabs */}
          <div className="overflow-x-auto border-b border-slate-200 px-5 sm:px-6">
            <nav className="flex gap-1 py-2" aria-label="Tab paket produksi">
              {PACKAGE_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B162C]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Tab content */}
          <div className="space-y-5 p-5 sm:p-6">
            {activeTab === 'ide' && (
              <div className="space-y-4">
                <EditableBlock
                  label="Judul Konten"
                  value={activePackage.planner.title}
                  editing={editing}
                  onCopy={() => void handleCopy('Judul', activePackage.planner.title)}
                  onChange={(v) =>
                    patchPackage((p) => ({ ...p, planner: { ...p.planner, title: v } }))
                  }
                />
                <EditableBlock
                  label="Ringkasan Ide"
                  value={activePackage.planner.ideaSummary}
                  editing={editing}
                  multiline
                  onCopy={() => void handleCopy('Ringkasan ide', activePackage.planner.ideaSummary)}
                  onChange={(v) =>
                    patchPackage((p) => ({ ...p, planner: { ...p.planner, ideaSummary: v } }))
                  }
                />
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <EditableBlock
                    label="Sudut Pandang Konten"
                    value={activePackage.planner.contentAngle}
                    editing={editing}
                    multiline
                    onChange={(v) =>
                      patchPackage((p) => ({ ...p, planner: { ...p.planner, contentAngle: v } }))
                    }
                  />
                  <EditableBlock
                    label="Target Audiens Spesifik"
                    value={activePackage.planner.targetAudienceRefined}
                    editing={editing}
                    multiline
                    onChange={(v) =>
                      patchPackage((p) => ({
                        ...p,
                        planner: { ...p.planner, targetAudienceRefined: v },
                      }))
                    }
                  />
                </div>
                <EditableBlock
                  label="Hook Pembuka Utama"
                  value={activePackage.planner.openingHook}
                  editing={editing}
                  multiline
                  onCopy={() => void handleCopy('Hook', activePackage.planner.openingHook)}
                  onChange={(v) =>
                    patchPackage((p) => ({ ...p, planner: { ...p.planner, openingHook: v } }))
                  }
                />
                <div className="border-t border-slate-100 pt-4">
                  <p className="mb-2 text-xs font-semibold text-[#0B162C]">Alternatif Hook</p>
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {activePackage.planner.hookAlternatives.map((h, idx) => (
                      <li key={idx} className="flex items-start justify-between gap-3">
                        <span className="leading-relaxed">
                          <span className="mr-2 font-mono text-xs text-slate-400 tabular-nums">
                            {idx + 1}.
                          </span>
                          {h}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`Hook ${idx + 1}`, h)}
                          className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="Salin hook"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <EditableBlock
                    label="Tujuan Konten"
                    value={activePackage.planner.goalSummary}
                    editing={editing}
                    multiline
                    onChange={(v) =>
                      patchPackage((p) => ({ ...p, planner: { ...p.planner, goalSummary: v } }))
                    }
                  />
                  <EditableBlock
                    label="CTA Utama"
                    value={activePackage.planner.primaryCta}
                    editing={editing}
                    multiline
                    onChange={(v) =>
                      patchPackage((p) => ({ ...p, planner: { ...p.planner, primaryCta: v } }))
                    }
                  />
                </div>
                <EditableBlock
                  label="Catatan Riset & Konteks"
                  value={activePackage.planner.researchNotes}
                  editing={editing}
                  multiline
                  onChange={(v) =>
                    patchPackage((p) => ({ ...p, planner: { ...p.planner, researchNotes: v } }))
                  }
                />
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-[#0B162C]">Fakta vs Ide Kreatif: </strong>
                  {activePackage.planner.factVsIdeaNote}
                </div>
              </div>
            )}

            {activeTab === 'script' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Estimasi durasi total:{' '}
                    <span className="font-mono text-slate-800 tabular-nums">
                      {activePackage.scriptWriter.totalDuration}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopy('Script lengkap', activePackage.scriptWriter.fullScript)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Salin Script
                  </button>
                </div>
                <EditableBlock
                  label="Naskah Lengkap"
                  value={activePackage.scriptWriter.fullScript}
                  editing={editing}
                  multiline
                  rows={10}
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      scriptWriter: { ...p.scriptWriter, fullScript: v },
                    }))
                  }
                />
                <EditableBlock
                  label="Catatan Storytelling & Ritme"
                  value={activePackage.scriptWriter.storytellingNotes}
                  editing={editing}
                  multiline
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      scriptWriter: { ...p.scriptWriter, storytellingNotes: v },
                    }))
                  }
                />
              </div>
            )}

            {activeTab === 'storyboard' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Setiap adegan dilengkapi durasi, narasi, dialog (bila relevan), subtitle siap
                  layar, teks layar, dan arahan visual.
                </p>
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {activePackage.scriptWriter.scenes.map((scene, idx) => (
                    <div key={scene.sceneNumber} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-[#0B162C]">
                          Adegan {scene.sceneNumber}{' '}
                          <span className="ml-1 font-mono text-xs font-normal text-slate-500 tabular-nums">
                            · {scene.duration}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `Adegan ${scene.sceneNumber}`,
                              `Adegan ${scene.sceneNumber} (${scene.duration})\nVisual: ${scene.visualDirection}\nNarasi: ${scene.narration}\nDialog: ${scene.dialogue}\nSubtitle: ${scene.subtitle}\nTeks Layar: ${scene.onScreenText}`
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Salin
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <EditableBlock
                          label="Arahan Visual"
                          value={scene.visualDirection}
                          editing={editing}
                          multiline
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], visualDirection: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Narasi"
                          value={scene.narration}
                          editing={editing}
                          multiline
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], narration: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Dialog"
                          value={scene.dialogue}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], dialogue: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Subtitle"
                          value={scene.subtitle}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], subtitle: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Teks di Layar"
                          value={scene.onScreenText}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], onScreenText: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Durasi"
                          value={scene.duration}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.scriptWriter.scenes];
                              scenes[idx] = { ...scenes[idx], duration: v };
                              return { ...p, scriptWriter: { ...p.scriptWriter, scenes } };
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'image-prompt' && (
              <div className="space-y-4">
                <EditableBlock
                  label="Panduan Konsistensi Karakter, Objek & Suasana"
                  value={activePackage.visualGenerator.consistencyGuide}
                  editing={editing}
                  multiline
                  onCopy={() =>
                    void handleCopy(
                      'Panduan konsistensi',
                      activePackage.visualGenerator.consistencyGuide
                    )
                  }
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      visualGenerator: { ...p.visualGenerator, consistencyGuide: v },
                    }))
                  }
                />
                <p className="text-xs text-slate-500">
                  Prompt di bawah adalah teks instruksi untuk generator gambar eksternal — belum
                  berupa file gambar jadi.
                </p>
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {activePackage.visualGenerator.scenes.map((scene, idx) => (
                    <div key={scene.sceneNumber} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-[#0B162C]">
                          Adegan {scene.sceneNumber}: {scene.sceneLabel}{' '}
                          <span className="ml-1 font-mono text-xs font-normal text-slate-500">
                            · Rasio {scene.aspectRatio}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `Prompt gambar adegan ${scene.sceneNumber}`,
                              scene.imagePromptEn
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Salin Prompt
                        </button>
                      </div>
                      <EditableBlock
                        label="Prompt Gambar (English)"
                        value={scene.imagePromptEn}
                        editing={editing}
                        multiline
                        mono
                        onChange={(v) =>
                          patchPackage((p) => {
                            const scenes = [...p.visualGenerator.scenes];
                            scenes[idx] = { ...scenes[idx], imagePromptEn: v };
                            return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                          })
                        }
                      />
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <EditableBlock
                          label="Kamera"
                          value={scene.cameraDescription}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.visualGenerator.scenes];
                              scenes[idx] = { ...scenes[idx], cameraDescription: v };
                              return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Pencahayaan"
                          value={scene.lighting}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.visualGenerator.scenes];
                              scenes[idx] = { ...scenes[idx], lighting: v };
                              return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Negative Prompt"
                          value={scene.negativePrompt}
                          editing={editing}
                          mono
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.visualGenerator.scenes];
                              scenes[idx] = { ...scenes[idx], negativePrompt: v };
                              return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'video-prompt' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Gunakan prompt image-to-video di bawah bersama gambar hasil dari tab Image Prompt
                  pada generator video eksternal pilihan Anda.
                </p>
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {activePackage.visualGenerator.scenes.map((scene, idx) => (
                    <div key={scene.sceneNumber} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-[#0B162C]">
                          Adegan {scene.sceneNumber}: {scene.sceneLabel}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `Prompt video adegan ${scene.sceneNumber}`,
                              scene.videoPromptEn
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Salin Prompt
                        </button>
                      </div>
                      <EditableBlock
                        label="Prompt Image-to-Video (English)"
                        value={scene.videoPromptEn}
                        editing={editing}
                        multiline
                        mono
                        onChange={(v) =>
                          patchPackage((p) => {
                            const scenes = [...p.visualGenerator.scenes];
                            scenes[idx] = { ...scenes[idx], videoPromptEn: v };
                            return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                          })
                        }
                      />
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <EditableBlock
                          label="Gerakan Objek"
                          value={scene.objectMotion}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.visualGenerator.scenes];
                              scenes[idx] = { ...scenes[idx], objectMotion: v };
                              return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                            })
                          }
                        />
                        <EditableBlock
                          label="Pergerakan Kamera"
                          value={scene.cameraDescription}
                          editing={editing}
                          onChange={(v) =>
                            patchPackage((p) => {
                              const scenes = [...p.visualGenerator.scenes];
                              scenes[idx] = { ...scenes[idx], cameraDescription: v };
                              return { ...p, visualGenerator: { ...p.visualGenerator, scenes } };
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'audio-prompt' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Seluruh output di tab ini adalah prompt & arahan produksi audio, bukan file audio
                  jadi. Pastikan sumber suara bebas hak cipta sebelum diunggah.
                </p>
                <EditableBlock
                  label="Rekomendasi Suasana Audio"
                  value={activePackage.audioGenerator.audioMoodRecommendation}
                  editing={editing}
                  multiline
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      audioGenerator: { ...p.audioGenerator, audioMoodRecommendation: v },
                    }))
                  }
                />
                <EditableBlock
                  label="Prompt Musik Orisinal (English)"
                  value={activePackage.audioGenerator.musicPromptEn}
                  editing={editing}
                  multiline
                  mono
                  onCopy={() =>
                    void handleCopy('Prompt musik', activePackage.audioGenerator.musicPromptEn)
                  }
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      audioGenerator: { ...p.audioGenerator, musicPromptEn: v },
                    }))
                  }
                />
                <EditableBlock
                  label="Prompt ASMR (English)"
                  value={activePackage.audioGenerator.asmrPromptEn}
                  editing={editing}
                  multiline
                  mono
                  onCopy={() =>
                    void handleCopy('Prompt ASMR', activePackage.audioGenerator.asmrPromptEn)
                  }
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      audioGenerator: { ...p.audioGenerator, asmrPromptEn: v },
                    }))
                  }
                />
                <EditableBlock
                  label="Arahan Voice-Over"
                  value={activePackage.audioGenerator.voiceOverDirection}
                  editing={editing}
                  multiline
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      audioGenerator: { ...p.audioGenerator, voiceOverDirection: v },
                    }))
                  }
                />
                <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[#0B162C]">Sound Effects (SFX)</p>
                    <ul className="space-y-1 text-sm text-slate-700">
                      {activePackage.audioGenerator.soundEffects.map((sfx, i) => (
                        <li key={i}>
                          <span className="mr-2 font-mono text-xs text-slate-400 tabular-nums">
                            {i + 1}.
                          </span>
                          {sfx}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[#0B162C]">
                      Checklist Hak Cipta
                    </p>
                    <ul className="space-y-1 text-sm text-slate-700">
                      {activePackage.audioGenerator.copyrightNotes.map((note, i) => (
                        <li key={i}>
                          <span className="mr-2 text-slate-400">·</span>
                          {note}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'caption' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Empat versi platform disusun berbeda (hook, struktur, caption, CTA, dan hashtag
                  masing-masing).
                </p>
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {activePackage.platformAdapter.map((ver, idx) => (
                    <article
                      key={ver.platform}
                      className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/40 p-4"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <div>
                          <h3 className="font-display text-sm font-semibold text-[#0B162C]">
                            {ver.platform}
                          </h3>
                          <p className="text-xs text-slate-500">{ver.formatNote}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              `Caption ${ver.platform}`,
                              `${ver.caption}\n\n${ver.cta}\n\n${ver.hashtags.join(' ')}`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-3 w-3" />
                          Salin
                        </button>
                      </div>
                      <EditableBlock
                        label="Hook"
                        value={ver.hook}
                        editing={editing}
                        multiline
                        onChange={(v) =>
                          patchPackage((p) => {
                            const next = [...p.platformAdapter];
                            next[idx] = { ...next[idx], hook: v };
                            return { ...p, platformAdapter: next };
                          })
                        }
                      />
                      <EditableBlock
                        label="Struktur"
                        value={ver.structure}
                        editing={editing}
                        multiline
                        onChange={(v) =>
                          patchPackage((p) => {
                            const next = [...p.platformAdapter];
                            next[idx] = { ...next[idx], structure: v };
                            return { ...p, platformAdapter: next };
                          })
                        }
                      />
                      <EditableBlock
                        label="Caption"
                        value={ver.caption}
                        editing={editing}
                        multiline
                        onChange={(v) =>
                          patchPackage((p) => {
                            const next = [...p.platformAdapter];
                            next[idx] = { ...next[idx], caption: v };
                            return { ...p, platformAdapter: next };
                          })
                        }
                      />
                      <EditableBlock
                        label="CTA"
                        value={ver.cta}
                        editing={editing}
                        onChange={(v) =>
                          patchPackage((p) => {
                            const next = [...p.platformAdapter];
                            next[idx] = { ...next[idx], cta: v };
                            return { ...p, platformAdapter: next };
                          })
                        }
                      />
                      <EditableBlock
                        label="Hashtag"
                        value={ver.hashtags.join(' ')}
                        editing={editing}
                        mono
                        onChange={(v) =>
                          patchPackage((p) => {
                            const next = [...p.platformAdapter];
                            next[idx] = {
                              ...next[idx],
                              hashtags: v
                                .split(/[\s,]+/)
                                .map((t) => t.trim())
                                .filter(Boolean),
                            };
                            return { ...p, platformAdapter: next };
                          })
                        }
                      />
                    </article>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'seo' && (
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B162C]">Variasi Judul</p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('Daftar judul', activePackage.seo.titles.join('\n'))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Salin Semua
                    </button>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-800">
                    {activePackage.seo.titles.map((t, i) => (
                      <li key={i} className="flex items-start justify-between gap-2">
                        <span>
                          <span className="mr-2 font-mono text-xs text-slate-400 tabular-nums">
                            {i + 1}.
                          </span>
                          {t}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`Judul ${i + 1}`, t)}
                          className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="Salin judul"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <EditableBlock
                  label="Deskripsi SEO"
                  value={activePackage.seo.description}
                  editing={editing}
                  multiline
                  rows={5}
                  onCopy={() => void handleCopy('Deskripsi SEO', activePackage.seo.description)}
                  onChange={(v) =>
                    patchPackage((p) => ({ ...p, seo: { ...p.seo, description: v } }))
                  }
                />

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <EditableBlock
                    label="Keyword Utama (pisahkan dengan koma)"
                    value={activePackage.seo.primaryKeywords.join(', ')}
                    editing={editing}
                    onChange={(v) =>
                      patchPackage((p) => ({
                        ...p,
                        seo: {
                          ...p.seo,
                          primaryKeywords: v
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                        },
                      }))
                    }
                  />
                  <EditableBlock
                    label="Long-Tail Keyword (pisahkan dengan koma)"
                    value={activePackage.seo.longTailKeywords.join(', ')}
                    editing={editing}
                    onChange={(v) =>
                      patchPackage((p) => ({
                        ...p,
                        seo: {
                          ...p.seo,
                          longTailKeywords: v
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                        },
                      }))
                    }
                  />
                </div>

                <EditableBlock
                  label="Hashtag SEO"
                  value={activePackage.seo.hashtags.join(' ')}
                  editing={editing}
                  mono
                  onCopy={() =>
                    void handleCopy('Hashtag SEO', activePackage.seo.hashtags.join(' '))
                  }
                  onChange={(v) =>
                    patchPackage((p) => ({
                      ...p,
                      seo: {
                        ...p.seo,
                        hashtags: v
                          .split(/[\s,]+/)
                          .map((x) => x.trim())
                          .filter(Boolean),
                      },
                    }))
                  }
                />

                <div className="border-t border-slate-100 pt-4">
                  <p className="mb-2 text-xs font-semibold text-[#0B162C]">Konsep Thumbnail</p>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activePackage.seo.thumbnailConcepts.map((c, i) => (
                      <div key={i} className="space-y-1.5 rounded-lg border border-slate-200 p-3.5">
                        <p className="text-xs font-semibold text-[#0B162C]">
                          Konsep {i + 1}: {c.overlayText}
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600">
                          {c.visualDescription}
                        </p>
                        <p className="text-xs text-slate-500">Fokus: {c.focalNote}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  {activePackage.seo.seoHonestyNote}
                </div>
              </div>
            )}
          </div>

          {/* Footer export reminder */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-600 sm:px-6">
            <span>
              Tidak ada publikasi otomatis. Unggah manual setelah Anda meninjau dan menyetujui
              seluruh konten.
            </span>
            <button
              type="button"
              onClick={handleExportTxt}
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh Ringkasan TXT
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

interface EditableBlockProps {
  label: string;
  value: string;
  editing: boolean;
  multiline?: boolean;
  rows?: number;
  mono?: boolean;
  onCopy?: () => void;
  onChange: (value: string) => void;
}

function EditableBlock({
  label,
  value,
  editing,
  multiline,
  rows = 3,
  mono,
  onCopy,
  onChange,
}: EditableBlockProps) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-500">{label}</label>
        {onCopy && !editing && (
          <button
            type="button"
            onClick={onCopy}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            <Copy className="h-3 w-3" />
            Salin
          </button>
        )}
      </div>
      {editing ? (
        multiline ? (
          <textarea
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none ${
              mono ? 'font-mono text-xs' : ''
            }`}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none ${
              mono ? 'font-mono text-xs' : ''
            }`}
          />
        )
      ) : (
        <p
          className={`whitespace-pre-wrap text-sm leading-relaxed text-slate-800 ${
            mono ? 'rounded-lg bg-slate-50 p-3 font-mono text-xs' : ''
          }`}
        >
          {value || '-'}
        </p>
      )}
    </div>
  );
}
