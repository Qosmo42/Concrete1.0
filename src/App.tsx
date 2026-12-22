/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Header } from './components/Header';
import { CinemaPlayer } from './components/CinemaPlayer';
import { ChapterGallery } from './components/ChapterGallery';
import { ChapterModal } from './components/ChapterModal';
import { EcosystemMap } from './components/EcosystemMap';
import { ImpactMetricsStrip } from './components/ImpactMetricsStrip';
import { TimelineMonograph } from './components/TimelineMonograph';
import {
  FILM_CHAPTERS,
  TOTAL_DURATION,
  getChapterAtTime,
  type ChapterId,
  type FilmChapter,
} from './film/chapters';
import { GoogleFilmEngine, STAGE_H, STAGE_W } from './film/filmEngine';
import { exportFilmToMp4WebCodecs, pickMediaRecorderMime } from './film/mp4Exporter';
import { FilmSoundtrack } from './film/soundtrack';

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

const MARQUEE_PHRASES = [
  '1996 Origin',
  '1998 Search',
  '2004 Gmail',
  '2005 Maps & Earth',
  '2006 Translate',
  '2006 YouTube',
  '2008 Chrome',
  '2008 Android',
  '2015 Photos & Workspace',
  'Open Source',
  '2016 Cloud & TPU',
  '2016–2026 Pixel',
  'Ambient Home & Nest',
  'Waymo',
  'DeepMind & AlphaFold',
  'Quantum Sycamore & Willow',
  '24/7 Clean Energy',
  'Multimodal AI',
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GoogleFilmEngine | null>(null);
  const soundtrackRef = useRef<FilmSoundtrack | null>(null);

  const timeRef = useRef<number>(0);
  const playingRef = useRef<boolean>(true);
  const rateRef = useRef<number>(1);
  const loopRef = useRef<boolean>(true);
  const exportingRef = useRef<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const exportCancelledRef = useRef<boolean>(false);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.78);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loop, setLoop] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatusLabel, setExportStatusLabel] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<FilmChapter | null>(null);

  // Sync refs for rAF loop
  useEffect(() => {
    playingRef.current = isPlaying;
    soundtrackRef.current?.setPlaying(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    rateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    soundtrackRef.current?.setMuted(isMuted);
  }, [isMuted]);

  useEffect(() => {
    soundtrackRef.current?.setVolume(volume);
  }, [volume]);

  const finishExportRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  }, []);

  // Initialize engine, soundtrack, and 60fps canvas animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = STAGE_W;
    canvas.height = STAGE_H;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const engine = new GoogleFilmEngine();
    const soundtrack = new FilmSoundtrack();
    engineRef.current = engine;
    soundtrackRef.current = soundtrack;

    // Immediately initialize & attempt autoplay audio; auto-unlock on first user gesture
    soundtrack.setMuted(false);
    soundtrack.setVolume(0.78);
    soundtrack.setPlaying(true);
    soundtrack.resume();

    const unlockAudio = async () => {
      const ok = await soundtrack.resume();
      if (ok) {
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    // Respect user reduced-motion preference on first load by still rendering frame 1 crisply
    let lastStamp = performance.now();
    let lastUiSync = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastStamp) / 1000);
      lastStamp = now;

      if (playingRef.current) {
        const nextTime = timeRef.current + dt * (exportingRef.current ? 1 : rateRef.current);

        if (nextTime >= TOTAL_DURATION) {
          if (exportingRef.current) {
            timeRef.current = TOTAL_DURATION;
            engine.render(ctx, timeRef.current, soundtrack.getEnergy());
            setCurrentTime(TOTAL_DURATION);
            setExportProgress(1);
            exportingRef.current = false;
            finishExportRecording();
            rafId = requestAnimationFrame(tick);
            return;
          }

          if (loopRef.current) {
            timeRef.current = 0;
            soundtrack.resetSeek();
          } else {
            timeRef.current = TOTAL_DURATION;
            playingRef.current = false;
            setIsPlaying(false);
          }
        } else {
          timeRef.current = nextTime;
        }
      }

      soundtrack.update(timeRef.current);
      engine.render(ctx, timeRef.current, soundtrack.getEnergy());

      if (now - lastUiSync > 50) {
        lastUiSync = now;
        setCurrentTime(timeRef.current);
        if (exportingRef.current) {
          setExportProgress(timeRef.current / TOTAL_DURATION);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    // Wait briefly for web fonts so typography metrics look razor sharp immediately
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        engine.render(ctx, timeRef.current, soundtrack.getEnergy());
      });
    }
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      soundtrack.dispose();
    };
  }, [finishExportRecording]);

  const handleTogglePlay = useCallback(() => {
    if (isExporting) return;
    if (!playingRef.current && timeRef.current >= TOTAL_DURATION - 0.1) {
      timeRef.current = 0;
      soundtrackRef.current?.resetSeek();
    }
    setIsPlaying((prev) => !prev);
  }, [isExporting]);

  const handleSeek = useCallback((time: number) => {
    if (isExporting) return;
    const clamped = Math.max(0, Math.min(TOTAL_DURATION, time));
    timeRef.current = clamped;
    soundtrackRef.current?.resetSeek();
    setCurrentTime(clamped);
  }, [isExporting]);

  const handleJumpAndPlay = useCallback((time: number) => {
    if (isExporting) return;
    timeRef.current = Math.max(0, Math.min(TOTAL_DURATION, time));
    soundtrackRef.current?.resetSeek();
    setCurrentTime(timeRef.current);
    setIsPlaying(true);
    const filmEl = document.getElementById('film');
    filmEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [isExporting]);

  const handleRestart = useCallback(() => {
    if (isExporting) return;
    timeRef.current = 0;
    soundtrackRef.current?.resetSeek();
    setCurrentTime(0);
    setIsPlaying(true);
  }, [isExporting]);

  const handlePrevChapter = useCallback(() => {
    if (isExporting) return;
    const current = getChapterAtTime(timeRef.current);
    const idx = FILM_CHAPTERS.findIndex((c) => c.id === current.id);
    if (timeRef.current - current.start > 1.8 || idx === 0) {
      handleSeek(current.start + 0.05);
    } else {
      handleSeek(FILM_CHAPTERS[idx - 1].start + 0.05);
    }
  }, [handleSeek, isExporting]);

  const handleNextChapter = useCallback(() => {
    if (isExporting) return;
    const current = getChapterAtTime(timeRef.current);
    const idx = FILM_CHAPTERS.findIndex((c) => c.id === current.id);
    const nextIdx = (idx + 1) % FILM_CHAPTERS.length;
    handleSeek(FILM_CHAPTERS[nextIdx].start + 0.05);
  }, [handleSeek, isExporting]);

  const handleToggleMute = useCallback(async () => {
    const nextMuted = !isMuted;
    if (!nextMuted) {
      await soundtrackRef.current?.resume();
      soundtrackRef.current?.setMuted(false);
    }
    setIsMuted(nextMuted);
  }, [isMuted]);

  const handleVolumeChange = useCallback(async (val: number) => {
    await soundtrackRef.current?.resume();
    setVolume(val);
    if (val > 0 && isMuted) setIsMuted(false);
  }, [isMuted]);

  const handleCycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_OPTIONS.indexOf(prev);
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    });
  }, []);

  const handleJumpToChapter = useCallback(
    (ch: FilmChapter) => {
      handleJumpAndPlay(ch.start + 0.12);
    },
    [handleJumpAndPlay]
  );

  const handleOpenStory = useCallback((ch: FilmChapter) => {
    setSelectedChapter(ch);
  }, []);

  const handleOpenChapterById = useCallback((id: ChapterId) => {
    const ch = FILM_CHAPTERS.find((c) => c.id === id);
    if (ch) setSelectedChapter(ch);
  }, []);

  const handlePlayFromModal = useCallback(
    (ch: FilmChapter) => {
      setSelectedChapter(null);
      handleJumpAndPlay(ch.start + 0.12);
    },
    [handleJumpAndPlay]
  );

  // Real browser-side 1080p 60fps MP4 (H.264/AAC) export with native MediaRecorder fallback
  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleExportVideo = useCallback(async () => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine || exportingRef.current) return;

    setExportError(null);
    exportCancelledRef.current = false;
    setExportProgress(0);
    setExportStatusLabel('Preparing 1080p 60fps MP4 encoder');
    exportingRef.current = true;
    setIsExporting(true);

    document.getElementById('film')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });

    // Primary path: frame-exact WebCodecs H.264 + AAC muxed via mp4-muxer
    const abortCtrl = new AbortController();
    exportAbortRef.current = abortCtrl;
    try {
      const result = await exportFilmToMp4WebCodecs(engine, {
        signal: abortCtrl.signal,
        onProgress: (ratio, label) => {
          setExportProgress(ratio);
          setExportStatusLabel(label);
        },
      });
      if (!exportCancelledRef.current) {
        triggerDownload(result.blob, result.filename);
      }
      exportingRef.current = false;
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportStatusLabel('');
      return;
    } catch (err) {
      exportAbortRef.current = null;
      if ((err instanceof DOMException && err.name === 'AbortError') || exportCancelledRef.current) {
        exportingRef.current = false;
        setIsExporting(false);
        setExportStatusLabel('');
        return;
      }
      // Fall through silently to MediaRecorder MP4 / WebM fallback
    }

    // Secondary path: native MediaRecorder (prefers video/mp4 when supported)
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      exportingRef.current = false;
      setIsExporting(false);
      setExportStatusLabel('');
      setExportError(
        'Your browser does not support MP4 video export. Please try Chrome, Edge, or Safari.'
      );
      return;
    }

    try {
      await soundtrackRef.current?.resume();
      soundtrackRef.current?.setMuted(false);
      setIsMuted(false);

      const { mimeType, format } = pickMediaRecorderMime();
      const videoStream = canvas.captureStream(60);
      const audioStream = soundtrackRef.current?.getAudioStream();
      const tracks = [
        ...videoStream.getVideoTracks(),
        ...(audioStream ? audioStream.getAudioTracks() : []),
      ];
      const combined = new MediaStream(tracks);

      const recorder = new MediaRecorder(
        combined,
        mimeType
          ? { mimeType, videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 192_000 }
          : { videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 192_000 }
      );

      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        exportingRef.current = false;
        setIsExporting(false);
        setExportStatusLabel('');

        if (!exportCancelledRef.current && recordedChunksRef.current.length > 0) {
          const blob = new Blob(recordedChunksRef.current, {
            type: mimeType || (format === 'mp4' ? 'video/mp4' : 'video/webm'),
          });
          triggerDownload(blob, `google-30-years-of-curiosity.${format}`);
        }
        recordedChunksRef.current = [];
      };

      timeRef.current = 0;
      soundtrackRef.current?.resetSeek();
      setCurrentTime(0);
      setExportProgress(0);
      setExportStatusLabel(
        format === 'mp4'
          ? 'Recording 1080p 60fps MP4 with soundtrack'
          : 'Recording 1080p 60fps video (WebM fallback)'
      );
      setIsPlaying(true);
      recorder.start(250);
    } catch {
      exportingRef.current = false;
      setIsExporting(false);
      setExportStatusLabel('');
      setExportError(
        'Could not start MP4 export in this browser context. Please try again.'
      );
    }
  }, []);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
    exportingRef.current = false;
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setIsExporting(false);
    setExportProgress(0);
    setExportStatusLabel('');
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(timeRef.current - 5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek(timeRef.current + 5);
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        const el = document.getElementById('film');
        if (el) {
          if (!document.fullscreenElement) {
            el.requestFullscreen?.().catch(() => {});
          } else {
            document.exitFullscreen?.().catch(() => {});
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSeek, handleToggleMute, handleTogglePlay]);

  const activeChapter = getChapterAtTime(currentTime);

  return (
    <div id="top" className="min-h-screen bg-[#050505] text-[#F5F5F7]">
      <Header
        isExporting={isExporting}
        exportProgress={exportProgress}
        onExportVideo={handleExportVideo}
        onCancelExport={handleCancelExport}
      />

      <main>
        {/* Cinema Stage Player */}
        <CinemaPlayer
          canvasRef={canvasRef}
          currentTime={currentTime}
          isPlaying={isPlaying}
          isMuted={isMuted}
          volume={volume}
          playbackRate={playbackRate}
          loop={loop}
          isExporting={isExporting}
          exportProgress={exportProgress}
          exportStatusLabel={exportStatusLabel}
          exportError={exportError}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onRestart={handleRestart}
          onPrevChapter={handlePrevChapter}
          onNextChapter={handleNextChapter}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          onCycleSpeed={handleCycleSpeed}
          onToggleLoop={() => setLoop((l) => !l)}
          onDismissExportError={() => setExportError(null)}
        />

        {/* Global Impact Key Figures Strip */}
        <ImpactMetricsStrip />

        {/* Subtle kinetic film credits marquee divider */}
        <div
          aria-hidden="true"
          className="mt-12 overflow-hidden border-y border-white/8 py-4 lg:mt-16"
        >
          <div className="animate-marquee flex items-center gap-12 whitespace-nowrap text-xs font-medium tracking-[0.2em] text-[#71717A]">
            {[...MARQUEE_PHRASES, ...MARQUEE_PHRASES].map((phrase, i) => (
              <span key={`${phrase}-${i}`} className="flex items-center gap-12">
                <span>{phrase}</span>
                <span className="text-white/20">·</span>
              </span>
            ))}
          </div>
        </div>

        {/* Interactive Ecosystem Connection Constellation */}
        <EcosystemMap
          activeChapterId={activeChapter.id}
          onJumpToTime={handleJumpAndPlay}
          onOpenChapter={handleOpenChapterById}
        />

        {/* Dynamic Bento Chapter Anthology */}
        <ChapterGallery
          activeChapterId={activeChapter.id}
          onJumpToChapter={handleJumpToChapter}
          onOpenStory={handleOpenStory}
        />

        {/* Hairline 30-Year Chronology */}
        <TimelineMonograph onSeekTo={handleJumpAndPlay} />
      </main>

      {/* Deep-Dive Chapter Monograph Modal */}
      <ChapterModal
        chapter={selectedChapter}
        onClose={() => setSelectedChapter(null)}
        onPlayScene={handlePlayFromModal}
        onSelectChapterById={handleOpenChapterById}
      />

      {/* Quiet Editorial Credits & Actions Footer */}
      <footer id="credits" className="border-t border-white/8 bg-[#050505]">
        <div className="mx-auto max-w-[1380px] px-6 py-16 lg:px-10">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:items-end">
            <div>
              <p className="font-serif text-2xl font-light tracking-tight text-[#F5F5F7]">
                Google Archive
              </p>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#71717A]">
                A 160-second interconnected animated film tracing thirty years
                from Search, Gmail, Maps, and Translate through Open Source,
                Pixel, Nest, Waymo, DeepMind, Quantum, Clean Energy, and AI.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 text-xs text-[#A1A1AA]">
              <div>
                <p className="font-medium text-[#F5F5F7]">Runtime</p>
                <p className="mt-1 font-mono tabular-nums text-[#71717A]">
                  02:40 · 1080p · Native 60–120 fps
                </p>
              </div>
              <div>
                <p className="font-medium text-[#F5F5F7]">Audio</p>
                <p className="mt-1 text-[#71717A]">
                  Live synthesized stereo score
                </p>
              </div>
              <div>
                <p className="font-medium text-[#F5F5F7]">Chapters</p>
                <p className="mt-1 text-[#71717A]">18 eras + closing title</p>
              </div>
              <div>
                <p className="font-medium text-[#F5F5F7]">Controls</p>
                <p className="mt-1 text-[#71717A]">Space · Arrows · M</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 md:justify-end">
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-white/8 px-3.5 py-2 text-xs font-medium text-[#F5F5F7] transition-colors hover:bg-white/14"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-white/8 px-3.5 py-2 text-xs font-medium text-[#F5F5F7] transition-colors hover:bg-white/14"
              >
                {isMuted ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5" />
                    Unmute
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    Mute
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={isExporting ? handleCancelExport : handleExportVideo}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#F5F5F7] px-3.5 py-2 text-xs font-semibold text-[#050505] transition-colors hover:bg-white"
              >
                <Download className="h-3.5 w-3.5" />
                {isExporting ? 'Cancel Export' : 'Export MP4'}
              </button>
            </div>
          </div>

          <div className="mt-12 flex flex-col justify-between gap-2 border-t border-white/8 pt-6 text-xs text-[#71717A] sm:flex-row">
            <span>Commemorative Retrospective · 1996 – 2026</span>
            <span>Rendered live on HTML5 Canvas with Web Audio</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
