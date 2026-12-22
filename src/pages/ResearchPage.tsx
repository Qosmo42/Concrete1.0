import { useState } from 'react';
import { BookmarkPlus, Copy, Loader2, SearchCheck } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import { callResearch, copyTextToClipboard, type ResearchApiResponse } from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface ResearchPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ResearchPage({
  initialForm,
  onFormChange,
  onSaveDraft,
  onNotify,
}: ResearchPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchApiResponse | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callResearch(initialForm);
      setResult(data);
      onNotify('success', 'Lembar riset sudut pandang berhasil disusun.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyusun riset.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function formatResultText(r: ResearchApiResponse): string {
    return [
      `RINGKASAN RISET (${initialForm.businessType} · ${initialForm.platform})`,
      r.summary,
      '',
      'INSIGHT AUDIENS (HIPOTESIS)',
      ...r.audienceInsights.map((i) => `- ${i}`),
      '',
      'POLA UMUM YANG PERLU DIVERIFIKASI MANUAL',
      ...r.verifiedPatternsToCheck.map((p) => `- ${p.point}\n  Cara cek: ${p.howToVerify}`),
      '',
      'HIPOTESIS IDE KREATIF',
      ...r.creativeHypotheses.map((h) => `- ${h.angle} (${h.contentFormat}): ${h.whyWorthTesting}`),
      '',
      'CHECKLIST VERIFIKASI MANUAL',
      ...r.manualCheckChecklist.map((c) => `[ ] ${c}`),
      '',
      `CATATAN KEJUJURAN: ${r.honestyDisclaimer}`,
    ].join('\n');
  }

  async function handleCopy() {
    if (!result) return;
    const ok = await copyTextToClipboard(formatResultText(result));
    onNotify(ok ? 'success' : 'error', ok ? 'Hasil riset disalin.' : 'Gagal menyalin teks.');
  }

  function handleSave() {
    if (!result) return;
    onSaveDraft({
      title: `Riset: ${initialForm.topic || initialForm.niche}`.slice(0, 90),
      businessType: initialForm.businessType,
      platform: initialForm.platform,
      status: 'Ide',
      niche: initialForm.niche,
      language: initialForm.language,
      targetAudience: initialForm.targetAudience,
      duration: initialForm.duration,
      contentStyle: initialForm.contentStyle,
      contentGoal: initialForm.contentGoal,
      hook: '',
      script: '',
      cta: '',
      storyboard: [],
      platformAdaptations: [],
      imagePrompts: '',
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: formatResultText(result),
      notes: 'Harap verifikasi tren aktual sebelum produksi.',
      ownerApproved: false,
    });
    onNotify('success', 'Catatan riset disimpan ke Manajemen Produksi.');
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          Riset Tren
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Susun sudut pandang audiens dan hipotesis konten. Modul ini tidak mengarang volume
          pencarian atau statistik palsu dan memisahkan ide kreatif dari hal yang wajib dicek
          langsung di platform.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Fokus Riset / Produk / Tema"
          topicPlaceholder="Contoh: Peralatan meja kerja minimalis untuk WFH, atau tema ambience musim gugur di USA..."
        />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SearchCheck className="h-4 w-4" />
            )}
            {loading ? 'Menyusun Riset...' : 'Susun Lembar Riset'}
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <h2 className="font-display text-lg font-semibold text-[#0B162C]">Hasil Riset</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopy}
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
                Simpan ke Draft
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-amber-950">
            <span className="font-semibold">Catatan Kejujuran: </span>
            {result.honestyDisclaimer}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#0B162C]">Ringkasan</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">{result.summary}</p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0B162C]">
                Pola Umum untuk Diverifikasi Manual
              </h3>
              <ul className="mt-2 space-y-3">
                {result.verifiedPatternsToCheck.map((item, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-sm font-medium text-slate-900">{item.point}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Cara verifikasi: {item.howToVerify}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#0B162C]">
                Hipotesis Ide Kreatif (Untuk Diuji)
              </h3>
              <ul className="mt-2 space-y-3">
                {result.creativeHypotheses.map((item, i) => (
                  <li key={i} className="rounded-lg border border-blue-100 bg-blue-50/40 p-3.5">
                    <p className="text-sm font-medium text-[#0B162C]">{item.angle}</p>
                    <p className="mt-0.5 text-xs text-blue-700">Format: {item.contentFormat}</p>
                    <p className="mt-1 text-xs text-slate-600">{item.whyWorthTesting}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0B162C]">Insight Audiens (Asumsi Awal)</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {result.audienceInsights.map((ins, i) => (
                  <li key={i}>{ins}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#0B162C]">Checklist Verifikasi Manual</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {result.manualCheckChecklist.map((chk, i) => (
                  <li key={i}>{chk}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
