export function formatDate(dateStr, options = {}) {
  if (!dateStr) return '';
  const raw = String(dateStr);
  const date = new Date(raw + (raw.includes('T') ? '' : 'T12:00:00'));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  });
}

export function formatShortDate(dateStr) {
  return formatDate(dateStr, { month: 'short', day: 'numeric', year: undefined });
}

export function getRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(isoString);
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function getSlotUrgency(available, total) {
  const ratio = available / Math.max(total, 1);
  if (available === 0) return { label: 'Waitlist Only', tone: 'neutral' };
  if (ratio <= 0.2 || available <= 3) return { label: `${available} spots left`, tone: 'peach' };
  return { label: `${available} of ${total} open`, tone: 'sage' };
}

export function classNames(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'HH';
}

export function matchesDateFilter(eventDateStr, filter) {
  if (!filter || filter === 'all') return true;
  const eventDate = new Date(`${eventDateStr}T12:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((eventDate - today) / (1000 * 60 * 60 * 24));

  if (filter === 'this-week') return diffDays >= -30 && diffDays <= 14;
  if (filter === 'this-month') return diffDays >= -30 && diffDays <= 45;
  if (filter === 'weekend') {
    const day = eventDate.getDay();
    return day === 0 || day === 6;
  }
  return true;
}
