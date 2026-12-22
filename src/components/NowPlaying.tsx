import { ChangeEvent, useEffect, useRef } from 'react';
import {
  ChevronDown,
  FileUp,
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { formatTime, getActiveLyricIndex } from '../lib/formatters';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';
import { AlbumArt } from './AlbumArt';

export function NowPlaying() {
  const nowPlayingOpen = useUIStore((s) => s.nowPlayingOpen);
  const nowPlayingTab = useUIStore((s) => s.nowPlayingTab);
  const closeNowPlaying = useUIStore((s) => s.closeNowPlaying);
  const setNowPlayingTab = useUIStore((s) => s.setNowPlayingTab);
  const setEqualizerOpen = useUIStore((s) => s.setEqualizerOpen);

  const tracks = useLibraryStore((s) => s.tracks);
  const lyricsByTrackId = useLibraryStore((s) => s.lyricsByTrackId);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const importLyricsForTrack = useLibraryStore((s) => s.importLyricsForTrack);
  const clearLyricsForTrack = useLibraryStore((s) => s.clearLyricsForTrack);

  const currentTrackId = usePlayerStore((s) => s.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const queue = usePlayerStore((s) => s.queue);
  const shuffledQueue = usePlayerStore((s) => s.shuffledQueue);

  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const previousTrack = usePlayerStore((s) => s.previousTrack);
  const seek = usePlayerStore((s) => s.seek);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const lrcInputRef = useRef<HTMLInputElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);

  const currentTrack = tracks.find((t) => t.id === currentTrackId) ?? null;
  const trackLyrics = currentTrack ? lyricsByTrackId[currentTrack.id] : undefined;
  const activeLyricIndex =
    trackLyrics && trackLyrics.isSynced
      ? getActiveLyricIndex(trackLyrics.lines, currentTime)
      : -1;

  useEffect(() => {
    if (nowPlayingOpen && nowPlayingTab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, nowPlayingOpen, nowPlayingTab]);

  useEffect(() => {
    if (!nowPlayingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNowPlaying();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nowPlayingOpen, closeNowPlaying]);

  if (!nowPlayingOpen) return null;

  const effectiveDuration = duration || currentTrack?.duration || 0;
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const activeQueueIds = shuffle ? shuffledQueue : queue;
  const queueTracks = activeQueueIds
    .map((id) => trackMap.get(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const handleLrcFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && currentTrack) {
      await importLyricsForTrack(currentTrack.id, file);
    }
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing expanded view"
      className="fixed inset-0 z-40 bg-[var(--bg-canvas)] flex flex-col overflow-hidden"
    >
      {/* Top header */}
      <header className="h-14 px-5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={closeNowPlaying}
          aria-label="Close Now Playing"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <ChevronDown size={18} />
          Back to Library
        </button>

        <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
          Now Playing
        </span>

        <button
          type="button"
          onClick={() => setEqualizerOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <SlidersHorizontal size={14} />
          Equalizer
        </button>
      </header>

      {/* Main split layout */}
      <div className="flex-1 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Artwork & Transport */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center p-6 sm:p-10 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)]">
          <AlbumArt
            src={currentTrack?.coverArt}
            alt={currentTrack ? `${currentTrack.album} cover` : 'No track selected'}
            size="xl"
            className="shadow-xl"
          />

          <div className="mt-7 w-full max-w-md text-center space-y-1.5">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] truncate">
              {currentTrack ? currentTrack.title : 'No Track Playing'}
            </h2>
            <p className="text-base text-[var(--text-secondary)] truncate">
              {currentTrack ? currentTrack.artist : 'Choose a song from your library'}
            </p>
            {currentTrack && (
              <div className="flex items-center justify-center flex-wrap gap-2 text-xs text-[var(--text-muted)] pt-1">
                <span>{currentTrack.album}</span>
                {currentTrack.genre && currentTrack.genre !== 'Unknown Genre' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{currentTrack.genre}</span>
                  </>
                )}
                {currentTrack.year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{currentTrack.year}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Scrubber */}
          <div className="mt-7 w-full max-w-md space-y-1.5">
            <div className="relative flex items-center h-4">
              <div className="w-full h-1.5 rounded-full bg-[var(--slider-track)] overflow-hidden pointer-events-none">
                <div
                  className="h-full bg-[var(--accent)] rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration || 100}
                step={0.1}
                value={currentTime}
                disabled={!currentTrack}
                aria-label="Now Playing seek bar"
                onChange={(e) => seek(parseFloat(e.target.value))}
                className="mf-range absolute inset-0 w-full h-full"
              />
            </div>
            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[var(--text-muted)]">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(effectiveDuration)}</span>
            </div>
          </div>

          {/* Transport buttons */}
          <div className="mt-5 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              aria-pressed={shuffle}
              className={`p-2 rounded-lg transition-colors ${
                shuffle
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Shuffle size={18} />
            </button>

            <button
              type="button"
              onClick={() => previousTrack()}
              aria-label="Previous track"
              className="p-2.5 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <SkipBack size={22} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={() => togglePlayPause()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-14 h-14 rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] flex items-center justify-center shadow-lg transition-transform active:scale-95"
            >
              {isPlaying ? (
                <Pause size={24} fill="currentColor" />
              ) : (
                <Play size={24} fill="currentColor" className="translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => nextTrack(false)}
              aria-label="Next track"
              className="p-2.5 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <SkipForward size={22} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode: ${repeat}`}
              className={`p-2 rounded-lg transition-colors ${
                repeat !== 'off'
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
          </div>

          {currentTrack && (
            <button
              type="button"
              onClick={() => toggleFavorite(currentTrack.id)}
              className="mt-5 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Heart
                size={15}
                className={currentTrack.isFavorite ? 'text-[var(--accent)]' : ''}
                fill={currentTrack.isFavorite ? 'currentColor' : 'none'}
              />
              {currentTrack.isFavorite ? 'Favorited' : 'Add to Favorites'}
            </button>
          )}
        </div>

        {/* Right: Queue & Synced Lyrics Tabs */}
        <div className="lg:col-span-6 flex flex-col min-h-[360px] lg:min-h-0 bg-[var(--bg-surface)]">
          <div className="px-6 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0">
            <div
              role="tablist"
              aria-label="Now Playing panels"
              className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-subtle)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={nowPlayingTab === 'queue'}
                onClick={() => setNowPlayingTab('queue')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  nowPlayingTab === 'queue'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Up Next ({queueTracks.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={nowPlayingTab === 'lyrics'}
                onClick={() => setNowPlayingTab('lyrics')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  nowPlayingTab === 'lyrics'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Lyrics
              </button>
            </div>

            {nowPlayingTab === 'lyrics' && currentTrack && (
              <div className="flex items-center gap-2">
                <input
                  ref={lrcInputRef}
                  type="file"
                  accept=".lrc,.txt"
                  onChange={handleLrcFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => lrcInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                >
                  <FileUp size={14} />
                  Import .lrc
                </button>
                {trackLyrics && (
                  <button
                    type="button"
                    onClick={() => clearLyricsForTrack(currentTrack.id)}
                    aria-label="Clear track lyrics"
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-[var(--bg-subtle)]"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {nowPlayingTab === 'queue' ? (
              queueTracks.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <ListMusic size={28} className="text-[var(--text-muted)] mb-3" />
                  <p className="text-sm font-medium text-[var(--text-secondary)]">
                    Queue is empty
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Play any track from your library or playlists to build the queue.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {queueTracks.map((track, idx) => {
                    const isCurrent = track.id === currentTrackId;
                    return (
                      <button
                        key={`${track.id}-${idx}`}
                        type="button"
                        onClick={() => playTrack(track.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                          isCurrent
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="font-mono text-xs tabular-nums text-[var(--text-muted)] w-6 text-right shrink-0">
                          {idx + 1}
                        </span>
                        <AlbumArt src={track.coverArt} alt={track.album} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{track.title}</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">{track.artist}</p>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[var(--text-muted)] shrink-0">
                          {formatTime(track.duration)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )
            ) : !currentTrack ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <p className="text-sm text-[var(--text-muted)]">
                  Start playing a track to view or import .lrc lyrics.
                </p>
              </div>
            ) : !trackLyrics ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  No lyrics loaded for "{currentTrack.title}"
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                  Import a local .lrc (time-synced) or .txt file to follow along and click any
                  line to seek.
                </p>
                <button
                  type="button"
                  onClick={() => lrcInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <FileUp size={15} />
                  Import .lrc Lyrics File
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-w-lg mx-auto py-4">
                {trackLyrics.fileName && (
                  <p className="text-xs text-[var(--text-muted)] mb-4">
                    Source: {trackLyrics.fileName} ·{' '}
                    {trackLyrics.isSynced ? 'Time-synced (click any line to seek)' : 'Plain text'}
                  </p>
                )}
                {trackLyrics.lines.map((line, idx) => {
                  const isActive = trackLyrics.isSynced && idx === activeLyricIndex;
                  return (
                    <button
                      key={`${line.time}-${idx}`}
                      ref={isActive ? activeLineRef : undefined}
                      type="button"
                      disabled={!trackLyrics.isSynced}
                      onClick={() => trackLyrics.isSynced && seek(line.time)}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-baseline gap-3 ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold text-base'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] text-sm'
                      } disabled:cursor-default`}
                    >
                      {trackLyrics.isSynced && (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                          {formatTime(line.time)}
                        </span>
                      )}
                      <span className="leading-relaxed">{line.text}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
