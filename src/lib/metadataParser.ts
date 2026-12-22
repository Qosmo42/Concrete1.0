import { Buffer } from 'buffer';
import * as mm from 'music-metadata-browser';
import { Track } from '../types';
import { parseFilenameMetadata } from './formatters';

// Ensure Buffer is globally available for music-metadata-browser in Vite
if (typeof globalThis !== 'undefined' && !(globalThis as Record<string, unknown>).Buffer) {
  (globalThis as Record<string, unknown>).Buffer = Buffer;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function probeAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    let settled = false;

    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };

    const timer = window.setTimeout(() => finish(0), 4000);

    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = url;
  });
}

function generateTrackId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `trk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function parseAudioFile(file: File): Promise<Track> {
  const fallback = parseFilenameMetadata(file.name);
  let title = fallback.title;
  let artist = fallback.artist;
  let album = 'Unknown Album';
  let genre = 'Unknown Genre';
  let year: number | undefined;
  let duration = 0;
  let coverArt: string | undefined;

  try {
    const metadata = await mm.parseBlob(file, { duration: true });
    const { common, format } = metadata;

    if (common.title?.trim()) {
      title = common.title.trim();
    }
    if (common.artist?.trim()) {
      artist = common.artist.trim();
    } else if (common.artists && common.artists.length > 0) {
      artist = common.artists.join(', ');
    }
    if (common.album?.trim()) {
      album = common.album.trim();
    }
    if (common.genre && common.genre.length > 0 && common.genre[0]?.trim()) {
      genre = common.genre[0].trim();
    }
    if (common.year && Number.isFinite(common.year)) {
      year = common.year;
    }
    if (format.duration && Number.isFinite(format.duration) && format.duration > 0) {
      duration = format.duration;
    }

    const picture = common.picture?.[0];
    if (picture && picture.data && picture.data.length > 0) {
      try {
        const formatMime = picture.format || 'image/jpeg';
        const base64 = uint8ArrayToBase64(new Uint8Array(picture.data));
        coverArt = `data:${formatMime};base64,${base64}`;
      } catch {
        coverArt = undefined;
      }
    }
  } catch {
    // Gracefully fall back to filename metadata when ID3 tags are missing or unreadable
  }

  // Fallback to HTML5 Audio element duration if metadata parser returned 0
  if (!duration || !Number.isFinite(duration)) {
    duration = await probeAudioDuration(file);
  }

  return {
    id: generateTrackId(),
    fileName: file.name,
    title,
    artist,
    album,
    genre,
    year,
    duration,
    coverArt,
    fileBlob: file,
    dateAdded: Date.now(),
    isFavorite: false,
  };
}
