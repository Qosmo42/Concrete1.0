/** Commit the preview position against the latest queue without losing new items. */
export function reconcileQueueDrop<T extends { id: string }>(queue: T[], source: string, position: number) {
  const current = queue.findIndex(item => item.id === source);
  if (current < 0) return queue;
  const target = Math.max(0, Math.min(queue.length - 1, position));
  if (current === target) return queue;
  const result = [...queue];
  const item = result.splice(current, 1)[0]!;
  result.splice(target, 0, item);
  return result;
}
