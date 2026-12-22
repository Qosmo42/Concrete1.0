import { useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  FilePenLine,
  Layers,
  Loader2,
} from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import {
  callAdaptPlatforms,
  callGenerateScript,
  copyTextToClipboard,
  type ScriptApiResponse,
} from '../lib/api';
import type {
  ContentDraft,
  GeneratorFormValues,
  PlatformAdaptation,
} from '../types/studio';

interface ScriptWriterPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ScriptWriterPage({
  initialForm,
  onFormChange,
  onSaveDraft,
  onNotify,
}: ScriptWriterPageProps) {
  const [includeAdaptation, setIncludeAdaptation] = useState(true);
  const [loading, setLoading] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptData, setScriptData] = useState<ScriptApiResponse | null>(null);
  const [selectedHookIdx, setSelectedHookIdx] = useState(0);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateScript(initialForm, includeAdaptation);
      setScriptData(data);
      setSelectedHookIdx(0);
      onNotify('success', 'Naskah dan storyboard berhasil dibuat. Silakan tinjau & edit.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat naskah.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleAdaptOnly() {
    if (!scriptData) return;
    setAdapting(true);
    setError(null);
    try {
      const sourceText = `Judul: ${scriptData.title}\nHook: ${scriptData.hookOptions[selectedHookIdx] || ''}\nNaskah:\n${scriptData.fullScript}\nCTA: ${scriptData.cta}`;
      const res = await callAdaptPlatforms(initialForm, sourceText);
      setScriptData({ ...scriptData, platformAdaptations: res.adaptations });
      onNotify('success', 'Adaptasi 4 platform berhasil diperbarui.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengadaptasi platform.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setAdapting(false);
    }
  }

  function formatFullExport(s: ScriptApiResponse): string {
    const hook = s.hookOptions[selectedHookIdx] || s.hookOptions[0] || '';
    return [
      `JUDUL: ${s.title}`,
      `ESTIMASI DURASI: ${s.estimatedDuration}`,
      '',
      `HOOK 3 DETIK TERPILIH:\n${hook}`,
      '',
      `NASKAH LENGKAP:\n${s.fullScript}`,
      '',
      `CTA:\n${s.cta}`,
      '',
      `STORYBOARD:`,
      ...s.storyboard.map(
        (sc) =>
          `Adegan ${sc.sceneNumber} (${sc.duration})\n- Visual: ${sc.visual}\n- Teks Layar: ${sc.onScreenText}\n- Narasi: ${sc.voiceOver}\n- Audio: ${sc.audioNote}`
      ),
      ...(s.platformAdaptations.length > 0
        ? [
            '',
            'ADAPTASI 4 PLATFORM:',
            ...s.platformAdaptations.map(
              (a) =>
                `[${a.platform}] (${a.formatAndDuration})\nHook: ${a.hook}\nStruktur: ${a.structure}\nGaya: ${a.styleAndTone}\nCTA: ${a.cta}`
            ),
          ]
        : []),
    ].join('\n');
  }

  async function handleCopyAll() {
    if (!scriptData) return;
    const ok = await copyTextToClipboard(formatFullExport(scriptData));
    onNotify(ok ? 'success' : 'error', ok ? 'Naskah & storyboard disalin.' : 'Gagal menyalin.');
  }

  function handleSave() {
    if (!scriptData) return;
    const activeHook = scriptData.hookOptions[selectedHookIdx] || scriptData.hookOptions[0] || '';
    onSaveDraft({
      title: scriptData.title,
      businessType: initialForm.businessType,
      platform: initialForm.platform,
      status: 'Naskah Selesai',
      niche: initialForm.niche,
      language: initialForm.language,
      targetAudience: initialForm.targetAudience,
      duration: scriptData.estimatedDuration || initialForm.duration,
      contentStyle: initialForm.contentStyle,
      contentGoal: initialForm.contentGoal,
      hook: activeHook,
      script: scriptData.fullScript,
      cta: scriptData.cta,
      storyboard: scriptData.storyboard,
      platformAdaptations: scriptData.platformAdaptations,
      imagePrompts: '',
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [scriptData.title],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: scriptData.storytellingNotes,
      notes: 'Dibuat melalui Script Writer dan siap ditinjau sebelum produksi aset.',
      ownerApproved: false,
    });
    onNotify('success', 'Naskah disimpan ke Manajemen Produksi dengan status Naskah Selesai.');
  }

  function updateAdaptation(idx: number, field: keyof PlatformAdaptation, value: string) {
    if (!scriptData) return;
    setScriptData({
      ...scriptData,
      platformAdaptations: scriptData.platformAdaptations.map((item, i) =>
        i === idx ? { ...item, [field]: value } : item
      ),
    });
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          Script Writer
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Susun naskah produksi faceless lengkap dengan hook 3 detik, storytelling, CTA, storyboard
          per adegan, dan adaptasi berbeda untuk empat platform.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Ide / Produk / Brief Naskah"
          topicPlaceholder="Tempel ide dari Generator Ide atau jelaskan produk / brief klien UMKM secara spesifik..."
          topicRequired
        />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includeAdaptation}
              onChange={(e) => setIncludeAdaptation(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Sertakan adaptasi 4 platform (TikTok, Instagram, YouTube, Facebook)
          </label>

          <button
            type="submit"
            disabled={loading || !initialForm.topic.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FilePenLine className="h-4 w-4" />
            )}
            {loading ? 'Menulis Naskah...' : 'Buat Naskah & Storyboard'}
          </button>
        </div>
      </form>

      {scriptData && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex-1 min-w-[240px]">
              <label className="text-xs font-medium text-slate-500">Judul Naskah</label>
              <input
                type="text"
                value={scriptData.title}
                onChange={(e) => setScriptData({ ...scriptData, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-display text-lg font-semibold text-[#0B162C] focus:border-blue-600 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Estimasi durasi: {scriptData.estimatedDuration} · {initialForm.platform}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={handleAdaptOnly}
                disabled={adapting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
              >
                {adapting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                Adaptasi 4 Platform
              </button>
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                Salin Semua
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B162C] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16294f] whitespace-nowrap"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Simpan ke Produksi
              </button>
            </div>
          </div>

          {/* 3-second hooks */}
          <div>
            <p className="mb-2 text-sm font-semibold text-[#0B162C]">
              Pilihan Hook 3 Detik Pertama (pilih satu untuk disimpan)
            </p>
            <div className="space-y-2">
              {scriptData.hookOptions.map((hook, idx) => (
                <label
                  key={idx}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                    selectedHookIdx === idx
                      ? 'border-blue-500 bg-blue-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="selected-hook"
                    checked={selectedHookIdx === idx}
                    onChange={() => setSelectedHookIdx(idx)}
                    className="mt-1 h-4 w-4 text-blue-600"
                  />
                  <span className="text-sm text-slate-800">{hook}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Editable script & CTA */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label className="mb-1.5 block text-sm font-semibold text-[#0B162C]">
                Naskah Lengkap (Dapat Diedit)
              </label>
              <textarea
                rows={9}
                value={scriptData.fullScript}
                onChange={(e) => setScriptData({ ...scriptData, fullScript: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#0B162C]">CTA</label>
                <textarea
                  rows={3}
                  value={scriptData.cta}
                  onChange={(e) => setScriptData({ ...scriptData, cta: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold text-slate-700">Catatan Storytelling</p>
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                  {scriptData.storytellingNotes}
                </p>
              </div>
            </div>
          </div>

          {/* Storyboard Table */}
          <div>
            <h3 className="mb-2.5 text-sm font-semibold text-[#0B162C]">
              Storyboard per Adegan (Tanpa Kamera)
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 w-16">Adegan</th>
                    <th className="px-3 py-2.5 w-24">Durasi</th>
                    <th className="px-3 py-2.5">Visual Faceless</th>
                    <th className="px-3 py-2.5">Teks Layar</th>
                    <th className="px-3 py-2.5">Narasi / Voice Over</th>
                    <th className="px-3 py-2.5">Audio / SFX</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scriptData.storyboard.map((sc) => (
                    <tr key={sc.sceneNumber} className="align-top">
                      <td className="px-3 py-3 font-mono font-semibold tabular-nums text-[#0B162C]">
                        #{sc.sceneNumber}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-600">
                        {sc.duration}
                      </td>
                      <td className="px-3 py-3 text-slate-800">{sc.visual}</td>
                      <td className="px-3 py-3 text-slate-700">{sc.onScreenText}</td>
                      <td className="px-3 py-3 text-slate-700">{sc.voiceOver}</td>
                      <td className="px-3 py-3 text-slate-600">{sc.audioNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4-Platform Adaptation Cards */}
          {scriptData.platformAdaptations.length > 0 && (
            <div className="border-t border-slate-200 pt-5">
              <h3 className="mb-3 text-sm font-semibold text-[#0B162C]">
                Adaptasi Spesifik 4 Platform
              </h3>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {scriptData.platformAdaptations.map((ad, idx) => (
                  <div
                    key={`${ad.platform}-${idx}`}
                    className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                      <h4 className="font-display text-sm font-semibold text-[#0B162C]">
                        {ad.platform}
                      </h4>
                      <span className="text-xs text-slate-500">{ad.formatAndDuration}</span>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Hook</p>
                      <textarea
                        rows={2}
                        value={ad.hook}
                        onChange={(e) => updateAdaptation(idx, 'hook', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Struktur & Alur</p>
                      <textarea
                        rows={2}
                        value={ad.structure}
                        onChange={(e) => updateAdaptation(idx, 'structure', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Gaya: </span>
                      {ad.styleAndTone}
                    </p>
                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-700">CTA: </span>
                      {ad.cta}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
