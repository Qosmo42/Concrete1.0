import DOMPurify from 'dompurify';

export const BOOTSTRAP_ADMIN_EMAIL = 'mpremchand212@gmail.com';

export const FIELD_LIMITS = {
  slugMin: 2,
  slugMax: 140,
  titleMin: 3,
  titleMax: 180,
  excerptMin: 10,
  excerptMax: 500,
  contentMax: 100000,
  categoryNameMax: 80,
  categoryDescMax: 300,
  tagNameMax: 60,
  tagsMax: 10,
  promptBlocksMax: 12,
  resourcesMax: 12,
  navLinksMax: 10,
  footerLinksMax: 12,
  socialLinksMax: 6,
  urlMax: 600,
  seoTitleMax: 120,
  seoDescMax: 300,
  messageMin: 10,
  messageMax: 4000,
} as const;

export function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, FIELD_LIMITS.slugMax);
}

export function isValidIdString(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > FIELD_LIMITS.urlMax) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSafeHref(raw: string | undefined, fallback = '#'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (isSafeUrl(trimmed)) return trimmed;
  return fallback;
}

export function getSafeVideoEmbedUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const vid = parsed.searchParams.get('v');
        if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
          return `https://www.youtube-nocookie.com/embed/${vid}`;
        }
      }
      const embedMatch = parsed.pathname.match(/^\/(embed|shorts)\/([a-zA-Z0-9_-]{6,20})/);
      if (embedMatch) {
        return `https://www.youtube-nocookie.com/embed/${embedMatch[2]}`;
      }
    }

    if (host === 'youtu.be') {
      const vid = parsed.pathname.replace('/', '').trim();
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
        return `https://www.youtube-nocookie.com/embed/${vid}`;
      }
    }

    if (host === 'www.youtube-nocookie.com') {
      const embedMatch = parsed.pathname.match(/^\/embed\/([a-zA-Z0-9_-]{6,20})/);
      if (embedMatch) {
        return `https://www.youtube-nocookie.com/embed/${embedMatch[1]}`;
      }
    }

    if (host === 'vimeo.com' || host === 'www.vimeo.com') {
      const vimeoId = parsed.pathname.replace('/', '').trim();
      if (/^[0-9]{5,15}$/.test(vimeoId)) {
        return `https://player.vimeo.com/video/${vimeoId}`;
      }
    }

    if (host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/^\/video\/([0-9]{5,15})/);
      if (match) {
        return `https://player.vimeo.com/video/${match[1]}`;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function sanitizeRichHtml(dirtyHtml: string): string {
  return DOMPurify.sanitize(dirtyHtml, {
    ALLOWED_TAGS: [
      'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u',
      'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'code', 'pre',
      'hr', 'figure', 'figcaption', 'iframe', 'div',
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'src', 'alt', 'title', 'class',
      'width', 'height', 'loading', 'allow', 'allowfullscreen',
      'referrerpolicy', 'frameborder',
    ],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|\/[^/])/i,
    ADD_ATTR: ['rel'],
    FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form', 'input', 'button', 'svg', 'math'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'style'],
  });
}

export function formatDisplayDate(iso: string | undefined): string {
  if (!iso) return 'Recently updated';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function estimateReadTime(html: string): number {
  const plain = html.replace(/<[^>]+>/g, ' ').trim();
  const words = plain ? plain.split(/\s+/).length : 0;
  return Math.max(1, Math.min(180, Math.round(words / 190)));
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

export function createClientId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
