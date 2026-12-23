/**
 * Asset files (from dist/_astro) that no page uses, directly or through another used asset.
 * Matching is by file name, which is hashed and unique, so it catches HTML src/href,
 * JS imports and CSS url() alike.
 */
export function findUnreferenced(pages: string[], assets: Map<string, string>): string[] {
  const used = new Set<string>();
  let frontier = pages;
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const [name, content] of assets) {
      if (!used.has(name) && frontier.some((text) => text.includes(name))) {
        used.add(name);
        next.push(content);
      }
    }
    frontier = next;
  }
  return [...assets.keys()].filter((name) => !used.has(name)).sort();
}
