export function formatRemainingTtl(expiresAt: number, now: number): string {
  const diff = Math.max(0, expiresAt - now);
  if (diff <= 0) return 'Expired';

  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)} left`;
}

export function formatPostedAgo(postedAt: number, now: number): string {
  const diffMs = Math.max(0, now - postedAt);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
}

export function getTtlClass(expiresAt: number, now: number): string {
  const diff = expiresAt - now;
  if (diff <= 15 * 60 * 1000) return 'ttl-urgent';
  if (diff <= 2 * 60 * 60 * 1000) return 'ttl-warn';
  return 'ttl-safe';
}
