export const sourcePosition = (value: number) => Math.round(Math.max(0, value) * 1000) / 1000;
export function queueCursor(queueIds: string[], episodeId: string | null) {
  const index = episodeId ? queueIds.indexOf(episodeId) : -1;
  return index < 0 ? null : index;
}
// Keep saves in user-action order, including pause/seek/track transitions.
export function playbackSaveLane() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(save: () => Promise<T>): Promise<T> => {
    const next = tail.then(save, save);
    tail = next.catch(() => {});
    return next;
  };
}