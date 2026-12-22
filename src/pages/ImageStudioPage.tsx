import { useState } from 'react';
import { BookmarkPlus, Copy, Image as ImageIcon, Loader2 } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import {
  callGenerateImagePrompts,
  copyTextToClipboard,
  type ImagePromptApiResponse,
} from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface ImageStudioPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  drafts: ContentDraft[];
  onAttachToDraft: (draftId: string, text: string) => void;
  onSaveNewDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ImageStudioPage({
  initialForm,
  onFormChange,
  drafts,
  onAttachToDraft,
  onSaveNewDraft,
  onNotify,
}: ImageStudioPageProps) {
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [visualMood, setVisualMood] = useState('Clean editorial natural lighting, photorealistic');
  const [count, setCount] = useState(3);
  const [targetDraftId, setTargetDraftId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImagePromptApiResponse | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateImagePrompts(initialForm, {
        aspectRatio,
        visualMood,
        count,
      });
      setResult(data);
      onNotify('success', `${data.prompts.length} prompt gambar siap digunakan.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat prompt gambar.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function formatAll(): string {
    if (!result) return '';
    return result.prompts
      .map(
        (p, i) =>
          `[${i + 1}] ${p.sceneLabel} (${p.recommendedRatio})\nRingkasan: ${p.summaryId}\nPrompt EN: ${p.englishPrompt}\nNegative Prompt: ${p.negativePrompt}\nPencahayaan & Kamera: ${p.lightingAndCamera}`
      )
      .join('\n\n');
  }

  function handleSave() {
    const text = formatAll();
    if (!text) return;
    if (targetDraftId) {
      onAttachToDraft(targetDraftId, text);
      onNotify('success', 'Prompt gambar ditambahkan ke draft yang dipilih.');
      return;
    }
    onSaveNewDraft({
      title: `Prompt Gambar: ${initialForm.topic || initialForm.niche}`.slice(0, 90),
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
      imagePrompts: text,
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: '',
      notes: 'Hanya berisi prompt teks (bukan file gambar jadi).',
      ownerApproved: false,
    });
    onNotify('success', 'Prompt gambar disimpan sebagai draft baru.');
  }

  function updatePrompt(idx: number, value: string) {
    if (!result) return;
    setResult({
      ...result,
      prompts: result.prompts.map((p, i) => (i === idx ? { ...p, englishPrompt: value } : p)),
    });
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          AI Image Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Rancang prompt gambar terperinci untuk visual produk, iklan UMKM, atau thumbnail YouTube
          ASMR.
        </p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
          Catatan Kejujuran: Modul ini menghasilkan <strong>teks prompt terperinci</strong>, bukan
          file gambar jadi. Salin prompt ke generator gambar pilihan Anda untuk memproduksi aset
          visual.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Deskripsi Subjek / Adegan Visual"
          topicPlaceholder="Contoh: Botol kopi dingin di atas meja kayu hangat dengan embun air dan bayangan jendela pagi..."
          topicRequired
          compact
        />

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Rasio Aspek</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="9:16">9:16 (TikTok / Reels / Shorts)</option>
              <option value="16:9">16:9 (YouTube Landscape / Thumbnail)</option>
              <option value="1:1">1:1 (Feed Persegi)</option>
              <option value="4:5">4:5 (Instagram Portrait)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Jumlah Prompt</label>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} prompt
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Suasana / Pencahayaan
            </label>
            <input
              type="text"
              value={visualMood}
              onChange={(e) => setVisualMood(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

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
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ImageIcon className="h-4 w-4" />
          )}
          {loading ? 'Menyusun Prompt Gambar...' : 'Buat Prompt Gambar'}
        </button>
      </form>

      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-600">{result.usageNote}</p>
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
                  onNotify(ok ? 'success' : 'error', ok ? 'Semua prompt disalin.' : 'Gagal menyalin.');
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

          {result.prompts.map((p, idx) => (
            <article
              key={idx}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0B162C]">
                    {p.sceneLabel}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {p.summaryId} · Rasio {p.recommendedRatio}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(p.englishPrompt);
                    onNotify(ok ? 'success' : 'error', ok ? 'Prompt disalin.' : 'Gagal menyalin.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin Prompt
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Prompt Gambar (English · Dapat diedit)
                </label>
                <textarea
                  rows={4}
                  value={p.englishPrompt}
                  onChange={(e) => updatePrompt(idx, e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-slate-600">
                  <span className="font-semibold text-slate-800">Negative Prompt: </span>
                  {p.negativePrompt}
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-slate-600">
                  <span className="font-semibold text-slate-800">Pencahayaan & Kamera: </span>
                  {p.lightingAndCamera}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
