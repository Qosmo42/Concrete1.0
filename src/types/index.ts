export type Track = {
  id: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year?: number;
  duration: number;
  coverArt?: string; // base64 data URL
  fileBlob: Blob; // stored in IndexedDB
  dateAdded: number;
  isFavorite: boolean;
};

export type TrackMetadataRecord = Omit<Track, 'fileBlob'> & {
  fileSize?: number;
  mimeType?: string;
};

export type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
};

export type RepeatMode = 'off' | 'one' | 'all';

export type SortField = 'title' | 'artist' | 'album' | 'duration' | 'dateAdded';

export type SortDirection = 'asc' | 'desc';

export type NavView = 'library' | 'favorites' | 'recent' | 'settings' | 'playlist';

export type ThemeMode = 'dark' | 'light';

export type EqualizerPresetName = 'Flat' | 'Rock' | 'Pop' | 'Jazz' | 'Bass Boost' | 'Custom';

export type EqualizerBandConfig = {
  frequency: number;
  label: string;
  type: BiquadFilterType;
};

export type LyricLine = {
  time: number;
  text: string;
};

export type TrackLyrics = {
  raw: string;
  lines: LyricLine[];
  isSynced: boolean;
  fileName?: string;
};

export type ToastType = 'info' | 'success' | 'error' | 'warning';

export type ToastMessage = {
  id: string;
  message: string;
  type: ToastType;
};

export type ScanProgress = {
  isScanning: boolean;
  processed: number;
  total: number;
  currentFile: string;
};

export type PersistedPlaybackState = {
  lastTrackId: string | null;
  lastPosition: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  eqEnabled: boolean;
  eqPreset: EqualizerPresetName;
  eqGains: number[];
};

export type LibraryBackup = {
  version: 1;
  exportedAt: number;
  tracks: TrackMetadataRecord[];
  playlists: Playlist[];
  recentlyPlayed: string[];
  lyricsByTrackId: Record<string, TrackLyrics>;
};

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.flac',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
] as const;

export const EQ_BANDS: EqualizerBandConfig[] = [
  { frequency: 60, label: '60 Hz', type: 'lowshelf' },
  { frequency: 230, label: '230 Hz', type: 'peaking' },
  { frequency: 910, label: '910 Hz', type: 'peaking' },
  { frequency: 3600, label: '3.6 kHz', type: 'peaking' },
  { frequency: 14000, label: '14 kHz', type: 'highshelf' },
];

export const EQ_PRESETS: Record<Exclude<EqualizerPresetName, 'Custom'>, number[]> = {
  Flat: [0, 0, 0, 0, 0],
  Rock: [4.5, 2.5, -1, 3.5, 4.5],
  Pop: [-1, 2.5, 4.5, 2, -1],
  Jazz: [3, 2, -1.5, 2.5, 3.5],
  'Bass Boost': [7, 4.5, 0.5, -0.5, 0],
};
