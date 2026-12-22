import { FormEvent, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { useUIStore } from '../store/useUIStore';
import { filterTracks } from '../lib/formatters';
import { TrackList } from './TrackList';

export function PlaylistView() {
  const activePlaylistId = useUIStore((s) => s.activePlaylistId);
  const searchQuery = useUIStore((s) => s.searchQuery);
  const setActiveView = useUIStore((s) => s.setActiveView);

  const playlists = useLibraryStore((s) => s.playlists);
  const tracks = useLibraryStore((s) => s.tracks);
  const renamePlaylist = useLibraryStore((s) => s.renamePlaylist);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState('');

  const playlist = playlists.find((p) => p.id === activePlaylistId);

  if (!playlist) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm text-[var(--text-muted)]">Playlist not found.</p>
        <button
          type="button"
          onClick={() => setActiveView('library')}
          className="mt-3 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium"
        >
          Back to Library
        </button>
      </div>
    );
  }

  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const orderedTracks = playlist.trackIds
    .map((id) => trackMap.get(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const visibleTracks = filterTracks(orderedTracks, searchQuery);

  const handleRename = async (e: FormEvent) => {
    e.preventDefault();
    await renamePlaylist(playlist.id, draftName);
    setIsEditing(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Playlist utility bar */}
      <div className="px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3">
        {isEditing ? (
          <form onSubmit={handleRename} className="flex items-center gap-2 flex-1 max-w-sm">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              aria-label="Edit playlist name"
              autoFocus
              className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-[var(--bg-subtle)] border border-[var(--accent)] text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Save playlist name"
              className="p-1.5 rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
            >
              <Check size={15} />
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="Cancel rename"
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X size={15} />
            </button>
          </form>
        ) : (
          <p className="text-xs text-[var(--text-muted)]">
            Drag rows or use arrow buttons to reorder tracks in this playlist.
          </p>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {!isEditing && (
            <button
              type="button"
              onClick={() => {
                setDraftName(playlist.name);
                setIsEditing(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Pencil size={13} />
              Rename
            </button>
          )}
          <button
            type="button"
            onClick={() => deletePlaylist(playlist.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 size={13} />
            Delete Playlist
          </button>
        </div>
      </div>

      <TrackList
        title={playlist.name}
        subtitle="Custom order"
        tracks={visibleTracks}
        sortable={false}
        playlistId={searchQuery ? undefined : playlist.id}
        emptyTitle={searchQuery ? 'No matching tracks' : 'This playlist is empty'}
        emptyDescription={
          searchQuery
            ? 'Try clearing your search filter to see tracks in this playlist.'
            : 'Open your Library and click the + playlist icon on any track to add it here.'
        }
      />
    </div>
  );
}
