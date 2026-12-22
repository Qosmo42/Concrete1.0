import { create } from 'zustand';
import {
  LibraryBackup,
  Playlist,
  ScanProgress,
  Track,
  TrackLyrics,
} from '../types';
import {
  createSampleStudioTracks,
  isSupportedAudioFile,
  parseLrc,
  reorderArray,
} from '../lib/formatters';
import { parseAudioFile } from '../lib/metadataParser';
import {
  clearAllStorageDB,
  deleteTrackFromDB,
  loadAllTracksFromDB,
  loadLyricsMapFromDB,
  loadPlaylistsFromDB,
  loadRecentlyPlayedFromDB,
  saveLyricsMapToDB,
  savePlaylistsToDB,
  saveRecentlyPlayedToDB,
  saveTracksBatchToDB,
  updateTracksMetadataInDB,
} from '../lib/storage';
import { useUIStore } from './useUIStore';

interface LibraryState {
  tracks: Track[];
  playlists: Playlist[];
  recentlyPlayed: string[];
  lyricsByTrackId: Record<string, TrackLyrics>;
  isHydrated: boolean;
  scanProgress: ScanProgress;

  hydrateLibrary: () => Promise<Track[]>;
  scanFiles: (fileList: FileList | File[]) => Promise<number>;
  loadSampleTracks: () => Promise<void>;
  updateTrackDuration: (trackId: string, duration: number) => Promise<void>;
  toggleFavorite: (trackId: string) => Promise<void>;
  deleteTrack: (trackId: string) => Promise<void>;
  recordRecentlyPlayed: (trackId: string) => Promise<void>;

  createPlaylist: (name: string) => Promise<Playlist | null>;
  renamePlaylist: (playlistId: string, newName: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => Promise<void>;

  importLyricsForTrack: (trackId: string, file: File) => Promise<void>;
  clearLyricsForTrack: (trackId: string) => Promise<void>;

  exportLibraryBackup: () => string;
  importLibraryBackup: (jsonText: string) => Promise<boolean>;
  clearLibrary: () => Promise<void>;
}

const INITIAL_SCAN_PROGRESS: ScanProgress = {
  isScanning: false,
  processed: 0,
  total: 0,
  currentFile: '',
};

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  tracks: [],
  playlists: [],
  recentlyPlayed: [],
  lyricsByTrackId: {},
  isHydrated: false,
  scanProgress: INITIAL_SCAN_PROGRESS,

  hydrateLibrary: async () => {
    try {
      const [tracks, playlists, recentlyPlayed, lyricsByTrackId] = await Promise.all([
        loadAllTracksFromDB(),
        loadPlaylistsFromDB(),
        loadRecentlyPlayedFromDB(),
        loadLyricsMapFromDB(),
      ]);

      const validIds = new Set(tracks.map((t) => t.id));
      const cleanRecent = recentlyPlayed.filter((id) => validIds.has(id)).slice(0, 50);

      set({
        tracks,
        playlists,
        recentlyPlayed: cleanRecent,
        lyricsByTrackId,
        isHydrated: true,
      });
      return tracks;
    } catch {
      set({ isHydrated: true });
      useUIStore.getState().addToast('Could not read local music library from IndexedDB.', 'error');
      return [];
    }
  },

