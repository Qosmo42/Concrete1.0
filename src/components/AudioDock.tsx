import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  Music,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine } from '../lib/audio';

interface AudioDockProps {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (v: number) => void;
}

function MiniEqualizer({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-end gap-[2px] h-3.5 w-3.5 justify-center"
    >
      <span
        className={`w-[2px] h-full rounded-full bg-gold-soft ${
          active ? 'eq-bar-1' : 'scale-y-50 opacity-70'
        }`}
      />
      <span
        className={`w-[2px] h-full rounded-full bg-gold-champagne ${
          active ? 'eq-bar-2' : 'scale-y-75 opacity-70'
        }`}
      />
      <span
        className={`w-[2px] h-full rounded-full bg-gold-soft ${
          active ? 'eq-bar-3' : 'scale-y-40 opacity-70'
        }`}
      />
    </span>
  );
}

export function AudioDock({
  isPlaying,
  isMuted,
  volume,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
}: AudioDockProps) {
  // Always starts collapsed as a discreet floating music button.
  // Neither collapsing nor hiding ever touches audio playback.
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const isAudiblyPlaying = isPlaying && !isMuted && volume > 0;

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const handleToggleExpand = () => {
    setExpanded((prev) => !prev);
  };

  const handleHide = () => {
    setExpanded(false);
    setHidden(true);
  };

  const handleRestore = () => {
    setHidden(false);
  };

  return (
    <div
      className="fixed z-40 bottom-[max(0.875rem,env(safe-area-inset-bottom))] right-[max(0.875rem,env(safe-area-inset-right))] sm:bottom-5 sm:right-5 pointer-events-none"
      aria-label="Background music control"
    >
      {/* Tucked-away edge handle when hidden — playback stays untouched */}
      {hidden ? (
        <button
          type="button"
          onClick={handleRestore}
          aria-label={isPlaying ? 'Show music control (music playing)' : 'Show music control'}
          title="Show music control"
          className="pointer-events-auto group flex items-center gap-1 -mr-[max(0.875rem,env(safe-area-inset-right))] sm:-mr-5 pl-2 pr-1.5 py-2 rounded-l-full bg-plum-velvet/75 hover:bg-plum-velvet/95 text-gold-soft border border-r-0 border-gold-champagne/30 backdrop-blur-md shadow-md transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:pl-2.5 motion-reduce:transition-none"
        >
          <ChevronLeft className="w-3.5 h-3.5 opacity-80 group-hover:-translate-x-0.5 transition-transform motion-reduce:transition-none" />
          {isAudiblyPlaying ? (
            <MiniEqualizer active />
          ) : (
            <Music className="w-3.5 h-3.5 text-gold-champagne/90" />
          )}
        </button>
      ) : (
        <div className="flex flex-col items-end gap-2">
          {/* Expandable compact player card */}
          <div
            role="region"
            aria-label="Music player"
            aria-hidden={!expanded}
            className={`origin-bottom-right transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
              expanded
                ? 'pointer-events-auto opacity-100 translate-y-0 scale-100'
                : 'pointer-events-none opacity-0 translate-y-2 scale-95 h-0 overflow-hidden'
            }`}
          >
            <div className="w-[min(256px,calc(100vw-2rem))] bg-plum-velvet/94 text-alabaster border border-gold-champagne/35 backdrop-blur-md shadow-2xl rounded-2xl p-3 space-y-2.5">
              {/* Header row with status + minimise & hide buttons */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MiniEqualizer active={isAudiblyPlaying} />
                  <span className="font-serif text-xs tracking-wide text-alabaster/90 truncate">
                    {isPlaying ? 'Now Playing' : 'Background Music'}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded(false);
                      toggleBtnRef.current?.focus();
                    }}
                    aria-label="Minimise music player"
                    title="Minimise"
                    tabIndex={expanded ? 0 : -1}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full text-alabaster/70 hover:text-gold-soft hover:bg-alabaster/10 transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleHide}
                    aria-label="Hide music player"
                    title="Hide (keeps music playing)"
                    tabIndex={expanded ? 0 : -1}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full text-alabaster/70 hover:text-rose-soft hover:bg-alabaster/10 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Playback & volume controls */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  tabIndex={expanded ? 0 : -1}
                  aria-label={isPlaying ? 'Pause background music' : 'Play background music'}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-gold-champagne text-plum-velvet hover:bg-gold-soft text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleMute}
                  tabIndex={expanded ? 0 : -1}
                  aria-label={isMuted ? 'Unmute music' : 'Mute music'}
                  title={isMuted ? 'Unmute' : 'Mute'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full text-alabaster/85 hover:text-gold-soft hover:bg-alabaster/10 transition-colors shrink-0"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  tabIndex={expanded ? 0 : -1}
                  value={isMuted ? 0 : volume}
                  aria-label="Music volume"
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    audioEngine.setVolume(val);
                    onChangeVolume(val);
                  }}
                  className="w-full min-w-[52px] accent-rose-electric cursor-pointer"
                />
              </div>

              <p className="text-[10px] font-mono text-alabaster/55 leading-tight">
                {expanded && isPlaying
                  ? 'Minimising or hiding keeps the music playing.'
                  : 'Tap Play whenever you would like music.'}
              </p>
            </div>
          </div>

          {/* Minimal floating circular music icon button */}
          <button
            ref={toggleBtnRef}
            type="button"
            onClick={handleToggleExpand}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? 'Collapse music player'
                : isPlaying
                ? 'Open music player (music playing)'
                : 'Open music player'
            }
            title={expanded ? 'Collapse music player' : 'Music player'}
            className={`pointer-events-auto relative inline-flex items-center justify-center w-10 h-10 rounded-full border backdrop-blur-md shadow-lg transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-electric ${
              expanded
                ? 'bg-rose-electric text-alabaster border-rose-soft/60 scale-95'
                : 'bg-plum-velvet/88 hover:bg-plum-velvet text-gold-soft border-gold-champagne/45 hover:border-gold-champagne hover:scale-105'
            }`}
          >
            {/* Subtle glowing indicator ring only when actively playing & collapsed */}
            {!expanded && isAudiblyPlaying && (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-full ring-1 ring-gold-champagne/55 animate-pulse motion-reduce:animate-none"
              />
            )}
            {expanded ? (
              <Music className="w-4 h-4" />
            ) : isAudiblyPlaying ? (
              <MiniEqualizer active />
            ) : (
              <Music className="w-4 h-4" />
            )}
            {/* Tiny dot if playing while muted so state stays clear */}
            {!expanded && isPlaying && (
              <span
                aria-hidden="true"
                className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                  isMuted || volume === 0 ? 'bg-alabaster/50' : 'bg-gold-soft'
                }`}
              />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
