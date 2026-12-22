import { FormEvent, useState } from 'react';
import {
  Clock,
  Disc3,
  Heart,
  Library,
  ListMusic,
  Moon,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';
import { NavView } from '../types';

export function Sidebar() {
  const activeView = useUIStore((s) => s.activeView);
  const activePlaylistId = useUIStore((s) => s.activePlaylistId);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);

  const tracks = useLibraryStore((s) => s.tracks);
  const playlists = useLibraryStore((s) => s.playlists);
  const recentlyPlayed = useLibraryStore((s) => s.recentlyPlayed);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const renamePlaylist = useLibraryStore((s) => s.renamePlaylist);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);

  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);

  const [isCreating, setIsCreating] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const favoritesCount = tracks.filter((t) => t.isFavorite).length;

  const navItems: { id: Exclude<NavView, 'playlist'>; label: string; icon: typeof Library; count?: number }[] = [
    { id: 'library', label: 'Library', icon: Library, count: tracks.length },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: favoritesCount },
    { id: 'recent', label: 'Recently Played', icon: Clock, count: recentlyPlayed.length },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const created = await createPlaylist(newPlaylistName);
    if (created) {
      setNewPlaylistName('');
      setIsCreating(false);
      setActiveView('playlist', created.id);
    }
  };

  const handleRenameSubmit = async (e: FormEvent, playlistId: string) => {
    e.preventDefault();
    await renamePlaylist(playlistId, editingName);
    setEditingPlaylistId(null);
    setEditingName('');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between h-14 px-5 border-b border-[var(--border-subtle)] shrink-0">
        <button
          type="button"
          onClick={() => setActiveView('library')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] rounded-md"
        >
          <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
            <Disc3 size={16} strokeWidth={2.2} />
          </span>
          <span className="font-display font-bold text-base tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            MusicFlow
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <X size={18} />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Primary navigation" className="px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon size={17} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Playlists section */}
      <div className="flex-1 flex flex-col min-h-0 px-3 pt-2 pb-4 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-xs font-semibold text-[var(--text-muted)] tracking-wide">
            Playlists
          </span>
          <button
            type="button"
            onClick={() => setIsCreating((prev) => !prev)}
            aria-label="Create new playlist"
            title="New playlist"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Plus size={15} />
          </button>
        </div>

        {isCreating && (
          <form onSubmit={handleCreateSubmit} className="px-2 pb-2 space-y-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Playlist name..."
              aria-label="New playlist name"
              autoFocus
              className="w-full px-2.5 py-1.5 text-sm rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setNewPlaylistName('');
                }}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
          {playlists.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[var(--text-muted)] leading-relaxed">
              No playlists yet. Click + to organize your tracks.
            </p>
          ) : (
            playlists.map((playlist) => {
              const isSelected = activeView === 'playlist' && activePlaylistId === playlist.id;
              const isEditing = editingPlaylistId === playlist.id;

              if (isEditing) {
                return (
                  <form
                    key={playlist.id}
                    onSubmit={(e) => handleRenameSubmit(e, playlist.id)}
                    className="px-2 py-1 flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      aria-label={`Rename playlist ${playlist.name}`}
                      autoFocus
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded-md bg-[var(--bg-subtle)] border border-[var(--accent)] text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 text-xs font-medium rounded bg-[var(--accent)] text-white"
                    >
                      Save
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={playlist.id}
                  className={`group flex items-center gap-1 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveView('playlist', playlist.id)}
                    aria-current={isSelected ? 'page' : undefined}
                    className="flex-1 min-w-0 flex items-center justify-between px-3 py-2 text-sm font-medium text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ListMusic size={15} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{playlist.name}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)] ml-2">
                      {playlist.trackIds.length}
                    </span>
                  </button>
                  <div className="hidden group-hover:flex group-focus-within:flex items-center pr-1.5 gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlaylistId(playlist.id);
                        setEditingName(playlist.name);
                      }}
                      aria-label={`Rename playlist ${playlist.name}`}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePlaylist(playlist.id)}
                      aria-label={`Delete playlist ${playlist.name}`}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Sleep timer notice if active */}
      {sleepTimerEndsAt && (
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between text-xs">
          <span className="flex items-center gap-2 text-[var(--text-secondary)]">
            <Moon size={14} className="text-[var(--accent)]" aria-hidden="true" />
            Sleep timer active
          </span>
          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className="text-[var(--accent)] font-medium hover:underline"
          >
            Manage
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile slide-over drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-68 max-w-[82vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