  scanFiles: async (fileList) => {
    const allFiles = Array.from(fileList);
    const audioFiles = allFiles.filter((file) => isSupportedAudioFile(file));

    if (audioFiles.length === 0) {
      useUIStore
        .getState()
        .addToast('No supported audio files found (.mp3, .wav, .flac, .m4a, .aac, .ogg, .opus).', 'warning');
      return 0;
    }

    set({
      scanProgress: {
        isScanning: true,
        processed: 0,
        total: audioFiles.length,
        currentFile: audioFiles[0].name,
      },
    });

    const parsedTracks: Track[] = [];
    const existingSignatures = new Set(
      get().tracks.map((t) => `${t.fileName.toLowerCase()}::${t.fileBlob.size}`)
    );
    let skippedDuplicates = 0;

    for (let i = 0; i < audioFiles.length; i += 1) {
      const file = audioFiles[i];
      set({
        scanProgress: {
          isScanning: true,
          processed: i,
          total: audioFiles.length,
          currentFile: file.name,
        },
      });

      const sig = `${file.name.toLowerCase()}::${file.size}`;
      if (existingSignatures.has(sig)) {
        skippedDuplicates += 1;
        continue;
      }

      try {
        const track = await parseAudioFile(file);
        parsedTracks.push(track);
        existingSignatures.add(sig);
      } catch {
        // Skip unreadable individual files gracefully
      }
    }

    set({
      scanProgress: {
        isScanning: true,
        processed: audioFiles.length,
        total: audioFiles.length,
        currentFile: 'Saving to offline library...',
      },
    });

    if (parsedTracks.length > 0) {
      try {
        await saveTracksBatchToDB(parsedTracks);
        set((state) => ({
          tracks: [...parsedTracks, ...state.tracks],
          scanProgress: INITIAL_SCAN_PROGRESS,
        }));
        const msg =
          skippedDuplicates > 0
            ? `Added ${parsedTracks.length} track${parsedTracks.length === 1 ? '' : 's'} (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped).`
            : `Added ${parsedTracks.length} track${parsedTracks.length === 1 ? '' : 's'} to your library.`;
        useUIStore.getState().addToast(msg, 'success');
      } catch {
        set({ scanProgress: INITIAL_SCAN_PROGRESS });
        useUIStore
          .getState()
          .addToast('Storage quota exceeded in IndexedDB. Try removing old tracks first.', 'error');
        return 0;
      }
    } else {
      set({ scanProgress: INITIAL_SCAN_PROGRESS });
      if (skippedDuplicates > 0) {
        useUIStore.getState().addToast('All selected audio files are already in your library.', 'info');
      } else {
        useUIStore.getState().addToast('Could not import selected audio files.', 'error');
      }
    }

    return parsedTracks.length;
  },

  loadSampleTracks: async () => {
    const { tracks: sampleTracks, sampleLyrics } = createSampleStudioTracks();
    const existingIds = new Set(get().tracks.map((t) => t.id));
    const freshTracks = sampleTracks.filter((t) => !existingIds.has(t.id));

    if (freshTracks.length === 0) {
      useUIStore.getState().addToast('Sample studio tracks are already loaded.', 'info');
      return;
    }

    try {
      await saveTracksBatchToDB(freshTracks);
      const nextLyrics = { ...get().lyricsByTrackId, ...sampleLyrics };
      await saveLyricsMapToDB(nextLyrics);
      set((state) => ({
        tracks: [...freshTracks, ...state.tracks],
        lyricsByTrackId: nextLyrics,
      }));
      useUIStore
        .getState()
        .addToast(`Loaded ${freshTracks.length} offline sample tracks with synced lyrics.`, 'success');
    } catch {
      useUIStore.getState().addToast('Failed to save sample tracks to IndexedDB.', 'error');
    }
  },

  updateTrackDuration: async (trackId, duration) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    const current = get().tracks.find((t) => t.id === trackId);
    if (!current || Math.abs(current.duration - duration) < 0.5) return;

