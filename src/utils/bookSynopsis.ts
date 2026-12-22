import { isCapacitorNative } from './ttsUtils';
import { fetchBookSummaryDirect } from './nativeApiFallback';

/**
 * Fetches a brief spoiler-free book synopsis from /api/books/summary on web,
 * or directly from Wikipedia PT/EN + Open Library + Google Translate inside
 * standalone Capacitor iOS/Android builds. Never throws.
 */
export async function fetchBookSynopsis(title: string): Promise<string | null> {
  const cleaned = (title || '').trim();
  if (cleaned.length < 2) return null;

  try {
    if (isCapacitorNative()) {
      const direct = await fetchBookSummaryDirect(cleaned);
      return direct?.summary ? direct.summary.trim().slice(0, 950) : null;
    }
    const res = await fetch(`/api/books/summary?q=${encodeURIComponent(cleaned)}`);
    if (!res.ok) return null;
    const rawText = await res.text();
    if (!rawText) return null;
    const data = JSON.parse(rawText);
    if (typeof data?.summary === 'string' && data.summary.trim().length > 0) {
      return data.summary.trim().slice(0, 950);
    }
    return null;
  } catch {
    return null;
  }
}
