export type FeedRefreshProgress = {
  total: number;
  completed: number;
  added: number;
  current: string | null;
  results: { id: string; title: string; added: number; failed: boolean }[];
};

/** Sequential checks keep both provider usage and the visible progress bounded. */
export async function refreshFeedsWithProgress(
  feeds: { id: string; title: string }[],
  refresh: (id: string) => Promise<{ added: number }>,
  report: (progress: FeedRefreshProgress) => void,
) {
  const results: FeedRefreshProgress['results'] = [];
  let added = 0;
  const snapshot = (current: string | null): FeedRefreshProgress => ({ total: feeds.length, completed: results.length, added, current, results: [...results] });
  for (const feed of feeds) {
    report(snapshot(feed.title));
    try {
      const result = await refresh(feed.id);
      added += result.added;
      results.push({ ...feed, added: result.added, failed: false });
    } catch {
      results.push({ ...feed, added: 0, failed: true });
    }
    report(snapshot(null));
  }
  return snapshot(null);
}