    const updated = get().tracks.map((t) =>
      t.id === trackId ? { ...t, duration } : t
    );
    set({ tracks: updated });
    try {
      await updateTracksMetadataInDB(updated);
    } catch {
      // Non-fatal metadata update failure
    }
  },

  toggleFavorite: async (trackId) => {
    const target = get().tracks.find((t) => t.id === trackId);
    if (!target) return;

    const nextFav = !target.isFavorite;
    const updated = get().tracks.map((t) =>
      t.id === trackId ? { ...t, isFavorite: nextFav } : t
    );
    set({ tracks: updated });
    try {
      await updateTracksMetadataInDB(updated);
      useUIStore
        .getState()
        .addToast(
          nextFav
            ? `Added "${target.title}" to Favorites.`
            : `Removed "${target.title}" from Favorites.`,
          'info'
        );
    } catch {
      useUIStore.getState().addToast('Failed to update favorite status.', 'error');
    }
  },

  deleteTrack: async (trackId) => {
    const target = get().tracks.find((t) => t.id === trackId);
    if (!target) return;

    const nextTracks = get().tracks.filter((t) => t.id !== trackId);
    const nextPlaylists = get().playlists.map((pl) => ({
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
    }));
    const nextRecent = get().recentlyPlayed.filter((id) => id !== trackId);
    const nextLyrics = { ...get().lyricsByTrackId };
    delete nextLyrics[trackId];

    set({
      tracks: nextTracks,
      playlists: nextPlaylists,
      recentlyPlayed: nextRecent,
      lyricsByTrackId: nextLyrics,
    });

    try {
      await Promise.all([
        deleteTrackFromDB(trackId),
        savePlaylistsToDB(nextPlaylists),
        saveRecentlyPlayedToDB(nextRecent),
        saveLyricsMapToDB(nextLyrics),
      ]);
      useUIStore.getState().addToast(`Removed "${target.title}" from library.`, 'info');
    } catch {
      useUIStore.getState().addToast('Failed to remove track from storage.', 'error');
    }
  },

  recordRecentlyPlayed: async (trackId) => {
    const nextRecent = [
      trackId,
      ...get().recentlyPlayed.filter((id) => id !== trackId),
    ].slice(0, 50);
    set({ recentlyPlayed: nextRecent });
    try {
      await saveRecentlyPlayedToDB(nextRecent);
    } catch {
      // Non-fatal history persistence error
    }
  },

  createPlaylist: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) {
      useUIStore.getState().addToast('Please enter a playlist name.', 'warning');
      return null;
    }

    const playlist: Playlist = {
      id: createId('pl'),
      name: trimmed,
      trackIds: [],
      createdAt: Date.now(),
    };

    const nextPlaylists = [...get().playlists, playlist];
    set({ playlists: nextPlaylists });
    try {
      await savePlaylistsToDB(nextPlaylists);
      useUIStore.getState().addToast(`Created playlist "${trimmed}".`, 'success');
      return playlist;
    } catch {
      useUIStore.getState().addToast('Failed to save playlist.', 'error');
      return null;
    }
  },

  renamePlaylist: async (playlistId, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) {
      useUIStore.getState().addToast('Playlist name cannot be empty.', 'warning');
      return;
    }

    const nextPlaylists = get().playlists.map((pl) =>
      pl.id === playlistId ? { ...pl, name: trimmed } : pl
    );
    set({ playlists: nextPlaylists });
    try {
      await savePlaylistsToDB(nextPlaylists);
      useUIStore.getState().addToast(`Renamed playlist to "${trimmed}".`, 'success');
    } catch {
      useUIStore.getState().addToast('Failed to rename playlist.', 'error');
    }
  },

  deletePlaylist: async (playlistId) => {
    const target = get().playlists.find((pl) => pl.id === playlistId);
    if (!target) return;

    const nextPlaylists = get().playlists.filter((pl) => pl.id !== playlistId);
    set({ playlists: nextPlaylists });

    const ui = useUIStore.getState();
    if (ui.activeView === 'playlist' && ui.activePlaylistId === playlistId) {
      ui.setActiveView('library');
    }

    try {
      await savePlaylistsToDB(nextPlaylists);
      ui.addToast(`Deleted playlist "${target.name}".`, 'info');
    } catch {
      ui.addToast('Failed to delete playlist.', 'error');
    }
  },

  addTrackToPlaylist: async (playlistId, trackId) => {
    const playlist = get().playlists.find((pl) => pl.id === playlistId);
    const track = get().tracks.find((t) => t.id === trackId);
    if (!playlist || !track) return;

    if (playlist.trackIds.includes(trackId)) {
      useUIStore
        .getState()
        .addToast(`"${track.title}" is already in "${playlist.name}".`, 'info');
      return;
    }

    const nextPlaylists = get().playlists.map((pl) =>
      pl.id === playlistId ? { ...pl, trackIds: [...pl.trackIds, trackId] } : pl
    );
    set({ playlists: nextPlaylists });
    try {
      await savePlaylistsToDB(nextPlaylists);
      useUIStore
        .getState()
        .addToast(`Added "${track.title}" to "${playlist.name}".`, 'success');
    } catch {
      useUIStore.getState().addToast('Failed to add track to playlist.', 'error');
    }
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const playlist = get().playlists.find((pl) => pl.id === playlistId);
    if (!playlist) return;

    const nextPlaylists = get().playlists.map((pl) =>
      pl.id === playlistId
        ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) }
        : pl
    );
    set({ playlists: nextPlaylists });
    try {
      await savePlaylistsToDB(nextPlaylists);
      useUIStore.getState().addToast(`Removed track from "${playlist.name}".`, 'info');
    } catch {
      useUIStore.getState().addToast('Failed to update playlist.', 'error');
    }
  },

  reorderPlaylistTracks: async (playlistId, fromIndex, toIndex) => {
    const nextPlaylists = get().playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      return {
        ...pl,
        trackIds: reorderArray(pl.trackIds, fromIndex, toIndex),
      };
    });
    set({ playlists: nextPlaylists });
    try {
      await savePlaylistsToDB(nextPlaylists);
    } catch {
      useUIStore.getState().addToast('Failed to save playlist order.', 'error');
    }
  },

  importLyricsForTrack: async (trackId, file) => {
    try {
      const text = await file.text();
      const parsed = parseLrc(text, file.name);
      if (parsed.lines.length === 0) {
        useUIStore.getState().addToast('The selected lyrics file appears to be empty.', 'warning');
        return;
      }
      const nextLyrics = {
        ...get().lyricsByTrackId,
        [trackId]: parsed,
      };
      set({ lyricsByTrackId: nextLyrics });
      await saveLyricsMapToDB(nextLyrics);
      useUIStore
        .getState()
        .addToast(
          parsed.isSynced
            ? `Loaded ${parsed.lines.length} synced lyric lines from ${file.name}.`
            : `Loaded plain lyrics from ${file.name}.`,
          'success'
        );
    } catch {
      useUIStore.getState().addToast('Failed to read lyrics file.', 'error');
    }
  },

  clearLyricsForTrack: async (trackId) => {
    const nextLyrics = { ...get().lyricsByTrackId };
    delete nextLyrics[trackId];
    set({ lyricsByTrackId: nextLyrics });
    try {
      await saveLyricsMapToDB(nextLyrics);
      useUIStore.getState().addToast('Cleared track lyrics.', 'info');
    } catch {
      useUIStore.getState().addToast('Failed to clear lyrics.', 'error');
    }
  },

  exportLibraryBackup: () => {
    const { tracks, playlists, recentlyPlayed, lyricsByTrackId } = get();
    const payload: LibraryBackup = {
      version: 1,
      exportedAt: Date.now(),
      tracks: tracks.map(({ fileBlob, ...meta }) => ({
        ...meta,
        fileSize: fileBlob.size,
        mimeType: fileBlob.type,
      })),
      playlists,
      recentlyPlayed,
      lyricsByTrackId,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `musicflow-library-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    useUIStore.getState().addToast('Exported library metadata and playlists as JSON.', 'success');
    return json;
  },

  importLibraryBackup: async (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<LibraryBackup>;
      if (parsed.version !== 1 || !Array.isArray(parsed.playlists)) {
        useUIStore.getState().addToast('Invalid MusicFlow backup JSON file.', 'error');
        return false;
      }

      const currentTracks = get().tracks;
      const byId = new Map(currentTracks.map((t) => [t.id, t]));
      const byFileName = new Map(currentTracks.map((t) => [t.fileName.toLowerCase(), t]));

      // Map backup track IDs to currently available track IDs (either exact ID or matching filename)
      const idRemap = new Map<string, string>();
      const favoriteIds = new Set<string>();

      if (Array.isArray(parsed.tracks)) {
        for (const rec of parsed.tracks) {
          const match = byId.get(rec.id) ?? byFileName.get(rec.fileName.toLowerCase());
          if (match) {
            idRemap.set(rec.id, match.id);
            if (rec.isFavorite) {
              favoriteIds.add(match.id);
            }
          }
        }
      }

      const nextTracks = currentTracks.map((t) =>
        favoriteIds.has(t.id) ? { ...t, isFavorite: true } : t
      );

      // Merge playlists (keep existing + import non-duplicate IDs, remapping track IDs)
      const existingPlMap = new Map(get().playlists.map((p) => [p.id, p]));
      for (const pl of parsed.playlists) {
        const remappedIds = (pl.trackIds ?? [])
          .map((id) => idRemap.get(id) ?? (byId.has(id) ? id : null))
          .filter((id): id is string => Boolean(id));
        existingPlMap.set(pl.id, {
          id: pl.id,
          name: pl.name,
          trackIds: Array.from(new Set(remappedIds)),
          createdAt: pl.createdAt || Date.now(),
        });
      }
      const nextPlaylists = Array.from(existingPlMap.values());

      const nextRecent = Array.isArray(parsed.recentlyPlayed)
        ? Array.from(
            new Set([
              ...parsed.recentlyPlayed
                .map((id) => idRemap.get(id) ?? (byId.has(id) ? id : null))
                .filter((id): id is string => Boolean(id)),
              ...get().recentlyPlayed,
            ])
          ).slice(0, 50)
        : get().recentlyPlayed;

      const nextLyrics = { ...get().lyricsByTrackId };
      if (parsed.lyricsByTrackId && typeof parsed.lyricsByTrackId === 'object') {
        for (const [oldId, lyr] of Object.entries(parsed.lyricsByTrackId)) {
          const mappedId = idRemap.get(oldId) ?? (byId.has(oldId) ? oldId : null);
          if (mappedId) {
            nextLyrics[mappedId] = lyr;
          }
        }
      }

      set({
        tracks: nextTracks,
        playlists: nextPlaylists,
        recentlyPlayed: nextRecent,
        lyricsByTrackId: nextLyrics,
      });

      await Promise.all([
        updateTracksMetadataInDB(nextTracks),
        savePlaylistsToDB(nextPlaylists),
        saveRecentlyPlayedToDB(nextRecent),
        saveLyricsMapToDB(nextLyrics),
      ]);

      useUIStore
        .getState()
        .addToast(
          `Imported ${parsed.playlists.length} playlist${parsed.playlists.length === 1 ? '' : 's'} and synced ${idRemap.size} matched track${idRemap.size === 1 ? '' : 's'}.`,
          'success'
        );
      return true;
    } catch {
      useUIStore.getState().addToast('Could not parse backup JSON file.', 'error');
      return false;
    }
  },

  clearLibrary: async () => {
    try {
      await clearAllStorageDB();
      set({
        tracks: [],
        playlists: [],
        recentlyPlayed: [],
        lyricsByTrackId: {},
      });
      useUIStore.getState().setActiveView('library');
      useUIStore.getState().addToast('Cleared all local tracks and playlists.', 'info');
    } catch {
      useUIStore.getState().addToast('Failed to clear IndexedDB storage.', 'error');
    }
  },
}));
