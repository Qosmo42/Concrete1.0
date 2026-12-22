import { useState } from 'react';
import { BookmarkPlus, Clapperboard, Copy, Loader2 } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import {
  callGenerateVideoPrompts,
  copyTextToClipboard,
  type VideoPromptApiResponse,
} from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface VideoStudioPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  drafts: ContentDraft[];
  onAttachToDraft: (draftId: string, text: string) => void;
  onSaveNewDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function VideoStudioPage({
  initialForm,
  onFormChange,
  drafts,
  onAttachToDraft,
  onSaveNewDraft,
  onNotify,
}: VideoStudioPageProps) {
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [motionStyle, setMotionStyle] = useState('Smooth slow dolly-in, gentle natural movement');
  const [sceneCount, setSceneCount] = useState(4);
  const [targetDraftId, setTargetDraftId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoPromptApiResponse | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateVideoPrompts(initialForm, {
        aspectRatio,
        motionStyle,
        sceneCount,
      });
      setResult(data);
      onNotify('success', `Rangkaian ${data.scenes.length} prompt video berhasil dibuat.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat prompt video.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function formatAll(): string {
    if (!result) return '';
    return [
      `KONSEP: ${result.conceptTitle}`,
      ...result.scenes.map(
        (sc) =>
          `\nAdegan #${sc.sceneNumber} (${sc.duration})\nRingkasan: ${sc.descriptionId}\nGerak Kamera: ${sc.cameraMovement}\nPrompt EN: ${sc.videoPromptEn}\nTransisi: ${sc.transitionNote}`
      ),
      `\nTips Konsistensi: ${result.consistencyTips}`,
    ].join('\n');
  }

  function handleSave() {
    const text = formatAll();
    if (!text) return;
    if (targetDraftId) {
      onAttachToDraft(targetDraftId, text);
      onNotify('success', 'Prompt video ditambahkan ke draft yang dipilih.');
      return;
    }
    onSaveNewDraft({
      title: `Prompt Video: ${result?.conceptTitle || initialForm.topic}`.slice(0, 90),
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
      videoPrompts: text,
      audioPrompts: '',
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: '',
      notes: 'Hanya berisi prompt teks (bukan file video jadi).',
      ownerApproved: false,
    });
    onNotify('success', 'Prompt video disimpan sebagai draft baru.');
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          AI Video Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Susun prompt video per adegan lengkap dengan arahan gerak kamera, pencahayaan, pacing,
          dan catatan transisi.
        </p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
          Catatan Kejujuran: Modul ini menghasilkan <strong>prompt video terperinci</strong>, bukan
          file video jadi. Gunakan prompt ini pada alat generator video pilihan Anda.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Konsep Video / Ringkasan Adegan"
          topicPlaceholder="Contoh: Klip iklan produk serum wajah lokal dengan tetesan air, cahaya studio bersih, tanpa wajah..."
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
              <option value="9:16">9:16 (Vertikal)</option>
              <option value="16:9">16:9 (Landscape)</option>
              <option value="1:1">1:1 (Persegi)</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Jumlah Adegan</label>
            <select
              value={sceneCount}
              onChange={(e) => setSceneCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} adegan
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Gaya Gerak Kamera
            </label>
            <input
              type="text"
              value={motionStyle}
              onChange={(e) => setMotionStyle(e.target.value)}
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
            <Clapperboard className="h-4 w-4" />
          )}
          {loading ? 'Menyusun Prompt Video...' : 'Buat Prompt Video'}
        </button>
      </form>

      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                {result.conceptTitle}
              </h2>
              <p className="text-xs text-slate-500">{result.consistencyTips}</p>
            </div>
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
                  onNotify(ok ? 'success' : 'error', ok ? 'Semua prompt video disalin.' : 'Gagal menyalin.');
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

          {result.scenes.map((sc, idx) => (
            <article
              key={sc.sceneNumber}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#0B162C]">
                  Adegan #{sc.sceneNumber}{' '}
                  <span className="font-mono text-xs font-normal text-slate-500">
                    ({sc.duration})
                  </span>
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(sc.videoPromptEn);
                    onNotify(ok ? 'success' : 'error', ok ? 'Prompt adegan disalin.' : 'Gagal menyalin.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin Prompt
                </button>
              </div>
              <p className="text-xs text-slate-600">{sc.descriptionId}</p>
              <textarea
                rows={3}
                value={sc.videoPromptEn}
                onChange={(e) =>
                  setResult({
                    ...result,
                    scenes: result.scenes.map((item, i) =>
                      i === idx ? { ...item, videoPromptEn: e.target.value } : item
                    ),
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                <span>
                  <strong className="text-slate-800">Kamera:</strong> {sc.cameraMovement}
                </span>
                <span>
                  <strong className="text-slate-800">Transisi:</strong> {sc.transitionNote}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
