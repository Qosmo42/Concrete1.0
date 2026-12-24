// Only an explicit Add to queue action may prepend a program; preparation and Play never do.
export function prependProgram<T extends { id: string }>(queue: T[], program: T[]): T[] {
  const seen = new Set<string>();
  return [...program, ...queue].filter(episode => {
    if (seen.has(episode.id)) return false;
    seen.add(episode.id);
    return true;
  });
}