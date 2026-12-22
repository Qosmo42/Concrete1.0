import { DragEvent, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderPlus,
  Heart,
  Music,
  Play,
  Shuffle,
  Upload,
} from 'lucide-react';
import { SortField, Track } from '../types';
import { formatTotalDuration } from '../lib/formatters';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';
import { TrackRow } from './TrackRow';

interface TrackListProps {
  title: string;
  subtitle?: string;
  tracks: Track[];
  sortable?: boolean;
  playlistId?: string;
  emptyTitle: string;
  emptyDescription: string;
  showImportActions?: boolean;
  onAddFiles?: () => void;
  onAddFolder?: () => void;
}

export function TrackList({
  title,
  subtitle,
  tracks,
  sortable = true,
  playlistId,
  emptyTitle,
  emptyDescription,
  showImportActions = false,
  onAddFiles,
  onAddFolder,
}: TrackListProps) {
  const sortField = useUIStore((s) => s.sortField);
  const sortDirection = useUIStore((s) => s.sortDirection);
  const toggleSort = useUIStore((s) => s.toggleSort);

  const currentTrackId = usePlayerStore((s) => s.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const playQueue = usePlayerStore((s) => s.playQueue);

  const reorderPlaylistTracks = useLibraryStore((s) => s.reorderPlaylistTracks);
  const loadSampleTracks = useLibraryStore((s) => s.loadSampleTracks);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const totalSeconds = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const queueIds = tracks.map((t) => t.id);

  const handleRowPlay = (track: Track) => {
    if (currentTrackId === track.id) {
      togglePlayPause();
    } else {
      playTrack(track.id, queueIds);
    }
  };

  const handleDragStart = (index: number, e: DragEvent<HTMLTableRowElement>) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (index: number, e: DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (targetIndex: number, e: DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    const fromIdx = dragIndex;
    setDragIndex(null);
    setDragOverIndex(null);
    if (playlistId && fromIdx !== null && fromIdx !== targetIndex) {
      reorderPlaylistTracks(playlistId, fromIdx, targetIndex);
    }
  };

  const renderSortHeader = (field: SortField, label: string, alignRight = false) => {
    const isActive = sortable && sortField === field;
    if (!sortable) {
      return <span>{label}</span>;
    }
    return (
      <button
        type="button"
        onClick={() => toggleSort(field)}
        aria-label={`Sort by ${label}`}
        className={`inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors ${
          alignRight ? 'justify-end ml-auto' : ''
        } ${isActive ? 'text-[var(--text-primary)] font-semibold' : ''}`}
      >
        <span>{label}</span>
        {isActive &&
          (sortDirection === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
      </button>
    );
  };

  return (
    <section className="flex-1 flex flex-col min-h-0">
      {/* Header strip */}
      <div className="px-6 py-5 border-b border-[var(--border-subtle)] flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {title}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-mono tabular-nums">
              {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatTotalDuration(totalSeconds)}</span>
            {subtitle && (
              <>
                <span aria-hidden="true">·</span>
                <span>{subtitle}</span>
              </>
            )}
          </div>
        </div>

        {tracks.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => playQueue(queueIds, false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <Play size={15} fill="currentColor" />
              Play All
            </button>
            <button
              type="button"
              onClick={() => playQueue(queueIds, true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle size={15} />
              Shuffle
            </button>
          </div>
        )}
      </div>

      {/* Table or Empty State */}
      {tracks.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
              <Music size={26} strokeWidth={1.6} />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {emptyTitle}
              </h2>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {emptyDescription}
              </p>
            </div>
            {showImportActions && (
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                {onAddFiles && (
                  <button
                    type="button"
                    onClick={onAddFiles}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                  >
                    <Upload size={16} />
                    Add Audio Files
                  </button>
                )}
                {onAddFolder && (
                  <button
                    type="button"
                    onClick={onAddFolder}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                  >
                    <FolderPlus size={16} />
                    Scan Folder
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadSampleTracks()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                >
                  Load Sample Tracks
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-b border-[var(--border-subtle)]">
              <tr className="text-xs font-medium text-[var(--text-muted)]">
                <th scope="col" className="py-2.5 pl-4 pr-2 w-12">
                  <span className="sr-only">Play</span>
                </th>
                <th scope="col" className="py-2.5 px-2">
                  {renderSortHeader('title', 'Title')}
                </th>
                <th scope="col" className="hidden md:table-cell py-2.5 px-2">
                  {renderSortHeader('artist', 'Artist')}
                </th>
                <th scope="col" className="hidden lg:table-cell py-2.5 px-2">
                  {renderSortHeader('album', 'Album')}
                </th>
                <th scope="col" className="py-2.5 px-2 text-right w-16">
                  {renderSortHeader('duration', 'Time', true)}
                </th>
                <th scope="col" className="py-2.5 px-1 text-center w-10">
                  <span className="inline-flex items-center justify-center">
                    <Heart size={13} aria-hidden="true" />
                    <span className="sr-only">Favorite</span>
                  </span>
                </th>
                <th scope="col" className="py-2.5 pl-1 pr-4 text-right w-24">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody data-testid="track-list-body">
              {tracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  totalCount={tracks.length}
                  isCurrent={currentTrackId === track.id}
                  isPlaying={isPlaying}
                  onPlay={() => handleRowPlay(track)}
                  playlistId={playlistId}
                  draggable={Boolean(playlistId)}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  isDragTarget={dragOverIndex === idx && dragIndex !== idx}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
