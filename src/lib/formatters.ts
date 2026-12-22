import {
  LyricLine,
  RepeatMode,
  SortDirection,
  SortField,
  SUPPORTED_AUDIO_EXTENSIONS,
  Track,
  TrackLyrics,
} from '../types';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${pad(minutes)}:${pad(secs)}`;
}

export function formatTotalDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0 min';
  }
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hours > 0) {
    return `${hours} hr ${minutes} min`;
  }
  if (minutes > 0) {
    return `${minutes} min ${secs} sec`;
  }
  return `${secs} sec`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function isSupportedAudioFile(file: { name: string; type?: string }): boolean {
  const lowerName = file.name.toLowerCase();
  const hasSupportedExt = SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (hasSupportedExt) return true;
  if (file.type && file.type.startsWith('audio/')) {
    return true;
  }
  return false;
}

export function parseFilenameMetadata(fileName: string): { title: string; artist: string } {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '').trim();
  // Remove leading track numbers like "01 - " or "01. "
  const cleaned = withoutExt.replace(/^\d{1,3}[\s._-]+/, '').trim() || withoutExt;
  const parts = cleaned.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Unknown Artist',
      title: parts.slice(1).join(' - ').trim() || cleaned,
    };
  }
  return {
    artist: 'Unknown Artist',
    title: cleaned || 'Untitled Track',
  };
}

export function parseLrc(rawText: string, fileName?: string): TrackLyrics {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const timestampRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const syncedLines: LyricLine[] = [];

  for (const line of rawLines) {
    const matches = [...line.matchAll(timestampRegex)];
    if (matches.length === 0) continue;

    const text = line.replace(timestampRegex, '').trim();
    if (!text) continue;

    for (const match of matches) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fracStr = match[3] ?? '0';
      const fractional =
        fracStr.length === 3
          ? parseInt(fracStr, 10) / 1000
          : fracStr.length === 2
            ? parseInt(fracStr, 10) / 100
            : parseInt(fracStr, 10) / 10;

      syncedLines.push({
        time: minutes * 60 + seconds + fractional,
        text,
      });
    }
  }

  if (syncedLines.length > 0) {
    syncedLines.sort((a, b) => a.time - b.time);
    return {
      raw: rawText,
      lines: syncedLines,
      isSynced: true,
      fileName,
    };
  }

  const plainLines: LyricLine[] = rawLines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\[(ti|ar|al|by|offset):/i.test(l))
    .map((text, idx) => ({ time: idx, text }));

  return {
    raw: rawText,
    lines: plainLines,
    isSynced: false,
    fileName,
  };
}

export function getActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].time <= currentTime + 0.15) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function sortTracks(
  tracks: Track[],
  field: SortField,
  direction: SortDirection
): Track[] {
  const multiplier = direction === 'asc' ? 1 : -1;
  return [...tracks].sort((a, b) => {
    switch (field) {
      case 'duration':
        return (a.duration - b.duration) * multiplier;
      case 'dateAdded':
        return (a.dateAdded - b.dateAdded) * multiplier;
      case 'artist':
        return a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' }) * multiplier;
      case 'album':
        return a.album.localeCompare(b.album, undefined, { sensitivity: 'base' }) * multiplier;
      case 'title':
      default:
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) * multiplier;
    }
  });
}

export function filterTracks(tracks: Track[], query: string): Track[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return tracks;
  return tracks.filter(
    (t) =>
      t.title.toLowerCase().includes(normalized) ||
      t.artist.toLowerCase().includes(normalized) ||
      t.album.toLowerCase().includes(normalized) ||
      t.genre.toLowerCase().includes(normalized)
  );
}

export function reorderArray<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }
  const result = [...items];
  const [moved] = result.splice(fromIndex, 1);
  result.splice(toIndex, 0, moved);
  return result;
}

export function buildShuffledOrder(
  trackIds: string[],
  anchorTrackId?: string | null,
  rng: () => number = Math.random
): string[] {
  const pool = [...trackIds];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (anchorTrackId && pool.includes(anchorTrackId)) {
    const filtered = pool.filter((id) => id !== anchorTrackId);
    return [anchorTrackId, ...filtered];
  }
  return pool;
}

export function getNextTrackId(
  order: string[],
  currentTrackId: string | null,
  repeat: RepeatMode,
  isAutoAdvance: boolean
): string | null {
  if (order.length === 0) return null;
  if (!currentTrackId) return order[0];

  if (isAutoAdvance && repeat === 'one') {
    return currentTrackId;
  }

  const idx = order.indexOf(currentTrackId);
  if (idx === -1) return order[0];

  if (idx < order.length - 1) {
    return order[idx + 1];
  }

  if (repeat === 'all' || !isAutoAdvance) {
    return repeat === 'all' ? order[0] : null;
  }

  return null;
}

export function getPreviousTrackId(
  order: string[],
  currentTrackId: string | null,
  repeat: RepeatMode
): string | null {
  if (order.length === 0) return null;
  if (!currentTrackId) return order[0];

  const idx = order.indexOf(currentTrackId);
  if (idx === -1) return order[0];

  if (idx > 0) {
    return order[idx - 1];
  }

  if (repeat === 'all') {
    return order[order.length - 1];
  }

  return order[0];
}

/**
 * Generates deterministic, warm synthesized PCM WAV Blobs completely offline in the browser.
 * Used when the user optionally loads sample studio tracks to test playback, EQ, and playlists.
 */
function synthesizeWavBlob(
  chords: number[][],
  bassNotes: number[],
  durationSeconds: number,
  tempoBpm: number
): Blob {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const secondsPerChord = (60 / tempoBpm) * 4;

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const chordIdx = Math.floor(t / secondsPerChord) % chords.length;
    const localT = t % secondsPerChord;
    const chord = chords[chordIdx];
    const bassFreq = bassNotes[chordIdx % bassNotes.length];

    // Smooth Rhodes-like attack/decay envelope per bar
    const barEnv = Math.min(1, localT / 0.08) * Math.exp(-localT * 0.45);
    // Overall fade in/out
    const masterFade =
      Math.min(1, t / 0.35) * Math.min(1, (durationSeconds - t) / 0.6);

    let sample = 0;
    for (let n = 0; n < chord.length; n += 1) {
      const f = chord[n];
      sample += Math.sin(2 * Math.PI * f * t) * 0.16;
      sample += Math.sin(2 * Math.PI * f * 2 * t) * 0.045 * Math.exp(-localT * 1.4);
    }

    // Warm sub-bass pulse
    const beatT = t % (60 / tempoBpm);
    const bassEnv = Math.min(1, beatT / 0.02) * Math.exp(-beatT * 2.2);
    sample += Math.sin(2 * Math.PI * bassFreq * t) * 0.24 * bassEnv;

    // Gentle arpeggio shimmer
    const stepIdx = Math.floor(t / (60 / tempoBpm / 2)) % chord.length;
    const arpFreq = chord[stepIdx] * 2;
    const arpT = t % (60 / tempoBpm / 2);
    const arpEnv = Math.min(1, arpT / 0.015) * Math.exp(-arpT * 5.0);
    sample += Math.sin(2 * Math.PI * arpFreq * t) * 0.09 * arpEnv;

    const mixed = Math.max(-0.95, Math.min(0.95, sample * (0.55 + 0.45 * barEnv) * masterFade));
    view.setInt16(44 + i * 2, Math.floor(mixed * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function createProceduralCoverArt(
  bg1: string,
  bg2: string,
  accent: string,
  monogram: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#g)"/>
    <circle cx="200" cy="200" r="132" fill="none" stroke="${accent}" stroke-opacity="0.32" stroke-width="1.5"/>
    <circle cx="200" cy="200" r="92" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="2"/>
    <circle cx="200" cy="200" r="24" fill="${accent}" fill-opacity="0.88"/>
    <text x="36" y="362" fill="#FFFFFF" fill-opacity="0.72" font-family="sans-serif" font-size="22" font-weight="600" letter-spacing="4">${monogram}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export function createSampleStudioTracks(): { tracks: Track[]; sampleLyrics: Record<string, TrackLyrics> } {
  const now = Date.now();
  const track1Id = 'sample-track-midnight-tape';
  const track2Id = 'sample-track-amber-horizon';
  const track3Id = 'sample-track-nordic-pulse';

  const tracks: Track[] = [
    {
      id: track1Id,
      fileName: 'Kaito Mori - Midnight Tape.wav',
      title: 'Midnight Tape',
      artist: 'Kaito Mori',
      album: 'Analog Sessions Vol. 1',
      genre: 'Ambient Electronic',
      year: 2025,
      duration: 14,
      coverArt: createProceduralCoverArt('#1A1D2B', '#2F243A', '#F06449', 'SIDE A'),
      fileBlob: synthesizeWavBlob(
        [
          [220, 261.63, 329.63, 392.0],
          [174.61, 220, 261.63, 329.63],
          [196.0, 246.94, 293.66, 392.0],
          [164.81, 246.94, 329.63, 392.0],
        ],
        [110, 87.31, 98, 82.41],
        14,
        88
      ),
      dateAdded: now - 3000,
      isFavorite: true,
    },
    {
      id: track2Id,
      fileName: 'Sora Lindqvist - Amber Horizon.wav',
      title: 'Amber Horizon',
      artist: 'Sora Lindqvist',
      album: 'Warm Acoustics',
      genre: 'Downtempo',
      year: 2024,
      duration: 16,
      coverArt: createProceduralCoverArt('#241B18', '#4A2B20', '#F59E0B', 'WARM 02'),
      fileBlob: synthesizeWavBlob(
        [
          [261.63, 329.63, 392.0, 493.88],
          [220.0, 261.63, 329.63, 440.0],
          [174.61, 220.0, 261.63, 349.23],
          [196.0, 246.94, 293.66, 392.0],
        ],
        [130.81, 110, 87.31, 98],
        16,
        96
      ),
      dateAdded: now - 2000,
      isFavorite: false,
    },
    {
      id: track3Id,
      fileName: 'Elena Vance - Nordic Pulse.wav',
      title: 'Nordic Pulse',
      artist: 'Elena Vance',
      album: 'Glass & Brass',
      genre: 'Minimal Synth',
      year: 2026,
      duration: 15,
      coverArt: createProceduralCoverArt('#102329', '#1D3B45', '#38BDF8', 'MONO 03'),
      fileBlob: synthesizeWavBlob(
        [
          [293.66, 349.23, 440.0, 523.25],
          [233.08, 293.66, 349.23, 466.16],
          [261.63, 329.63, 392.0, 523.25],
          [220.0, 261.63, 329.63, 440.0],
        ],
        [146.83, 116.54, 130.81, 110],
        15,
        104
      ),
      dateAdded: now - 1000,
      isFavorite: false,
    },
  ];

  const sampleLyrics: Record<string, TrackLyrics> = {
    [track1Id]: parseLrc(
      [
        '[00:00.50]Static settles softly on the studio floor',
        '[00:03.50]Warm tape spinning through the midnight haze',
        '[00:07.00]Low chords drifting past the open window',
        '[00:10.50]Every quiet pulse stays in the room',
      ].join('\n'),
      'Midnight Tape.lrc'
    ),
  };

  return { tracks, sampleLyrics };
}
