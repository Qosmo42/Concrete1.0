import { useState } from 'react';
import { BookmarkPlus, Copy, Headphones, Loader2 } from 'lucide-react';
import { ContextForm } from '../components/ContextForm';
import {
  callGenerateAudioPrompts,
  copyTextToClipboard,
  type AudioPromptApiResponse,
} from '../lib/api';
import type { ContentDraft, GeneratorFormValues } from '../types/studio';

interface AudioStudioPageProps {
  initialForm: GeneratorFormValues;
  onFormChange: (next: GeneratorFormValues) => void;
  drafts: ContentDraft[];
  onAttachToDraft: (draftId: string, text: string) => void;
  onSaveNewDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AudioStudioPage({
  initialForm,
  onFormChange,
  drafts,
  onAttachToDraft,
  onSaveNewDraft,
  onNotify,
}: AudioStudioPageProps) {
  const [audioCategory, setAudioCategory] = useState('ASMR Ambience & Nature');
  const [mood, setMood] = useState('Calm, cozy, deep focus, warm room tone');
  const [targetBpm, setTargetBpm] = useState('Ambient tanpa beat');
  const [targetDraftId, setTargetDraftId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AudioPromptApiResponse | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await callGenerateAudioPrompts(initialForm, {
        audioCategory,
        mood,
        targetBpm,
      });
      setResult(data);
      onNotify('success', 'Konsep & prompt audio orisinal berhasil disusun.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyusun prompt audio.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  function formatAll(): string {
    if (!result) return '';
    return [
      `JUDUL KONSEP: ${result.trackTitleSuggestion}`,
      `PROMPT AUDIO (EN): ${result.audioPromptEn}`,
      '',
      'LAPISAN SUARA:',
      ...result.soundLayers.map((l) => `- ${l.layer} (${l.role}): ${l.levelTip}`),
      '',
      `RENCANA LOOP & STRUKTUR:\n${result.loopAndStructurePlan}`,
      '',
      `CATATAN MIXING:\n${result.mixingNotes}`,
      '',
      'CHECKLIST AMAN HAK CIPTA:',
      ...result.copyrightSafetyChecklist.map((c) => `- ${c}`),
    ].join('\n');
  }

  function handleSave() {
    const text = formatAll();
    if (!text) return;
    if (targetDraftId) {
      onAttachToDraft(targetDraftId, text);
      onNotify('success', 'Konsep audio ditambahkan ke draft yang dipilih.');
      return;
    }
    onSaveNewDraft({
      title: `Audio: ${result?.trackTitleSuggestion || initialForm.topic}`.slice(0, 90),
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
      audioPrompts: text,
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: '',
      notes: 'Konsep & prompt audio orisinal (bukan file audio jadi).',
      ownerApproved: false,
    });
    onNotify('success', 'Konsep audio disimpan sebagai draft baru.');
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          Audio dan ASMR Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Rancang lapisan suara alam, ambience ASMR, dan musik instrumental orisinal yang bebas
          rujukan lagu/artis berhak cipta—cocok untuk YouTube target USA maupun latar iklan UMKM.
        </p>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
          Catatan Kejujuran: Modul ini menghasilkan <strong>konsep & prompt audio orisinal</strong>,
          bukan file audio jadi. Pastikan Anda memeriksa lisensi komersial alat pembuat audio yang
          digunakan.
        </p>
      </header>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <ContextForm
          values={initialForm}
          onChange={onFormChange}
          topicLabel="Tema Ambience / Musik / Suasana"
          topicPlaceholder="Contoh: Hujan lembut di atap kabin kayu dengan api unggun pelan dan petikan gitar akustik lambat..."
          topicRequired
          compact
        />

        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Kategori Audio
            </label>
            <select
              value={audioCategory}
              onChange={(e) => setAudioCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="ASMR Ambience & Nature">ASMR Ambience & Nature</option>
              <option value="Musik Instrumental Orisinal (Study/Focus)">
                Musik Instrumental Orisinal (Study/Focus)
              </option>
              <option value="Sleep Soundscape / White & Brown Noise">
                Sleep Soundscape / White & Brown Noise
              </option>
              <option value="Backsound Iklan UMKM / Affiliate">
                Backsound Iklan UMKM / Affiliate
              </option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Mood</label>
            <input
              type="text"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Target Tempo</label>
            <input
              type="text"
              value={targetBpm}
              onChange={(e) => setTargetBpm(e.target.value)}
              placeholder="Mis: 65 BPM atau tanpa beat"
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
            <Headphones className="h-4 w-4" />
          )}
          {loading ? 'Menyusun Konsep Audio...' : 'Buat Prompt Audio Orisinal'}
        </button>
      </form>

      {result && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#0B162C]">
                {result.trackTitleSuggestion}
              </h2>
              <p className="text-xs text-slate-500">
                Kategori: {audioCategory} · {targetBpm}
              </p>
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
                  onNotify(ok ? 'success' : 'error', ok ? 'Konsep audio disalin.' : 'Gagal menyalin.');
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

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0B162C]">
              Prompt Audio Orisinal (English · Dapat diedit)
            </label>
            <textarea
              rows={4}
              value={result.audioPromptEn}
              onChange={(e) => setResult({ ...result, audioPromptEn: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-[#0B162C]">Komposisi Lapisan Suara</h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Elemen Suara</th>
                    <th className="px-3 py-2.5">Peran</th>
                    <th className="px-3 py-2.5">Tips Level / Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.soundLayers.map((layer, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{layer.layer}</td>
                      <td className="px-3 py-2.5 text-slate-700">{layer.role}</td>
                      <td className="px-3 py-2.5 text-slate-600">{layer.levelTip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-[#0B162C]">Rencana Loop & Struktur</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                {result.loopAndStructurePlan}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold text-[#0B162C]">Catatan Mixing</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{result.mixingNotes}</p>
            </div>
          </div>

          <div>
            <h3 className="mb-1.5 text-sm font-semibold text-[#0B162C]">
              Checklist Aman Hak Cipta
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
              {result.copyrightSafetyChecklist.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
