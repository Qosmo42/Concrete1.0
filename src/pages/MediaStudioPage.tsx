import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Music2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AMBIENCE_PRESETS,
  GEMINI_IMAGE_MODELS,
  IMAGE_RATIOS,
  IMAGE_STYLES,
  MEDIA_LIMITS,
  TTS_LANGUAGES,
  TTS_VOICES,
  VIDEO_DURATIONS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
  type MediaJobRecord,
  type MediaProviderCapability,
  type MediaType,
} from '../../shared/mediaProviders';
import {
  copyTextToClipboard,
  deleteMediaJob,
  fetchMediaCapabilities,
  fetchMediaVideoBlob,
  generateMediaImage,
  generateMediaMusic,
  generateMediaVoice,
  listMediaLibrary,
  pollMediaVideoStatus,
  startMediaVideo,
  updateMediaJobMetadata,
} from '../lib/api';
import type { ContentDraft } from '../types/studio';

type StudioTab = 'image' | 'video' | 'voice' | 'music' | 'library' | 'report';

interface PendingPaidAction {
  title: string;
  model: string;
  costNote: string;
  summary: string;
  onConfirmPaid: () => Promise<void>;
  onRunDemo: () => Promise<void>;
}

interface MediaStudioPageProps {
  drafts: ContentDraft[];
  isD1Mode: boolean;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const TAB_ITEMS: Array<{ id: StudioTab; label: string; icon: typeof ImageIcon }> = [
  { id: 'image', label: 'Image Studio', icon: ImageIcon },
  { id: 'video', label: 'Video Studio', icon: Film },
  { id: 'voice', label: 'Voice Studio', icon: Mic },
  { id: 'music', label: 'Music & ASMR', icon: Music2 },
  { id: 'library', label: 'Media Library', icon: Layers },
  { id: 'report', label: 'Laporan Integrasi', icon: ShieldCheck },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusMeta(status: MediaJobRecord['status']): { label: string; className: string } {
  switch (status) {
    case 'completed':
      return { label: 'Selesai', className: 'text-emerald-700' };
    case 'processing':
      return { label: 'Diproses', className: 'text-blue-700' };
    case 'pending':
      return { label: 'Menunggu', className: 'text-amber-700' };
    case 'failed':
      return { label: 'Gagal', className: 'text-red-700' };
    case 'demo':
      return { label: 'Mode Demo', className: 'text-slate-600' };
    default:
      return { label: status, className: 'text-slate-600' };
  }
}

export function MediaStudioPage({ drafts, isD1Mode, onNotify }: MediaStudioPageProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('image');
  const [capabilities, setCapabilities] = useState<MediaProviderCapability[]>([]);
  const [runtimeLabel, setRuntimeLabel] = useState<string>('');
  const [loadingCaps, setLoadingCaps] = useState(true);

  const [library, setLibrary] = useState<MediaJobRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [pendingPaid, setPendingPaid] = useState<PendingPaidAction | null>(null);

  // ===== Image Studio state =====
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgRatio, setImgRatio] = useState<string>('9:16');
  const [imgStyle, setImgStyle] = useState<string>(IMAGE_STYLES[0]);
  const [imgModel, setImgModel] = useState<string>(GEMINI_IMAGE_MODELS[0].id);
  const [imgSize, setImgSize] = useState<string>('1K');
  const [imgBusy, setImgBusy] = useState(false);
  const [imgPreviewUrl, setImgPreviewUrl] = useState<string | null>(null);
  const [imgLastJob, setImgLastJob] = useState<MediaJobRecord | null>(null);
  const [imgExternalUrl, setImgExternalUrl] = useState('');

  // ===== Video Studio state =====
  const [vidMode, setVidMode] = useState<'text-to-video' | 'image-to-video'>('text-to-video');
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidRatio, setVidRatio] = useState<string>('9:16');
  const [vidDuration, setVidDuration] = useState<string>('5s');
  const [vidResolution, setVidResolution] = useState<string>('720p');
  const [vidRefName, setVidRefName] = useState('');
  const [vidRefMime, setVidRefMime] = useState('');
  const [vidRefBase64, setVidRefBase64] = useState('');
  const [vidBusy, setVidBusy] = useState(false);
  const [vidPollingId, setVidPollingId] = useState<string | null>(null);
  const [vidBlobUrls, setVidBlobUrls] = useState<Record<string, string>>({});
  const vidBlobUrlsRef = useRef<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ===== Voice Studio state =====
  const [voiceText, setVoiceText] = useState('');
  const [voiceLang, setVoiceLang] = useState<string>('id-ID');
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [voiceStyle, setVoiceStyle] = useState('Natural, jelas, tenang, ritme stabil');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [voiceLastJob, setVoiceLastJob] = useState<MediaJobRecord | null>(null);

