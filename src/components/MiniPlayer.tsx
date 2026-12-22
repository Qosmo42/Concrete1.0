import React, { useEffect, useRef } from 'react';
import { Pause, Play } from 'lucide-react';
import { Book } from '../types';
import {
  useAudioPlayerActions,
  useAudioPlayerState,
} from '../contexts/AudioPlayerContext';

interface MiniPlayerProps {
  accentColor: string;
  isVisible: boolean;
  onOpenBook: (book: Book) => void;
}

const MiniPlayer = React.memo(function MiniPlayer({
  accentColor,
  isVisible,
  onOpenBook,
}: MiniPlayerProps) {
  const {
    activeAudioBook,
    isPlaying,
    isTtsConnecting,
    currentPage,
  } = useAudioPlayerState();
  const { togglePlayPause } = useAudioPlayerActions();

  const barRef = useRef<HTMLDivElement>(null);
  const shouldShow = Boolean(activeAudioBook && isVisible);

  useEffect(() => {
    const updateOffset = () => {
      if (!shouldShow || !barRef.current) {
        document.documentElement.style.setProperty('--miniplayer-offset', '0px');
        return;
      }
      const height = Math.round(barRef.current.getBoundingClientRect().height);
      document.documentElement.style.setProperty(
        '--miniplayer-offset',
        height > 0 ? `${height + 8}px` : '0px'
      );
    };

    updateOffset();
    if (!shouldShow || !barRef.current) {
      return () => {
        document.documentElement.style.setProperty('--miniplayer-offset', '0px');
      };
    }

    const observer = new ResizeObserver(updateOffset);
    observer.observe(barRef.current);
    return () => {
      observer.disconnect();
      document.documentElement.style.setProperty('--miniplayer-offset', '0px');
    };
  }, [shouldShow]);

  if (!shouldShow || !activeAudioBook) return null;

  return (
    <div
      className="absolute bottom-[calc(var(--nav-height,60px)+max(12px,calc(env(safe-area-inset-bottom)-8px))+10px)] left-1/2 -translate-x-1/2 z-40 w-full max-w-xs px-4 transition-all duration-300"
    >
      <div
        ref={barRef}
        className="liquid-glass relative overflow-hidden rounded-2xl px-2.5 py-2 flex items-center gap-2.5 shadow-xl border border-white/10 dark:border-white/10"
        style={{
          boxShadow: `0 6px 24px rgba(0, 0, 0, 0.28), inset 0 1px 1px rgba(255, 255, 255, 0.1)`,
        }}
      >
        {/* Cover + Title (tap to reopen reader) */}
        <button
          type="button"
          onClick={() => onOpenBook({ ...activeAudioBook, currentPage })}
          className="flex items-center gap-2.5 flex-1 min-w-0 text-left focus:outline-none"
          title={`Abrir ${activeAudioBook.title}`}
        >
          <div className="relative w-9 h-11 rounded-lg overflow-hidden flex-shrink-0 shadow-md flex items-center justify-center bg-white/5">
            {activeAudioBook.coverImage ? (
              <img
                src={activeAudioBook.coverImage}
                alt={activeAudioBook.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <>
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${activeAudioBook.coverColor} opacity-90`}
                />
                <span className="relative z-10 text-lg leading-none select-none">
                  {activeAudioBook.coverEmoji}
                </span>
              </>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-gray-900 dark:text-white truncate leading-tight">
              {activeAudioBook.title}
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5 leading-tight">
              {activeAudioBook.author || 'Autor Desconhecido'}
            </p>
          </div>
        </button>

        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlayPause();
          }}
          className="relative w-9 h-9 rounded-full text-white flex items-center justify-center flex-shrink-0 shadow-md active:scale-95 transition"
          style={{ backgroundColor: accentColor }}
          title={isPlaying ? 'Pausar leitura' : 'Retomar leitura'}
        >
          {isPlaying && isTtsConnecting && (
            <span className="absolute inset-0 rounded-full border-2 border-white/60 border-t-transparent animate-spin pointer-events-none" />
          )}
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>
    </div>
  );
});

export default MiniPlayer;
