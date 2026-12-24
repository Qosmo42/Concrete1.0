import { parsePodcastReaderSnapshot, publicPodcastUrl } from "./podcast-player";

export type PodcastImportResult = { added: number; message: string; requiresBrowserRead?: false } | { requiresBrowserRead: true; url: string };

// The browser contacts only the same fixed public reader, never the feed host.
// No cookies or account credentials are sent to the reader.
export async function readPodcastInBrowser(url: string) {
  const endpoint = new URL("https://api.rss2json.com/v1/api.json");
  endpoint.searchParams.set("rss_url", publicPodcastUrl(url));
  const response = await fetch(endpoint, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(response.status === 429 ? "The public feed reader is busy. Please wait a few minutes before trying again." : "The public feed reader also failed from your browser. Please try again later.");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3000000) { await reader.cancel(); throw new Error("Podcast response exceeded the safe limit."); }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  parsePodcastReaderSnapshot(url, text);
  return text;
}

export async function importWithBrowserFallback<T extends { readerResponse?: string }>(input: T, save: (data: T) => Promise<PodcastImportResult>) {
  const result = await save(input);
  if (!result.requiresBrowserRead) return result;
  const readerResponse = await readPodcastInBrowser(result.url);
  const saved = await save({ ...input, readerResponse });
  if (saved.requiresBrowserRead) throw new Error("The podcast could not be saved. Please try again.");
  return saved;
}