  // ===== Music & ASMR state =====
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicMode, setMusicMode] = useState<'prompt-only' | 'demo' | 'lyria-clip' | 'lyria-full'>('prompt-only');
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicPreviewUrl, setMusicPreviewUrl] = useState<string | null>(null);
  const [musicLastJob, setMusicLastJob] = useState<MediaJobRecord | null>(null);
  const [musicPromptResult, setMusicPromptResult] = useState<{
    refinedPromptEn: string;
    ambienceLayers: string[];
    loopingAdvice: string;
    honestyNote: string;
  } | null>(null);

  // ===== Library filters & edit state =====
  const [filterType, setFilterType] = useState<string>('');
  const [filterProject, setFilterProject] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [editingUrl, setEditingUrl] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadCapabilities = useCallback(async () => {
    setLoadingCaps(true);
    try {
      const res = await fetchMediaCapabilities();
      setCapabilities(res.capabilities || []);
      setRuntimeLabel(res.runtime);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat status integrasi media.');
    } finally {
      setLoadingCaps(false);
    }
  }, [onNotify]);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const res = await listMediaLibrary();
      setLibrary(res.items || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat Media Library.');
    } finally {
      setLoadingLibrary(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCapabilities();
    void loadLibrary();
  }, [loadCapabilities, loadLibrary]);

  useEffect(() => {
    vidBlobUrlsRef.current = vidBlobUrls;
  }, [vidBlobUrls]);

  useEffect(() => {
    return () => {
      Object.values(vidBlobUrlsRef.current).forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
    };
  }, []);

  const capById = useMemo(() => {
    const map: Record<string, MediaProviderCapability> = {};
    for (const c of capabilities) map[c.id] = c;
    return map;
  }, [capabilities]);

  const videoJobs = useMemo(
    () => library.filter((item) => item.mediaType === 'video'),
    [library]
  );

  const filteredLibrary = useMemo(() => {
    return library.filter((item) => {
      if (filterType && item.mediaType !== filterType) return false;
      if (filterProject && item.projectId !== filterProject) return false;
      if (filterDate && item.createdAt.slice(0, 10) !== filterDate) return false;
      return true;
    });
  }, [library, filterType, filterProject, filterDate]);

  const projectNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const d of drafts) map[d.id] = d.title;
    return map;
  }, [drafts]);

  async function handleCopy(text: string, key: string) {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(key);
      onNotify('success', 'Berhasil disalin ke clipboard.');
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } else {
      onNotify('error', 'Gagal menyalin teks.');
    }
  }

  function downloadDataUrl(dataUrl: string, fileName: string) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  // ===== IMAGE HANDLERS =====
  async function executeImage(demoMode: boolean, confirmPaid: boolean) {
    setImgBusy(true);
    try {
      const res = await generateMediaImage({
        prompt: imgPrompt.trim(),
        aspectRatio: imgRatio,
        style: imgStyle,
        model: imgModel,
        imageSize: imgSize,
        projectId: selectedProjectId || null,
        demoMode,
        confirmPaid,
      });
      setImgPreviewUrl(res.previewDataUrl);
      setImgLastJob(res.job);
      setImgExternalUrl(res.job?.externalUrl || '');
      await loadLibrary();
      onNotify(
        demoMode ? 'info' : 'success',
        res.message || 'Gambar berhasil dibuat. Simpan file ke penyimpanan eksternal jika diperlukan.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat gambar.');
    } finally {
      setImgBusy(false);
    }
  }

  function requestImageGenerate(asDemo: boolean) {
    if (!imgPrompt.trim()) {
      onNotify('error', 'Isi prompt gambar terlebih dahulu.');
      return;
    }
    if (asDemo) {
      void executeImage(true, false);
      return;
    }
    setPendingPaid({
      title: 'Konfirmasi Pembuatan Gambar (Berbayar)',
      model: imgModel,
      costNote:
        capById['gemini-image']?.costEstimateNote ||
        'Memerlukan API key berbayar (billing aktif). Biaya dihitung per gambar oleh Google.',
      summary: `Rasio ${imgRatio} · Gaya: ${imgStyle}${imgModel === 'gemini-nano-banana-3' ? ` · Ukuran ${imgSize}` : ''}`,
      onConfirmPaid: () => executeImage(false, true),
      onRunDemo: () => executeImage(true, false),
    });
  }

  async function saveImageExternalLink() {
    if (!imgLastJob) return;
    try {
      const res = await updateMediaJobMetadata(imgLastJob.id, {
        externalUrl: imgExternalUrl.trim(),
      });
      setImgLastJob(res.item);
      await loadLibrary();
      onNotify('success', 'Tautan file eksternal disimpan ke metadata.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan URL.');
    }
  }

  // ===== VIDEO HANDLERS =====
  function handlePickVideoRefImage(file: File | undefined) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('error', 'Format gambar referensi harus PNG, JPEG, atau WebP.');
      return;
    }
    if (file.size > MEDIA_LIMITS.maxInputImageBytes) {
      onNotify('error', 'Ukuran gambar referensi maksimal 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setVidRefName(file.name);
      setVidRefMime(file.type);
      setVidRefBase64(base64);
    };
    reader.readAsDataURL(file);
  }

  async function executeVideo(demoMode: boolean, confirmPaid: boolean) {
    setVidBusy(true);
    try {
      const res = await startMediaVideo({
        prompt: vidPrompt.trim(),
        aspectRatio: vidRatio,
        duration: vidDuration,
        resolution: vidResolution,
        videoMode: vidMode,
        imageBase64: vidMode === 'image-to-video' ? vidRefBase64 : undefined,
        imageMimeType: vidMode === 'image-to-video' ? vidRefMime : undefined,
        projectId: selectedProjectId || null,
        demoMode,
        confirmPaid,
      });
      if (res.job && res.previewDataUrl) {
        setVidBlobUrls((prev) => ({ ...prev, [res.job!.id]: res.previewDataUrl! }));
      }
      await loadLibrary();
      onNotify(
        demoMode ? 'info' : 'success',
        res.message ||
          'Pekerjaan video dikirim. Gunakan tombol Cek Status di daftar pekerjaan untuk polling hasil.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memulai pekerjaan video.');
    } finally {
      setVidBusy(false);
    }
  }

  function requestVideoGenerate(asDemo: boolean) {
    if (!vidPrompt.trim()) {
      onNotify('error', 'Isi prompt video terlebih dahulu.');
      return;
    }
    if (!asDemo && vidMode === 'image-to-video' && !vidRefBase64) {
      onNotify('error', 'Unggah gambar referensi terlebih dahulu untuk mode Image-to-Video.');
      return;
    }
    if (asDemo) {
      void executeVideo(true, false);
      return;
    }
    setPendingPaid({
      title: 'Konfirmasi Generasi Video (Berbayar)',
      model: 'gemini-omni-1.2-flash',
      costNote:
        capById['gemini-video']?.costEstimateNote ||
        'Model video memerlukan API key berbayar (billing aktif). Gunakan durasi pendek (3s-5s) saat uji coba.',
      summary: `${vidMode === 'image-to-video' ? 'Image-to-Video' : 'Text-to-Video'} · Rasio ${vidRatio} · Durasi ${vidDuration} · ${vidResolution}`,
      onConfirmPaid: () => executeVideo(false, true),
      onRunDemo: () => executeVideo(true, false),
    });
  }

  async function handlePollVideo(job: MediaJobRecord) {
    setVidPollingId(job.id);
    try {
      const res = await pollMediaVideoStatus(job.id);
      await loadLibrary();
      if (res.hasVideo && !vidBlobUrls[job.id]) {
        const blob = await fetchMediaVideoBlob(job.id);
        const objectUrl = URL.createObjectURL(blob);
        setVidBlobUrls((prev) => ({ ...prev, [job.id]: objectUrl }));
        onNotify('success', 'Video selesai diproses dan siap diputar / diunduh.');
      } else if (res.job.status === 'failed') {
        onNotify('error', res.job.errorMessage || 'Generasi video gagal di server provider.');
      } else {
        onNotify('info', `Status video: ${statusMeta(res.job.status).label}.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memeriksa status video.');
    } finally {
      setVidPollingId(null);
    }
  }

  async function handleLoadVideoBlob(job: MediaJobRecord) {
    setVidPollingId(job.id);
    try {
      const blob = await fetchMediaVideoBlob(job.id);
      const objectUrl = URL.createObjectURL(blob);
      setVidBlobUrls((prev) => ({ ...prev, [job.id]: objectUrl }));
      onNotify('success', 'Video siap diputar.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat file video.');
    } finally {
      setVidPollingId(null);
    }
  }

  // ===== VOICE HANDLERS =====
  async function handleGenerateVoice(demoMode: boolean) {
    if (!voiceText.trim()) {
      onNotify('error', 'Masukkan naskah voice-over terlebih dahulu.');
      return;
    }
    setVoiceBusy(true);
    try {
      const res = await generateMediaVoice({
        text: voiceText.trim(),
        language: voiceLang,
        voice: voiceName,
        style: voiceStyle.trim(),
        projectId: selectedProjectId || null,
        demoMode,
      });
      setVoicePreviewUrl(res.previewDataUrl);
      setVoiceLastJob(res.job);
      await loadLibrary();
      onNotify(
        demoMode ? 'info' : 'success',
        res.message || 'Voice-over berhasil dibuat dalam format WAV 24kHz mono.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat voice-over.');
    } finally {
      setVoiceBusy(false);
    }
  }

  // ===== MUSIC & ASMR HANDLERS =====
  async function executeMusic(targetMode: 'prompt-only' | 'demo' | 'lyria-clip' | 'lyria-full', confirmPaid: boolean) {
    setMusicBusy(true);
    try {
      const res = await generateMediaMusic({
        prompt: musicPrompt.trim(),
        musicMode: targetMode,
        projectId: selectedProjectId || null,
        confirmPaid,
      });
      setMusicPreviewUrl(res.previewDataUrl);
      setMusicLastJob(res.job);
      setMusicPromptResult(res.promptResult || null);
      await loadLibrary();
      onNotify(
        targetMode === 'demo' || targetMode === 'prompt-only' ? 'info' : 'success',
        res.message || 'Audio musik berhasil dibuat dalam format MP3.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses musik / ASMR.');
    } finally {
      setMusicBusy(false);
    }
  }

  function requestMusicGenerate() {
    if (!musicPrompt.trim()) {
      onNotify('error', 'Isi prompt musik atau pilih salah satu preset ambience terlebih dahulu.');
      return;
    }
    if (musicMode === 'prompt-only' || musicMode === 'demo') {
      void executeMusic(musicMode, false);
      return;
    }
    const modelLabel = musicMode === 'lyria-full' ? 'lyria-4' : 'lyria-3-clip-preview';
    setPendingPaid({
      title: 'Konfirmasi Generasi Musik Lyria (Berbayar)',
      model: modelLabel,
      costNote:
        capById['gemini-lyria']?.costEstimateNote ||
        'Generasi audio Lyria memerlukan API key berbayar (billing aktif).',
      summary: musicMode === 'lyria-full' ? 'Mode Full-Length MP3 (~45s–5m)' : 'Mode Clip / Loop 30 detik MP3',
      onConfirmPaid: () => executeMusic(musicMode, true),
      onRunDemo: () => executeMusic('demo', false),
    });
  }

  // ===== LIBRARY HANDLERS =====
  async function handleSaveLibraryEdit(job: MediaJobRecord) {
    try {
      await updateMediaJobMetadata(job.id, { externalUrl: editingUrl.trim() });
      setEditingJobId(null);
      setEditingUrl('');
      await loadLibrary();
      onNotify('success', 'Tautan eksternal berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memperbarui tautan.');
    }
  }

  async function handleDeleteLibraryItem(id: string) {
    try {
      await deleteMediaJob(id);
      setConfirmDeleteId(null);
      await loadLibrary();
      onNotify('success', 'Metadata media dihapus.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus metadata.');
    }
  }

  const mediaCounts = useMemo(() => {
    const counts: Record<MediaType, number> = { image: 0, video: 0, voice: 0, music: 0 };
    for (const item of library) counts[item.mediaType] = (counts[item.mediaType] || 0) + 1;
    return counts;
  }, [library]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0B162C]">
            AI Media Production Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Produksi gambar, video (Veo / Omni Flash), voice-over (Gemini TTS), serta musik & ASMR melalui backend Workers.
            Metadata tersimpan di {isD1Mode ? 'Cloudflare D1' : 'memori sementara preview'} tanpa Cloudflare R2.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label className="text-xs font-medium text-slate-500" htmlFor="media-project-select">
            Proyek:
          </label>
          <select
            id="media-project-select"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="">Tanpa relasi proyek</option>
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ringkasan Angka (tanpa kotak pill statis) */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Gambar</p>
          <p className="mt-1 font-display text-xl font-semibold text-[#0B162C] tabular-nums">
            {mediaCounts.image}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Video</p>
          <p className="mt-1 font-display text-xl font-semibold text-[#0B162C] tabular-nums">
            {mediaCounts.video}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Voice-Over</p>
          <p className="mt-1 font-display text-xl font-semibold text-[#0B162C] tabular-nums">
            {mediaCounts.voice}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Musik & ASMR</p>
          <p className="mt-1 font-display text-xl font-semibold text-[#0B162C] tabular-nums">
            {mediaCounts.music}
          </p>
        </div>
      </div>

      {/* Tabs single-line */}
      <div className="overflow-x-auto border-b border-slate-200">
        <div className="flex min-w-max gap-1" role="tablist" aria-label="Modul Media Studio">
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-[#0B162C]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== TAB 1: IMAGE STUDIO ==================== */}
      {activeTab === 'image' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Generator Gambar
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Memakai model resmi Gemini Image via backend. Model berbayar wajib konfirmasi biaya sebelum dijalankan.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-prompt">
                Prompt Gambar (maks. {MEDIA_LIMITS.maxPromptChars} karakter)
              </label>
              <textarea
                id="img-prompt"
                rows={4}
                maxLength={MEDIA_LIMITS.maxPromptChars}
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder="Contoh: Flat lay botol serum kaca bening di atas batu travertine hangat, cahaya matahari pagi lembut dari samping, komposisi bersih tanpa teks..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-ratio">
                  Rasio Aspek
                </label>
                <select
                  id="img-ratio"
                  value={imgRatio}
                  onChange={(e) => setImgRatio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {IMAGE_RATIOS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-style">
                  Gaya Visual
                </label>
                <select
                  id="img-style"
                  value={imgStyle}
                  onChange={(e) => setImgStyle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {IMAGE_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-model">
                  Model Provider
                </label>
                <select
                  id="img-model"
                  value={imgModel}
                  onChange={(e) => setImgModel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {GEMINI_IMAGE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              {imgModel === 'gemini-nano-banana-3' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-size">
                    Resolusi
                  </label>
                  <select
                    id="img-size"
                    value={imgSize}
                    onChange={(e) => setImgSize(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {['1K', '2K', '4K'].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={imgBusy}
                onClick={() => requestImageGenerate(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B162C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16294f] disabled:opacity-60"
              >
                {imgBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                <span>Generate Gambar (Berbayar)</span>
              </button>
              <button
                type="button"
                disabled={imgBusy}
                onClick={() => requestImageGenerate(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <span>Simpan sebagai Demo</span>
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">Preview Hasil</h2>
            {imgPreviewUrl ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  <img src={imgPreviewUrl} alt="Hasil gambar generasi" className="mx-auto max-h-96 w-full object-contain" />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      downloadDataUrl(
                        imgPreviewUrl,
                        imgLastJob?.fileName || `ai-creator-image-${Date.now()}.png`
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh File Gambar</span>
                  </button>
                  {imgLastJob && (
                    <span className="text-xs text-slate-500 tabular-nums">
                      {imgLastJob.model} · {formatBytes(imgLastJob.fileSizeBytes)}
                    </span>
                  )}
                </div>
              </div>
            ) : imgLastJob?.isDemo ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="font-semibold">Mode Demo — Tidak Ada Gambar Nyata</p>
                <p className="mt-1 text-xs">{imgLastJob.costNote}</p>
                <p className="mt-2 text-xs text-amber-900">
                  Metadata prompt telah dicatat ke Media Library dengan label <strong>Mode Demo</strong>.
                </p>
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-500">
                Belum ada gambar yang dihasilkan. Isi prompt di samping atau coba Mode Demo untuk menguji alur penyimpanan metadata.
              </div>
            )}

            {imgLastJob && (
              <div className="border-t border-slate-200 pt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="img-ext-url">
                  Tautan Penyimpanan Eksternal (HTTPS — Google Drive / dll.)
                </label>
                <div className="flex gap-2">
                  <input
                    id="img-ext-url"
                    type="url"
                    value={imgExternalUrl}
                    onChange={(e) => setImgExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void saveImageExternalLink()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Simpan URL
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: VIDEO STUDIO ==================== */}
      {activeTab === 'video' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Generator Video (Veo / Gemini Omni Flash)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Berjalan asynchronous di server dengan status pending, processing, completed, atau failed.
              </p>
            </div>

            <div className="flex gap-2">
              {(['text-to-video', 'image-to-video'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setVidMode(mode)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    vidMode === mode
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {mode === 'text-to-video' ? 'Text-to-Video' : 'Image-to-Video'}
                </button>
              ))}
            </div>

            {vidMode === 'image-to-video' && (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handlePickVideoRefImage(e.target.files?.[0])}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-700">
                      {vidRefName || 'Belum ada gambar referensi'}
                    </p>
                    <p className="text-[11px] text-slate-500">PNG, JPEG, atau WebP · Maks. 4 MB</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Pilih File</span>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="vid-prompt">
                Prompt Adegan Video
              </label>
              <textarea
                id="vid-prompt"
                rows={4}
                maxLength={MEDIA_LIMITS.maxPromptChars}
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                placeholder="Contoh: Slow dolly-in shot of rain droplets gliding across a warm lit cabin window overlooking misty pine forest at dusk, subtle natural motion..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="vid-ratio">
                  Rasio
                </label>
                <select
                  id="vid-ratio"
                  value={vidRatio}
                  onChange={(e) => setVidRatio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {VIDEO_RATIOS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="vid-duration">
                  Durasi
                </label>
                <select
                  id="vid-duration"
                  value={vidDuration}
                  onChange={(e) => setVidDuration(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {VIDEO_DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="vid-res">
                  Resolusi
                </label>
                <select
                  id="vid-res"
                  value={vidResolution}
                  onChange={(e) => setVidResolution(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {VIDEO_RESOLUTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={vidBusy}
                onClick={() => requestVideoGenerate(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B162C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16294f] disabled:opacity-60"
              >
                {vidBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                <span>Mulai Render Video (Berbayar)</span>
              </button>
              <button
                type="button"
                disabled={vidBusy}
                onClick={() => requestVideoGenerate(true)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Mode Demo
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Daftar Pekerjaan Video
              </h2>
              <button
                type="button"
                onClick={() => void loadLibrary()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingLibrary ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
            </div>

            {videoJobs.length === 0 ? (
              <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-500">
                Belum ada pekerjaan video. Buat render baru atau uji alur menggunakan Mode Demo.
              </div>
            ) : (
              <div className="space-y-3">
                {videoJobs.map((job) => {
                  const st = statusMeta(job.status);
                  const previewUrl = vidBlobUrls[job.id];
                  return (
                    <div key={job.id} className="rounded-lg border border-slate-200 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={`font-semibold ${st.className}`}>{st.label}</span>
                            <span className="text-slate-300">·</span>
                            <span className="font-mono text-slate-600">{job.model}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500 tabular-nums">
                              {job.aspectRatio || '-'} · {job.duration || '-'} · {job.resolution || '-'}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-slate-800">{job.prompt}</p>
                          {job.errorMessage && (
                            <p className="mt-1 text-xs text-red-700">{job.errorMessage}</p>
                          )}
                          {job.isDemo && (
                            <p className="mt-1 text-xs text-amber-800">{job.costNote}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {!job.isDemo && (job.status === 'pending' || job.status === 'processing') && (
                            <button
                              type="button"
                              disabled={vidPollingId === job.id}
                              onClick={() => void handlePollVideo(job)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {vidPollingId === job.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                              <span>Cek Status</span>
                            </button>
                          )}
                          {!job.isDemo && job.status === 'completed' && !previewUrl && (
                            <button
                              type="button"
                              disabled={vidPollingId === job.id}
                              onClick={() => void handleLoadVideoBlob(job)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              {vidPollingId === job.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              <span>Muat Preview</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {previewUrl && (
                        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                          <video src={previewUrl} controls className="max-h-72 w-full rounded-lg bg-black" />
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 tabular-nums">{formatBytes(job.fileSizeBytes)}</span>
                            <button
                              type="button"
                              onClick={() => downloadDataUrl(previewUrl, job.fileName || `video-${job.id}.mp4`)}
                              className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Unduh MP4</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: VOICE STUDIO ==================== */}
      {activeTab === 'voice' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Generator Voice-Over (Gemini 3.8 Flash Lite TTS)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Menghasilkan file audio WAV 24kHz mono 16-bit menggunakan kuota Gemini API key server Anda.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700" htmlFor="voice-text">
                  Naskah Narasi
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {voiceText.length} / {MEDIA_LIMITS.maxTtsChars}
                </span>
              </div>
              <textarea
                id="voice-text"
                rows={5}
                maxLength={MEDIA_LIMITS.maxTtsChars}
                value={voiceText}
                onChange={(e) => setVoiceText(e.target.value)}
                placeholder="Masukkan naskah narasi yang ingin dibacakan..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="voice-lang">
                  Bahasa
                </label>
                <select
                  id="voice-lang"
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {TTS_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="voice-name">
                  Karakter Suara
                </label>
                <select
                  id="voice-name"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {TTS_VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="voice-style">
                Gaya Penyampaian
              </label>
              <input
                id="voice-style"
                type="text"
                maxLength={200}
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={voiceBusy}
                onClick={() => void handleGenerateVoice(false)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B162C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16294f] disabled:opacity-60"
              >
                {voiceBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
                <span>Generate Voice-Over</span>
              </button>
              <button
                type="button"
                disabled={voiceBusy}
                onClick={() => void handleGenerateVoice(true)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Simpan sebagai Demo
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">Preview Suara</h2>
            {voicePreviewUrl ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <audio src={voicePreviewUrl} controls className="w-full" />
                </div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() =>
                      downloadDataUrl(
                        voicePreviewUrl,
                        voiceLastJob?.fileName || `voice-over-${Date.now()}.wav`
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh WAV</span>
                  </button>
                  {voiceLastJob && (
                    <span className="text-xs text-slate-500 tabular-nums">
                      {voiceLastJob.voice} · {formatBytes(voiceLastJob.fileSizeBytes)}
                    </span>
                  )}
                </div>
              </div>
            ) : voiceLastJob?.isDemo ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="font-semibold">Mode Demo — Tidak Ada Audio WAV</p>
                <p className="mt-1 text-xs">{voiceLastJob.costNote}</p>
              </div>
            ) : (
              <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-500">
                <div className="space-y-2">
                  <Headphones className="mx-auto h-6 w-6 text-slate-400" />
                  <p>Belum ada hasil voice-over. Tulis naskah di samping lalu klik Generate.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: MUSIC & ASMR ==================== */}
      {activeTab === 'music' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Musik Instrumental & ASMR Ambience
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih mode <strong>Prompt Saja</strong> untuk menyusun deskripsi suara orisinal tanpa biaya Lyria, atau pilih Lyria jika akun Anda memiliki billing aktif.
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-slate-700">Preset Ambience Cepat</p>
              <div className="flex flex-wrap gap-2">
                {AMBIENCE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setMusicPrompt(preset.prompt)}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="music-prompt">
                Prompt Musik / Ambience
              </label>
              <textarea
                id="music-prompt"
                rows={4}
                maxLength={MEDIA_LIMITS.maxPromptChars}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                placeholder="Deskripsikan instrumen, suasana, tempo, tekstur ambience (tanpa menyebut artis/lagu berhak cipta)..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700" htmlFor="music-mode">
                Mode Eksekusi
              </label>
              <select
                id="music-mode"
                value={musicMode}
                onChange={(e) => setMusicMode(e.target.value as typeof musicMode)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="prompt-only">Prompt Teks Saja (Gratis — bukan file audio)</option>
                <option value="demo">Mode Demo (Catat metadata tanpa panggil API)</option>
                <option value="lyria-clip">Lyria 3 Clip 30 detik MP3 (Berbayar)</option>
                <option value="lyria-full">Lyria 4 Full-Length MP3 (Berbayar)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={musicBusy}
              onClick={requestMusicGenerate}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B162C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16294f] disabled:opacity-60"
            >
              {musicBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Music2 className="h-4 w-4" />}
              <span>
                {musicMode === 'prompt-only'
                  ? 'Sempurnakan Prompt Musik/ASMR'
                  : musicMode === 'demo'
                    ? 'Simpan sebagai Demo'
                    : 'Generate Audio Lyria (Berbayar)'}
              </span>
            </button>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">Output Musik / ASMR</h2>
            {musicPreviewUrl ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <audio src={musicPreviewUrl} controls className="w-full" />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadDataUrl(
                      musicPreviewUrl,
                      musicLastJob?.fileName || `music-lyria-${Date.now()}.mp3`
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh MP3</span>
                </button>
              </div>
            ) : musicPromptResult ? (
              <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 text-sm">
                <p className="text-xs font-semibold text-blue-900">
                  Hasil berupa Prompt Teks Saja — belum berupa file audio jadi.
                </p>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">Prompt Disempurnakan (EN)</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(musicPromptResult.refinedPromptEn, 'music-en')}
                      className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                    >
                      {copiedId === 'music-en' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>Salin</span>
                    </button>
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-800 whitespace-pre-wrap">
                    {musicPromptResult.refinedPromptEn}
                  </p>
                </div>
                <div>
                  <span className="text-xs font-medium text-slate-700">Lapisan Ambience</span>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700">
                    {musicPromptResult.ambienceLayers.map((layer, idx) => (
                      <li key={idx}>{layer}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <span className="text-xs font-medium text-slate-700">Saran Loop & Mixing</span>
                  <p className="mt-1 text-xs text-slate-700">{musicPromptResult.loopingAdvice}</p>
                </div>
                <p className="text-xs text-slate-600">{musicPromptResult.honestyNote}</p>
              </div>
            ) : musicLastJob?.isDemo ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="font-semibold">Mode Demo — Tidak Ada Audio Nyata</p>
                <p className="mt-1 text-xs">{musicLastJob.costNote}</p>
              </div>
            ) : (
              <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-500">
                Pilih preset ambience atau ketik prompt untuk menyusun deskripsi suara orisinal maupun memicu Lyria.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: MEDIA LIBRARY ==================== */}
      {activeTab === 'library' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">
              Media Library ({filteredLibrary.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                aria-label="Filter tipe media"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">Semua Tipe</option>
                <option value="image">Gambar</option>
                <option value="video">Video</option>
                <option value="voice">Voice-Over</option>
                <option value="music">Musik & ASMR</option>
              </select>
              <select
                value={filterProject}
                onChange={(e) => setFilterProject(e.target.value)}
                aria-label="Filter proyek"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">Semua Proyek</option>
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="Filter tanggal"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => void loadLibrary()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingLibrary ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {filteredLibrary.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-sm text-slate-500">
              Belum ada item media yang sesuai filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">Tipe & Nama</th>
                    <th className="py-2.5 pr-3 font-medium">Provider & Model</th>
                    <th className="py-2.5 pr-3 font-medium">Prompt</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 pr-3 font-medium">Tautan File</th>
                    <th className="py-2.5 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLibrary.map((item) => {
                    const st = statusMeta(item.status);
                    const isEditing = editingJobId === item.id;
                    return (
                      <tr key={item.id} className="align-top">
                        <td className="py-3 pr-3">
                          <div className="font-medium text-slate-900 capitalize">{item.mediaType}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">{item.fileName}</div>
                          {item.projectId && (
                            <div className="mt-0.5 text-[11px] text-blue-700">
                              {projectNameMap[item.projectId] || item.projectId}
                            </div>
                          )}
                          <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            {item.createdAt.slice(0, 10)} · {formatBytes(item.fileSizeBytes)}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-slate-700">
                          <div>{item.provider}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">{item.model}</div>
                        </td>
                        <td className="max-w-[260px] py-3 pr-3 text-slate-700">
                          <p className="line-clamp-3">{item.prompt}</p>
                        </td>
                        <td className="py-3 pr-3">
                          <span className={`font-semibold ${st.className}`}>{st.label}</span>
                        </td>
                        <td className="py-3 pr-3">
                          {isEditing ? (
                            <div className="flex flex-col gap-1.5">
                              <input
                                type="url"
                                value={editingUrl}
                                onChange={(e) => setEditingUrl(e.target.value)}
                                placeholder="https://..."
                                className="w-48 rounded border border-slate-300 px-2 py-1 text-[11px]"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveLibraryEdit(item)}
                                  className="rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingJobId(null)}
                                  className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : item.externalUrl ? (
                            <div className="flex items-center gap-2">
                              <a
                                href={item.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>Buka</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleCopy(item.externalUrl, `url-${item.id}`)}
                                className="text-slate-500 hover:text-slate-800"
                                title="Salin tautan"
                              >
                                {copiedId === `url-${item.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">Belum ada URL</span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingJobId(item.id);
                                setEditingUrl(item.externalUrl || '');
                              }}
                              className="text-slate-600 hover:text-blue-700"
                            >
                              URL
                            </button>
                            {confirmDeleteId === item.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteLibraryItem(item.id)}
                                  className="font-semibold text-red-700 hover:underline"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-slate-500 hover:underline"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="text-slate-400 hover:text-red-700"
                                title="Hapus metadata"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 6: LAPORAN INTEGRASI ==================== */}
      {activeTab === 'report' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Laporan Integrasi Provider Media
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Runtime aktif: <span className="font-mono">{runtimeLabel || '-'}</span> · Penyimpanan database:{' '}
                {isD1Mode ? 'Cloudflare D1 aktif' : 'Mode preview Node (in-memory sementara)'} · Cloudflare R2: Tidak digunakan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadCapabilities()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCaps ? 'animate-spin' : ''}`} />
              <span>Cek Ulang</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {capabilities.map((cap) => (
              <div key={cap.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0B162C]">{cap.label}</h3>
                    <p className="font-mono text-[11px] text-slate-500">{cap.endpoint}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      !cap.apiConfigured
                        ? 'text-red-700'
                        : cap.paidRequired
                          ? 'text-amber-800'
                          : 'text-emerald-700'
                    }`}
                  >
                    {cap.statusLabel}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  {cap.models.map((m) => (
                    <span key={m.id}>
                      <span className="font-mono font-medium text-slate-800">{m.id}</span> ({m.label})
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-600">{cap.costEstimateNote}</p>
                <p className="text-xs text-slate-500">{cap.honestyNote}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI BIAYA ==================== */}
      {pendingPaid && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="paid-confirm-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h3 id="paid-confirm-title" className="font-display text-base font-semibold text-[#0B162C]">
                  {pendingPaid.title}
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-600">Model: {pendingPaid.model}</p>
                <p className="mt-2 text-xs text-slate-700">{pendingPaid.summary}</p>
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  {pendingPaid.costNote}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPaid(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingPaid.onRunDemo;
                  setPendingPaid(null);
                  void act();
                }}
                className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100"
              >
                Gunakan Mode Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingPaid.onConfirmPaid;
                  setPendingPaid(null);
                  void act();
                }}
                className="rounded-lg bg-[#0B162C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16294f]"
              >
                Setujui &amp; Jalankan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
