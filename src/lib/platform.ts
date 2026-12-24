/**
 * Small platform layer so the same React app works as a desktop site, an iPhone
 * home-screen web app (PWA), and the native iOS app built with Capacitor.
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();
export const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;

/**
 * Public web address of the hosted app (set VITE_PUBLIC_URL when building, e.g.
 * https://you.github.io/tenting/). Used for share links from inside the native app,
 * where location.origin is capacitor://localhost.
 */
export const PUBLIC_URL: string = (import.meta.env.VITE_PUBLIC_URL as string | undefined) ?? '';

export function appBaseUrl(): string {
  if (PUBLIC_URL) return PUBLIC_URL.replace(/#.*$/, '').replace(/\/?$/, '/');
  if (isNative) return '';
  return `${location.origin}${location.pathname}`;
}

/** Save a JSON file: browser download on desktop, the iOS share sheet ("Save to Files", AirDrop…) on iPhone. */
export async function saveJsonFile(name: string, data: unknown): Promise<void> {
  const text = JSON.stringify(data, null, 2);
  if (isNative) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [uri] }).catch(() => undefined);
    return;
  }
  const file = new File([text], name, { type: 'application/json' });
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name }).catch(() => undefined);
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Share text/link: native share sheet on phones, clipboard on desktop. Returns 'shared' | 'copied'. */
export async function shareText(text: string, title?: string): Promise<'shared' | 'copied'> {
  const isUrl = /^https?:\/\//.test(text);
  if (isNative) {
    await Share.share({ title, ...(isUrl ? { url: text } : { text }) }).catch(() => undefined);
    return 'shared';
  }
  if (isTouch && navigator.share) {
    await navigator.share({ title, ...(isUrl ? { url: text } : { text }) }).catch(() => undefined);
    return 'shared';
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    prompt('Copy this:', text);
  }
  return 'copied';
}

/** Light tap feedback when rating flashcards / answering (native only; no-op on the web). */
export function tap(kind: 'light' | 'medium' = 'light') {
  if (!isNative) return;
  Haptics.impact({ style: kind === 'light' ? ImpactStyle.Light : ImpactStyle.Medium }).catch(() => undefined);
}
