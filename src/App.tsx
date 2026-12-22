import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FolderPlus, Menu, Plus, Upload } from 'lucide-react';
import { filterTracks, sortTracks } from './lib/formatters';
import { useLibraryStore } from './store/useLibraryStore';
import { usePlayerStore } from './store/usePlayerStore';
import { useUIStore } from './store/useUIStore';
import { Sidebar } from './components/Sidebar';
import { SearchBar } from './components/SearchBar';
import { ThemeToggle } from './components/ThemeToggle';
import { TrackList } from './components/TrackList';
import { PlaylistView } from './components/PlaylistView';
import { SettingsView } from './components/SettingsView';
import { PlayerBar } from './components/PlayerBar';
import { NowPlaying } from './components/NowPlaying';
import { Equalizer } from './components/Equalizer';
import { Toast } from './components/Toast';

export default function App() {
  const activeView = useUIStore((s) => s.activeView);
  const searchQuery = useUIStore((s) => s.searchQuery);
  const sortField = useUIStore((s) => s.sortField);
  const sortDirection = useUIStore((s) => s.sortDirection);
  const initTheme = useUIStore((s) => s.initTheme);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);

  const tracks = useLibraryStore((s) => s.tracks);
  const recentlyPlayed = useLibraryStore((s) => s.recentlyPlayed);
  const isHydrated = useLibraryStore((s) => s.isHydrated);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const hydrateLibrary = useLibraryStore((s) => s.hydrateLibrary);
  const scanFiles = useLibraryStore((s) => s.scanFiles);

  const initPlayer = usePlayerStore((s) => s.initPlayer);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const seekBy = usePlayerStore((s) => s.seekBy);
  const adjustVolume = usePlayerStore((s) => s.adjustVolume);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const previousTrack = usePlayerStore((s) => s.previousTrack);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Set webkitdirectory attribute imperatively for TypeScript compatibility
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  // Hydrate theme, IndexedDB library, and persisted playback state
  useEffect(() => {
    initTheme();
    hydrateLibrary().then((loadedTracks) => {
      initPlayer(loadedTracks);
    });
  }, [initTheme, hydrateLibrary, initPlayer]);

  // Close Add Music dropdown when clicking outside
  useEffect(() => {
    if (!addMenuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [addMenuOpen]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(5);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          adjustVolume(0.05);
          break;
        case 'ArrowDown':
          e.preventDefault();
          adjustVolume(-0.05);
          break;
        case 'n':
        case 'N':
          e.preventDefault();
          nextTrack(false);
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          previousTrack();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlayPause, seekBy, adjustVolume, nextTrack, previousTrack]);

  const handleFileSelection = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await scanFiles(files);
    }
    e.target.value = '';
  };

  const triggerFilePicker = () => {
    setAddMenuOpen(false);
    fileInputRef.current?.click();
  };

  const triggerFolderPicker = () => {
    setAddMenuOpen(false);
    folderInputRef.current?.click();
  };

  const handleDragOverMain = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFiles(true);
    }
  };

  const handleDragLeaveMain = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setIsDraggingFiles(false);
    }
  };

  const handleDropFiles = async (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setIsDraggingFiles(false);
      await scanFiles(e.dataTransfer.files);
    }
  };

  const libraryTracks = useMemo(
    () => sortTracks(filterTracks(tracks, searchQuery), sortField, sortDirection),
    [tracks, searchQuery, sortField, sortDirection]
  );

  const favoriteTracks = useMemo(
    () =>
      sortTracks(
        filterTracks(
          tracks.filter((t) => t.isFavorite),
          searchQuery
        ),
        sortField,
        sortDirection
      ),
    [tracks, searchQuery, sortField, sortDirection]
  );

  const recentTracks = useMemo(() => {
    const map = new Map(tracks.map((t) => [t.id, t]));
    const ordered = recentlyPlayed
      .map((id) => map.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    return filterTracks(ordered, searchQuery);
  }, [tracks, recentlyPlayed, searchQuery]);

  const scanPercent =
    scanProgress.total > 0
      ? Math.round((scanProgress.processed / scanProgress.total) * 100)
      : 0;

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      onDragOver={handleDragOverMain}
      onDragLeave={handleDragLeaveMain}
      onDrop={handleDropFiles}
    >
      {/* Hidden native file inputs for multi-file and folder scanning */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,audio/*"
        onChange={handleFileSelection}
        data-testid="audio-file-input"
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFileSelection}
        data-testid="audio-folder-input"
        className="hidden"
      />

      {/* Main workspace row */}
      <div className="flex-1 flex min-h-0 relative">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Top Bar */}
          <header className="h-14 px-3 sm:px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 sm:gap-5 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] shrink-0"
              >
                <Menu size={19} />
              </button>

              <SearchBar ref={searchInputRef} />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Add Music menu */}
              <div className="relative" ref={addMenuRef}>
                <button
                  type="button"
                  onClick={() => setAddMenuOpen((prev) => !prev)}
                  aria-expanded={addMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Add Music"
                  className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3.5 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus size={16} />
                  <span className="hidden sm:inline">Add Music</span>
                  <span className="sm:hidden">Add</span>
                  <ChevronDown size={14} className="hidden sm:inline opacity-85" />
                </button>

                {addMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Add music options"
                    className="absolute right-0 top-11 z-30 w-52 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-xl py-1.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={triggerFilePicker}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Upload size={15} className="text-[var(--accent)]" />
                      <span>Select Audio Files</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={triggerFolderPicker}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <FolderPlus size={15} className="text-[var(--accent)]" />
                      <span>Scan Folder</span>
                    </button>
                  </div>
                )}
              </div>

              <ThemeToggle />
            </div>
          </header>

          {/* Scanning progress bar */}
          {scanProgress.isScanning && (
            <div
              role="status"
              aria-live="polite"
              className="px-6 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-[var(--text-primary)] truncate pr-4">
                    Scanning: {scanProgress.currentFile}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                    {scanProgress.processed} / {scanProgress.total} files ({scanPercent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--slider-track)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-150"
                    style={{ width: `${scanPercent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Main Content Area */}
          <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
            {!isHydrated ? (
              <div className="flex-1 p-6 space-y-3" aria-label="Loading library">
                <div className="h-8 w-44 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-10 w-full rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-10 w-full rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-10 w-full rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
              </div>
            ) : activeView === 'library' ? (
              <TrackList
                title="Library"
                subtitle="Offline IndexedDB"
                tracks={libraryTracks}
                sortable={true}
                emptyTitle={searchQuery ? 'No matching tracks' : 'Your local library is empty'}
                emptyDescription={
                  searchQuery
                    ? `No tracks matched "${searchQuery}". Try another title, artist, or album.`
                    : 'Import local .mp3, .wav, .flac, .m4a, .aac, .ogg, or .opus files, drag a folder here, or load sample studio tracks to try playback right away.'
                }
                showImportActions={!searchQuery}
                onAddFiles={triggerFilePicker}
                onAddFolder={triggerFolderPicker}
              />
            ) : activeView === 'favorites' ? (
              <TrackList
                title="Favorites"
                tracks={favoriteTracks}
                sortable={true}
                emptyTitle={searchQuery ? 'No matching favorites' : 'No favorite tracks yet'}
                emptyDescription={
                  searchQuery
                    ? 'Clear your search query to view your favorited songs.'
                    : 'Click the heart icon on any track in your library to collect your favorites here.'
                }
              />
            ) : activeView === 'recent' ? (
              <TrackList
                title="Recently Played"
                subtitle="Last 50 tracks"
                tracks={recentTracks}
                sortable={false}
                emptyTitle={searchQuery ? 'No matching recent tracks' : 'No listening history yet'}
                emptyDescription={
                  searchQuery
                    ? 'No recently played tracks matched your search.'
                    : 'Tracks you play will appear here automatically in reverse chronological order.'
                }
              />
            ) : activeView === 'playlist' ? (
              <PlaylistView />
            ) : (
              <SettingsView />
            )}

            {/* Drag-and-drop overlay */}
            {isDraggingFiles && (
              <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--bg-canvas)]/92 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-none">
                <Upload size={34} className="text-[var(--accent)] mb-2" />
                <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Drop audio files to import
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  MP3, WAV, FLAC, M4A, AAC, OGG, OPUS
                </p>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Persistent bottom player bar */}
      <PlayerBar />

      {/* Overlays & Modals */}
      <NowPlaying />
      <Equalizer />
      <Toast />
    </div>
  );
}
