import localforage from 'localforage';
import {
  PersistedPlaybackState,
  Playlist,
  ThemeMode,
  Track,
  TrackLyrics,
  TrackMetadataRecord,
} from '../types';

// Separate IndexedDB object stores so large audio Blobs never slow down metadata reads
const metaStore = localforage.createInstance({
  name: 'MusicFlowDB',
  storeName: 'library_meta',
  description: 'Track metadata, playlists, recently played, and preferences',
});

const blobStore = localforage.createInstance({
  name: 'MusicFlowDB',
  storeName: 'audio_blobs',
  description: 'Binary audio File/Blob storage (avoids base64 memory bloat)',
});

const KEYS = {
  TRACKS_META: 'tracks_meta',
  PLAYLISTS: 'playlists',
  RECENTLY_PLAYED: 'recently_played',
  PLAYBACK_STATE: 'playback_state',
  THEME: 'theme_mode',
  LYRICS: 'lyrics_map',
} as const;

function stripBlob(track: Track): TrackMetadataRecord {
  const { fileBlob, ...meta } = track;
  return {
    ...meta,
    fileSize: fileBlob?.size ?? 0,
    mimeType: fileBlob?.type ?? 'audio/mpeg',
  };
}

export async function saveTrackToDB(track: Track): Promise<void> {
  await blobStore.setItem<Blob>(track.id, track.fileBlob);
  const existing = (await metaStore.getItem<TrackMetadataRecord[]>(KEYS.TRACKS_META)) ?? [];
  const next = [...existing.filter((t) => t.id !== track.id), stripBlob(track)];
  await metaStore.setItem(KEYS.TRACKS_META, next);
}

export async function saveTracksBatchToDB(tracks: Track[]): Promise<void> {
  for (const track of tracks) {
    await blobStore.setItem<Blob>(track.id, track.fileBlob);
  }
  const existing = (await metaStore.getItem<TrackMetadataRecord[]>(KEYS.TRACKS_META)) ?? [];
  const map = new Map<string, TrackMetadataRecord>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const track of tracks) {
    map.set(track.id, stripBlob(track));
  }
  await metaStore.setItem(KEYS.TRACKS_META, Array.from(map.values()));
}

export async function updateTracksMetadataInDB(tracks: Track[]): Promise<void> {
  const metas = tracks.map(stripBlob);
  await metaStore.setItem(KEYS.TRACKS_META, metas);
}

export async function deleteTrackFromDB(trackId: string): Promise<void> {
  await blobStore.removeItem(trackId);
  const existing = (await metaStore.getItem<TrackMetadataRecord[]>(KEYS.TRACKS_META)) ?? [];
  await metaStore.setItem(
    KEYS.TRACKS_META,
    existing.filter((t) => t.id !== trackId)
  );
}

export async function loadAllTracksFromDB(): Promise<Track[]> {
  const metas = (await metaStore.getItem<TrackMetadataRecord[]>(KEYS.TRACKS_META)) ?? [];
  const loaded: Track[] = [];
  for (const meta of metas) {
    const blob = await blobStore.getItem<Blob>(meta.id);
    if (blob) {
      loaded.push({
        id: meta.id,
        fileName: meta.fileName,
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        genre: meta.genre,
        year: meta.year,
        duration: meta.duration,
        coverArt: meta.coverArt,
        fileBlob: blob,
        dateAdded: meta.dateAdded,
        isFavorite: Boolean(meta.isFavorite),
      });
    }
  }
  return loaded;
}

export async function savePlaylistsToDB(playlists: Playlist[]): Promise<void> {
  await metaStore.setItem(KEYS.PLAYLISTS, playlists);
}

export async function loadPlaylistsFromDB(): Promise<Playlist[]> {
  return (await metaStore.getItem<Playlist[]>(KEYS.PLAYLISTS)) ?? [];
}

export async function saveRecentlyPlayedToDB(trackIds: string[]): Promise<void> {
  await metaStore.setItem(KEYS.RECENTLY_PLAYED, trackIds.slice(0, 50));
}

export async function loadRecentlyPlayedFromDB(): Promise<string[]> {
  return (await metaStore.getItem<string[]>(KEYS.RECENTLY_PLAYED)) ?? [];
}

export async function savePlaybackStateToDB(state: PersistedPlaybackState): Promise<void> {
  await metaStore.setItem(KEYS.PLAYBACK_STATE, state);
}

export async function loadPlaybackStateFromDB(): Promise<PersistedPlaybackState | null> {
  return (await metaStore.getItem<PersistedPlaybackState>(KEYS.PLAYBACK_STATE)) ?? null;
}

export async function saveLyricsMapToDB(lyrics: Record<string, TrackLyrics>): Promise<void> {
  await metaStore.setItem(KEYS.LYRICS, lyrics);
}

export async function loadLyricsMapFromDB(): Promise<Record<string, TrackLyrics>> {
  return (await metaStore.getItem<Record<string, TrackLyrics>>(KEYS.LYRICS)) ?? {};
}

export function saveThemePreference(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore storage access restrictions
  }
}

export function loadThemePreference(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'dark';
}

export async function clearAllStorageDB(): Promise<void> {
  await blobStore.clear();
  await metaStore.clear();
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
      };
    } catch {
      return null;
    }
  }
  return null;
}
