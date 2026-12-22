import { useState } from 'react';
import { BookmarkPlus, Copy, Loader2, Tags } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import { callGenerateSeo, copyTextToClipboard, type SeoApiResponse } from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface SeoPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  drafts: ContentDraft[];
  onAttachSeoToDraft: (
    draftId: string,
    seo: ContentDraft['seoMetadata']
  ) => void;
  onSaveNewDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SeoPage({
  initialForm,
  onFormChange,
  drafts,
  onAttachSeoToDraft,
  onSaveNewDraft,
  onNotify,
}: SeoPageProps) {
  const [targetDraftId, setTargetDraftId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SeoApiResponse | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateSeo(initialForm, initialForm.topic);
      setResult(data);
      onNotify('success', 'Paket SEO, metadata, dan konsep thumbnail berhasil dibuat.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat metadata SEO.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function formatAll(): string {
    if (!result) return '';
    return [
      'PILIHAN JUDUL:',
      ...result.titles.map((t, i) => `${i + 1}. ${t}`),
      '',
      'DESKRIPSI:',
      result.description,
      '',
      `HASHTAG: ${result.hashtags.join(' ')}`,
      `KEYWORD UTAMA: ${result.primaryKeywords.join(', ')}`,
      `LONG-TAIL KEYWORD: ${result.longTailKeywords.join(', ')}`,
      '',
      'KONSEP THUMBNAIL:',
      ...result.thumbnailConcepts.map(
        (tc, i) =>
          `${i + 1}. Visual: ${tc.visualDescription}\n   Teks: "${tc.overlayText}"\n   Fokus: ${tc.focalNote}`
      ),
    ].join('\n');
  }

  function handleSave() {
    if (!result) return;
    const seoPayload: ContentDraft['seoMetadata'] = {
      titles: result.titles,
      description: result.description,
      hashtags: result.hashtags,
      keywords: [...result.primaryKeywords, ...result.longTailKeywords],
      thumbnailConcept: result.thumbnailConcepts
        .map((c) => `${c.overlayText}: ${c.visualDescription}`)
        .join('\n'),
    };

    if (targetDraftId) {
      onAttachSeoToDraft(targetDraftId, seoPayload);
      onNotify('success', 'SEO & Metadata berhasil dilampirkan ke draft.');
      return;
    }

    onSaveNewDraft({
      title: result.titles[0] || `SEO: ${initialForm.topic || initialForm.niche}`.slice(0, 90),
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
      seoMetadata: seoPayload,
      researchNotes: '',
      notes: 'Disimpan dari SEO dan Metadata.',
      ownerApproved: false,
    });
    onNotify('success', 'Paket SEO disimpan sebagai draft baru.');
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          SEO dan Metadata
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Buat variasi judul, deskripsi, hashtag, keyword utama/long-tail, serta konsep thumbnail.
          Pilih Bahasa English (USA) untuk konten YouTube ASMR dan Musik USA.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Ringkasan Konten / Produk / Judul Awal"
          topicPlaceholder="Contoh: 2 Hours Heavy Rain on Cozy Cabin Window for Deep Sleep & Study..."
          topicRequired
        />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !initialForm.topic.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tags className="h-4 w-4" />}
          {loading ? 'Menyusun Metadata...' : 'Buat Paket SEO & Thumbnail'}
        </button>
      </form>

      {result && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <h2 className="font-display text-lg font-semibold text-[#0B162C]">
              Hasil SEO & Metadata
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {drafts.length > 0 && (
                <select
                  value={targetDraftId}
                  onChange={(e) => setTargetDraftId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Simpan sebagai draft baru</option>
                  {drafts.map((d) => (
                    <option key={d.id} value={d.id}>
                      Lampirkan ke: {d.title.slice(0, 32)}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(formatAll());
                  onNotify(ok ? 'success' : 'error', ok ? 'Seluruh metadata disalin.' : 'Gagal menyalin.');
                }}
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
                Simpan
              </button>
            </div>
          </div>

          <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
            {result.seoHonestyNote}
          </p>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-[#0B162C]">Variasi Judul</h3>
            <ul className="space-y-2">
              {result.titles.map((title, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800"
                >
                  <span>{title}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(title);
                      onNotify(ok ? 'success' : 'error', ok ? 'Judul disalin.' : 'Gagal menyalin.');
                    }}
                    className="shrink-0 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                  >
                    Salin
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-semibold text-[#0B162C]">Deskripsi (Dapat diedit)</label>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(result.description);
                  onNotify(ok ? 'success' : 'error', ok ? 'Deskripsi disalin.' : 'Gagal menyalin.');
                }}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                Salin Deskripsi
              </button>
            </div>
            <textarea
              rows={5}
              value={result.description}
              onChange={(e) => setResult({ ...result, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-[#0B162C]">Hashtag</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {result.hashtags.join(' ')}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-[#0B162C]">Keyword Utama</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {result.primaryKeywords.join(', ')}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-[#0B162C]">Long-Tail Keyword</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {result.longTailKeywords.join(', ')}
              </p>
            </div>
          </div>

          <div>
            <h3 className="mb-2.5 text-sm font-semibold text-[#0B162C]">Konsep Thumbnail</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {result.thumbnailConcepts.map((tc, idx) => (
                <div
                  key={idx}
                  className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <p className="text-xs font-semibold text-[#0B162C]">
                    Konsep {idx + 1} · Teks: &ldquo;{tc.overlayText}&rdquo;
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700">{tc.visualDescription}</p>
                  <p className="text-xs text-slate-500">Fokus komposisi: {tc.focalNote}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
