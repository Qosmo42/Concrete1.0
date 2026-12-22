import { useEffect, useState } from 'react';
import {
  FileText,
  Heart,
  Maximize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatTime } from '../lib/formatters';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';
import { AlbumArt } from './AlbumArt';

export function PlayerBar() {
  const tracks = useLibraryStore((s) => s.tracks);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);

  const currentTrackId = usePlayerStore((s) => s.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);

  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const stop = usePlayerStore((s) => s.stop);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const previousTrack = usePlayerStore((s) => s.previousTrack);
  const seek = usePlayerStore((s) => s.seek);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);

  const openNowPlaying = useUIStore((s) => s.openNowPlaying);
  const toggleEqualizer = useUIStore((s) => s.toggleEqualizer);
  const equalizerOpen = useUIStore((s) => s.equalizerOpen);

  const [isSeeking, setIsSeeking] = useState(false);
  const [seekPreview, setSeekPreview] = useState(0);
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [sleepRemaining, setSleepRemaining] = useState<string>('');

  const currentTrack = tracks.find((t) => t.id === currentTrackId) ?? null;
  const effectiveDuration = duration || currentTrack?.duration || 0;
  const displayTime = isSeeking ? seekPreview : currentTime;
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (displayTime / effectiveDuration) * 100) : 0;

  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setSleepRemaining('');
      return;
    }
    const update = () => {
      const diffSec = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
      setSleepRemaining(formatTime(diffSec));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAt]);

  const effectiveVolume = isMuted ? 0 : volume;

  return (
    <footer
      aria-label="Music player controls"
      className="h-20 sm:h-22 shrink-0 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-6 z-20"
    >
      {/* Left: Track Info + Clickable Album Art */}
      <div className="flex items-center gap-3 min-w-0 w-[44%] md:w-[28%]">
        <button
          type="button"
          onClick={() => openNowPlaying('queue')}
          aria-label={
            currentTrack
              ? `Open Now Playing view for ${currentTrack.title}`
              : 'Open Now Playing view'
          }
          title="Open Now Playing"
          className="relative group shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <AlbumArt
            src={currentTrack?.coverArt}
            alt={currentTrack ? `${currentTrack.album} cover` : 'No track selected'}
            size="md"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-lg bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
          >
            <Maximize2 size={15} />
          </span>
        </button>

        <div className="min-w-0 max-w-[180px] sm:max-w-[210px]">
          {currentTrack ? (
            <>
              <button
                type="button"
                onClick={() => openNowPlaying('queue')}
                className="block text-left text-sm font-semibold text-[var(--text-primary)] truncate max-w-full hover:underline"
              >
                {currentTrack.title}
              </button>
              <p className="text-xs text-[var(--text-muted)] truncate">{currentTrack.artist}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-[var(--text-secondary)] truncate">
                Not Playing
              </p>
              <p className="text-xs text-[var(--text-muted)] truncate">
                Select a track to begin
              </p>
            </>
          )}
        </div>

        {currentTrack && (
          <button
            type="button"
            onClick={() => toggleFavorite(currentTrack.id)}
            aria-label={
              currentTrack.isFavorite ? 'Remove current track from favorites' : 'Add current track to favorites'
            }
            aria-pressed={currentTrack.isFavorite}
            className={`hidden sm:inline-flex p-1.5 rounded-md transition-colors shrink-0 ${
              currentTrack.isFavorite
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Heart size={16} fill={currentTrack.isFavorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      {/* Center: Playback Controls + Seek Bar */}
      <div className="flex flex-col items-center justify-center flex-1 max-w-xl min-w-0 gap-1.5">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            aria-pressed={shuffle}
            title="Shuffle"
            className={`hidden sm:inline-flex p-1.5 rounded-md transition-colors ${
              shuffle
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Shuffle size={15} />
          </button>

          <button
            type="button"
            onClick={() => previousTrack()}
            aria-label="Previous track"
            title="Previous (P)"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <SkipBack size={18} fill="currentColor" />
          </button>

          <button
            type="button"
            onClick={() => togglePlayPause()}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-9 h-9 rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] flex items-center justify-center shadow-sm transition-transform active:scale-95 shrink-0"
          >
            {isPlaying ? (
              <Pause size={17} fill="currentColor" />
            ) : (
              <Play size={17} fill="currentColor" className="translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            onClick={stop}
            aria-label="Stop playback"
            title="Stop"
            className="hidden sm:inline-flex p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Square size={14} fill="currentColor" />
          </button>

          <button
            type="button"
            onClick={() => nextTrack(false)}
            aria-label="Next track"
            title="Next (N)"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <SkipForward size={18} fill="currentColor" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode: ${repeat}`}
            title={`Repeat: ${repeat}`}
            className={`hidden sm:inline-flex p-1.5 rounded-md transition-colors ${
              repeat !== 'off'
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
        </div>

        {/* Seek scrubber */}
        <div className="w-full flex items-center gap-2.5">
          <span
            data-testid="player-current-time"
            className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] w-10 text-right shrink-0"
          >
            {formatTime(displayTime)}
          </span>

          <div className="relative flex-1 flex items-center h-4">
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
              value={displayTime}
              disabled={!currentTrack}
              aria-label="Seek audio position"
              onMouseDown={() => {
                setIsSeeking(true);
                setSeekPreview(currentTime);
              }}
              onTouchStart={() => {
                setIsSeeking(true);
                setSeekPreview(currentTime);
              }}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setSeekPreview(val);
                if (!isSeeking) {
                  seek(val);
                }
              }}
              onMouseUp={(e) => {
                const val = parseFloat((e.target as HTMLInputElement).value);
                setIsSeeking(false);
                seek(val);
              }}
              onTouchEnd={(e) => {
                const val = parseFloat((e.target as HTMLInputElement).value);
                setIsSeeking(false);
                seek(val);
              }}
              className="mf-range absolute inset-0 w-full h-full opacity-95 disabled:cursor-not-allowed"
            />
          </div>

          <span
            data-testid="player-duration"
            className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] w-10 shrink-0"
          >
            {formatTime(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Right: Lyrics, EQ, Sleep Timer, Volume */}
      <div className="hidden md:flex items-center justify-end gap-2 w-[28%] relative">
        <button
          type="button"
          onClick={() => openNowPlaying('lyrics')}
          aria-label="Open synced lyrics panel"
          title="Lyrics"
          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <FileText size={16} />
        </button>

        <button
          type="button"
          onClick={toggleEqualizer}
          aria-label="Toggle equalizer"
          aria-expanded={equalizerOpen}
          title="Equalizer"
          className={`p-2 rounded-lg transition-colors ${
            equalizerOpen
              ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <SlidersHorizontal size={16} />
        </button>

        {/* Sleep timer popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setSleepMenuOpen((prev) => !prev)}
            aria-label="Sleep timer"
            aria-expanded={sleepMenuOpen}
            title="Sleep timer"
            className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs transition-colors ${
              sleepTimerEndsAt
                ? 'text-[var(--accent)] bg-[var(--accent-soft)] font-mono tabular-nums'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Moon size={15} />
            {sleepRemaining && <span>{sleepRemaining}</span>}
          </button>

          {sleepMenuOpen && (
            <div
              role="menu"
              aria-label="Sleep timer presets"
              className="absolute right-0 bottom-11 z-40 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl py-1.5"
            >
              <p className="px-3 py-1 text-xs font-semibold text-[var(--text-muted)]">
                Sleep Timer
              </p>
              {[15, 30, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSleepTimer(mins);
                    setSleepMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  {mins} minutes
                </button>
              ))}
              {sleepTimerEndsAt && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSleepTimer(null);
                    setSleepMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-sm text-rose-500 hover:bg-rose-500/10 border-t border-[var(--border-subtle)] mt-1 pt-2"
                >
                  Turn off timer
                </button>
              )}
            </div>
          )}
        </div>

        {/* Volume mute + slider */}
        <div className="flex items-center gap-2 ml-1">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted || volume === 0 ? 'Unmute volume' : 'Mute volume'}
            title={isMuted ? 'Unmute' : 'Mute'}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            {isMuted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>

          <div className="relative w-24 flex items-center h-4">
            <div className="w-full h-1.5 rounded-full bg-[var(--slider-track)] overflow-hidden pointer-events-none">
              <div
                className="h-full bg-[var(--text-primary)] rounded-full"
                style={{ width: `${effectiveVolume * 100}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={effectiveVolume}
              aria-label="Volume"
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="mf-range absolute inset-0 w-full h-full"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
