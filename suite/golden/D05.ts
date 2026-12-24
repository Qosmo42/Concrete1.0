export function makeSearch(fetchJson: (url: string) => Promise<string[]>) {
  let results: string[] = [];
  let seq = 0;
  return {
    async search(q: string): Promise<string[] | null> {
      const my = ++seq;
      const t = q.trim();
      if (!t) { results = []; return results; }
      try {
        const r = await fetchJson(`/api/search?q=${encodeURIComponent(t)}`);
        if (my !== seq) return null;
        results = r;
        return results;
      } catch {
        return null;
      }
    },
    getResults() { return results; },
  };
}
