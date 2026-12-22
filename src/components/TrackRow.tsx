import { DragEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Heart,
  ListPlus,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { Track } from '../types';
import { formatTime } from '../lib/formatters';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { AlbumArt } from './AlbumArt';

interface TrackRowProps {
  track: Track;
  index: number;
  totalCount: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  playlistId?: string;
  draggable?: boolean;
  onDragStart?: (index: number, e: DragEvent<HTMLTableRowElement>) => void;
  onDragOver?: (index: number, e: DragEvent<HTMLTableRowElement>) => void;
  onDrop?: (index: number, e: DragEvent<HTMLTableRowElement>) => void;
  isDragTarget?: boolean;
}

export function TrackRow({
  track,
  index,
  totalCount,
  isCurrent,
  isPlaying,
  onPlay,
  playlistId,
  draggable = false,
  onDragStart,
  onDragOver,
  onDrop,
  isDragTarget = false,
}: TrackRowProps) {
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const deleteTrack = useLibraryStore((s) => s.deleteTrack);
  const playlists = useLibraryStore((s) => s.playlists);
  const addTrackToPlaylist = useLibraryStore((s) => s.addTrackToPlaylist);
  const removeTrackFromPlaylist = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const reorderPlaylistTracks = useLibraryStore((s) => s.reorderPlaylistTracks);
  const handleTrackDeleted = usePlayerStore((s) => s.handleTrackDeleted);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const handleDeleteFromLibrary = async () => {
    handleTrackDeleted(track.id);
    await deleteTrack(track.id);
  };

  return (
    <tr
      draggable={draggable}
      onDragStart={(e) => onDragStart?.(index, e)}
      onDragOver={(e) => onDragOver?.(index, e)}
      onDrop={(e) => onDrop?.(index, e)}
      onDoubleClick={onPlay}
      className={`group border-b border-[var(--border-subtle)] transition-colors ${
        isDragTarget
          ? 'bg-[var(--accent-soft)]'
          : isCurrent
            ? 'bg-[var(--accent-soft)]/70'
            : 'hover:bg-[var(--bg-subtle)]/80'
      }`}
    >
      {/* Index / Play button */}
      <td className="py-2.5 pl-4 pr-2 w-12 align-middle">
        <div className="flex items-center gap-1">
          {draggable && (
            <span
              className="cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              title="Drag to reorder"
              aria-hidden="true"
            >
              <GripVertical size={14} />
            </span>
          )}
          <button
            type="button"
            onClick={onPlay}
            aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
              isCurrent
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:bg-[var(--accent)] hover:text-white'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause size={13} fill="currentColor" />
            ) : (
              <Play size={13} fill="currentColor" className="translate-x-[0.5px]" />
            )}
          </button>
        </div>
      </td>

      {/* Title + Art */}
      <td className="py-2.5 px-2 max-w-[260px] sm:max-w-[340px] align-middle">
        <div className="flex items-center gap-3 min-w-0">
          <AlbumArt src={track.coverArt} alt={`${track.album} cover`} size="sm" />
          <div className="min-w-0">
            <button
              type="button"
              onClick={onPlay}
              className={`block text-left text-sm font-medium truncate max-w-full hover:underline ${
                isCurrent ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {track.title}
            </button>
            <p className="text-xs text-[var(--text-muted)] truncate md:hidden">
              {track.artist}
            </p>
          </div>
        </div>
      </td>

      {/* Artist */}
      <td className="hidden md:table-cell py-2.5 px-2 text-sm text-[var(--text-secondary)] max-w-[180px] truncate align-middle">
        {track.artist}
      </td>

      {/* Album */}
      <td className="hidden lg:table-cell py-2.5 px-2 text-sm text-[var(--text-muted)] max-w-[200px] truncate align-middle">
        {track.album}
      </td>

      {/* Duration */}
      <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-[var(--text-muted)] w-16 align-middle">
        {formatTime(track.duration)}
      </td>

      {/* Favorite */}
      <td className="py-2.5 px-1 text-center w-10 align-middle">
        <button
          type="button"
          onClick={() => toggleFavorite(track.id)}
          aria-label={
            track.isFavorite
              ? `Remove ${track.title} from favorites`
              : `Add ${track.title} to favorites`
          }
          aria-pressed={track.isFavorite}
          className={`p-1.5 rounded-md transition-colors ${
            track.isFavorite
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Heart size={15} fill={track.isFavorite ? 'currentColor' : 'none'} />
        </button>
      </td>

      {/* Actions */}
      <td className="py-2.5 pl-1 pr-4 w-24 align-middle">
        <div className="flex items-center justify-end gap-1 relative" ref={menuRef}>
          {playlistId && (
            <>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => reorderPlaylistTracks(playlistId, index, index - 1)}
                aria-label={`Move ${track.title} up`}
                title="Move up"
                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 disabled:pointer-events-none"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                disabled={index === totalCount - 1}
                onClick={() => reorderPlaylistTracks(playlistId, index, index + 1)}
                aria-label={`Move ${track.title} down`}
                title="Move down"
                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 disabled:pointer-events-none"
              >
                <ArrowDown size={14} />
              </button>
            </>
          )}

          {/* Add to playlist menu trigger */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={`Add ${track.title} to playlist`}
            aria-expanded={menuOpen}
            title="Add to playlist"
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <ListPlus size={15} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={`Playlists for ${track.title}`}
              className="absolute right-0 top-9 z-30 w-52 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl py-1.5 text-left"
            >
              <p className="px-3 py-1 text-xs font-semibold text-[var(--text-muted)]">
                Add to playlist
              </p>
              {playlists.length === 0 ? (
                <p className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  Create a playlist in the sidebar first.
                </p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      await addTrackToPlaylist(pl.id, track.id);
                      setMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] truncate transition-colors"
                  >
                    {pl.name}
                  </button>
                ))
              )}
            </div>
          )}

          {playlistId ? (
            <button
              type="button"
              onClick={() => removeTrackFromPlaylist(playlistId, track.id)}
              aria-label={`Remove ${track.title} from playlist`}
              title="Remove from playlist"
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-rose-500 hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <X size={15} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDeleteFromLibrary}
              aria-label={`Delete ${track.title} from library`}
              title="Delete from library"
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-rose-500 hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
