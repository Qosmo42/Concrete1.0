import { useState } from 'react';
import { BookmarkPlus, Copy, FilePenLine, Lightbulb, Loader2 } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import { callGenerateIdeas, copyTextToClipboard, type IdeaItem } from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface IdeasPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onSendToScript: (topic: string, form: GeneratorFormValues) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type PlatformTab = 'tiktok' | 'instagram' | 'youtube' | 'facebook';

const TAB_LABELS: Record<PlatformTab, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  facebook: 'Facebook',
};

export function IdeasPage({
  initialForm,
  onFormChange,
  onSaveDraft,
  onSendToScript,
  onNotify,
}: IdeasPageProps) {
  const [count, setCount] = useState(4);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [antiRepNote, setAntiRepNote] = useState('');
  const [activeTabs, setActiveTabs] = useState<Record<number, PlatformTab>>({});

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateIdeas(initialForm, count);
      setIdeas(data.ideas);
      setAntiRepNote(data.antiRepetitionNote);
      setActiveTabs({});
      onNotify('success', `${data.ideas.length} ide konten dan adaptasi 4 platform selesai dibuat.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat ide konten.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function updateIdeaField(idx: number, field: keyof IdeaItem, value: string) {
    setIdeas((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  }

  async function handleCopyIdea(item: IdeaItem) {
    const text = [
      `Judul: ${item.title}`,
      `Sudut Pandang: ${item.angle}`,
      `Hook 3 Detik: ${item.hook3s}`,
      `Nilai Inti: ${item.coreValue}`,
      `Visual Faceless: ${item.visualApproachFaceless}`,
      `CTA: ${item.cta}`,
      '',
      `Adaptasi TikTok: ${item.platformAdaptations.tiktok}`,
      `Adaptasi Instagram: ${item.platformAdaptations.instagram}`,
      `Adaptasi YouTube: ${item.platformAdaptations.youtube}`,
      `Adaptasi Facebook: ${item.platformAdaptations.facebook}`,
    ].join('\n');
    const ok = await copyTextToClipboard(text);
    onNotify(ok ? 'success' : 'error', ok ? 'Ide konten disalin.' : 'Gagal menyalin.');
  }

  function handleSaveIdea(item: IdeaItem) {
    onSaveDraft({
      title: item.title,
      businessType: initialForm.businessType,
      platform: initialForm.platform,
      status: 'Ide',
      niche: initialForm.niche,
      language: initialForm.language,
      targetAudience: initialForm.targetAudience,
      duration: initialForm.duration,
      contentStyle: initialForm.contentStyle,
      contentGoal: initialForm.contentGoal,
      hook: item.hook3s,
      script: `${item.coreValue}\n\nPendekatan visual tanpa kamera:\n${item.visualApproachFaceless}`,
      cta: item.cta,
      storyboard: [],
      platformAdaptations: (['tiktok', 'instagram', 'youtube', 'facebook'] as PlatformTab[]).map(
        (key) => ({
          platform: TAB_LABELS[key],
          formatAndDuration: initialForm.duration,
          hook: item.hook3s,
          structure: item.platformAdaptations[key],
          styleAndTone: initialForm.contentStyle,
          cta: item.cta,
        })
      ),
      imagePrompts: '',
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [item.title],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: item.angle,
      notes: 'Disimpan dari Generator Ide Konten.',
      ownerApproved: false,
    });
    onNotify('success', `"${item.title}" disimpan ke Manajemen Produksi.`);
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          Generator Ide Konten
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Hasilkan ide konten faceless yang bervariasi lengkap dengan adaptasi struktur untuk
          TikTok, Instagram, YouTube, dan Facebook. Semua hasil dapat diedit sebelum disimpan.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm values={initialForm} onChange={onFormChange} />

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-2.5">
            <label htmlFor="idea-count" className="text-xs font-medium text-slate-700">
              Jumlah Ide:
            </label>
            <select
              id="idea-count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} ide
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lightbulb className="h-4 w-4" />
            )}
            {loading ? 'Menghasilkan Ide...' : 'Buat Ide Konten'}
          </button>
        </div>
      </form>

      {antiRepNote && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700">
          <span className="font-semibold text-[#0B162C]">Catatan Variasi: </span>
          {antiRepNote}
        </div>
      )}

      {ideas.length > 0 && (
        <div className="grid grid-cols-1 gap-5">
          {ideas.map((item, idx) => {
            const tab: PlatformTab = activeTabs[idx] || 'tiktok';
            return (
              <article
                key={idx}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
              >
                <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 md:flex-row md:items-start">
                  <div className="flex-1">
                    <label className="text-xs font-medium text-slate-500">
                      Ide {idx + 1} · Dapat diedit langsung
                    </label>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => updateIdeaField(idx, 'title', e.target.value)}
                      className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-0 py-0.5 font-display text-lg font-semibold text-[#0B162C] focus:border-slate-300 focus:bg-white focus:px-2 focus:outline-none"
                    />
                    <p className="mt-0.5 text-xs text-slate-500">{item.angle}</p>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyIdea(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToScript(
                          `${item.title}\nHook: ${item.hook3s}\nNilai inti: ${item.coreValue}\nVisual: ${item.visualApproachFaceless}\nCTA: ${item.cta}`,
                          initialForm
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                    >
                      <FilePenLine className="h-3.5 w-3.5" />
                      Tulis Script
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveIdea(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B162C] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16294f] whitespace-nowrap"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Simpan Draft
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Hook 3 Detik Pertama
                    </label>
                    <textarea
                      rows={2}
                      value={item.hook3s}
                      onChange={(e) => updateIdeaField(idx, 'hook3s', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">CTA</label>
                    <textarea
                      rows={2}
                      value={item.cta}
                      onChange={(e) => updateIdeaField(idx, 'cta', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-medium text-slate-600">Nilai Inti Konten</p>
                    <p className="text-sm leading-relaxed text-slate-700">{item.coreValue}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium text-slate-600">
                      Pendekatan Visual Tanpa Kamera
                    </p>
                    <p className="text-sm leading-relaxed text-slate-700">
                      {item.visualApproachFaceless}
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B162C]">
                      Adaptasi 4 Platform (Format & Struktur Berbeda)
                    </p>
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                      {(['tiktok', 'instagram', 'youtube', 'facebook'] as PlatformTab[]).map(
                        (key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setActiveTabs((prev) => ({ ...prev, [idx]: key }))}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              tab === key
                                ? 'bg-white text-[#0B162C] shadow-sm'
                                : 'text-slate-600 hover:text-[#0B162C]'
                            }`}
                          >
                            {TAB_LABELS[key]}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700">
                    {item.platformAdaptations[tab]}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
