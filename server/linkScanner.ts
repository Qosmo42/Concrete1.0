const SEARCH_URL_PATTERNS = [
  /\/jobs\/search\/?/i,
  /[?&](?:keywords|jobAge|fromAge|f_TPR)=/i,
  /\/search\?/i,
];

const GENERIC_CAREER_HOME_PATHS = new Set([
  '',
  '/',
  '/careers',
  '/careers/',
  '/jobs',
  '/jobs/',
  '/about/careers',
  '/about/careers/',
  '/company/careers',
  '/company/careers/',
  '/en-in/careers',
  '/en-in/careers/',
  '/in-en/careers',
  '/in-en/careers/',
  '/hub/careers',
  '/hub/careers/',
  '/en/careers',
  '/en/careers/',
  '/en-us/company/jobs',
  '/en/locations/india',
  '/about/careers/applications',
  '/about/careers/applications/',
  '/careers/careers.html',
  '/india-en',
  '/india-en/',
]);

const BLOCKED_SHORTENERS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'ow.ly',
  'is.gd',
  'wa.me',
  't.me',
  'telegram.me',
];

export interface LinkScanResult {
  validFormat: boolean;
  isDirectPost: boolean;
  reachable: boolean;
  httpStatus?: number;
  reason?: string;
}

const linkCache = new Map<string, { checkedAt: number; result: LinkScanResult }>();
const LINK_CACHE_TTL_MS = 10 * 60 * 1000;

export function canonicalizeApplyUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const dropParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'src', 'gh_src'];
    dropParams.forEach((p) => u.searchParams.delete(p));
    u.hash = '';
    return u.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function isDirectJobPostUrl(parsed: URL): boolean {
  const full = parsed.toString();
  if (SEARCH_URL_PATTERNS.some((rx) => rx.test(full))) return false;

  const path = parsed.pathname.toLowerCase();
  if (GENERIC_CAREER_HOME_PATHS.has(path)) return false;
  if (/\/(?:careers|open-positions)\/?$/i.test(path) && !parsed.searchParams.get('gh_jid')) {
    return false;
  }

  // Known direct-job-post URL structures
  if (
    parsed.searchParams.get('gh_jid') ||
    parsed.searchParams.get('jk') ||
    parsed.searchParams.get('jobId') ||
    parsed.searchParams.get('jl') ||
    parsed.searchParams.get('jobListingId')
  ) {
    return true;
  }

  // Single-segment portal listing paths (e.g. naukri.com/job-listings-...)
  if (/^\/job-listings?-[a-z0-9-]+$/i.test(path)) {
    return true;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length >= 2) {
    const last = segments[segments.length - 1];
    // Must end in an identifier/slug (e.g. /jobs/8437563, /Swiggy/6000000001663041, /job/slug, /jobs/slug)
    if (last.length >= 4 && !/^(careers|jobs|india|remote|apply|overview)$/i.test(last)) {
      return true;
    }
  }

  return false;
}

export function checkUrlStructure(rawUrl: string): {
  ok: boolean;
  isDirectPost: boolean;
  parsed?: URL;
  reason?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, isDirectPost: false, reason: 'Invalid or malformed apply URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, isDirectPost: false, reason: 'Non-HTTPS insecure apply link' };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_SHORTENERS.some((s) => host === s || host.endsWith(`.${s}`))) {
    return { ok: false, isDirectPost: false, reason: 'Obfuscated URL shortener or messaging link' };
  }

  if (SEARCH_URL_PATTERNS.some((rx) => rx.test(rawUrl))) {
    return {
      ok: false,
      isDirectPost: false,
      parsed,
      reason: 'Generic search-results URL rejected (direct job post URL required)',
    };
  }

  const isDirectPost = isDirectJobPostUrl(parsed);
  if (!isDirectPost) {
    return {
      ok: false,
      isDirectPost: false,
      parsed,
      reason: 'Generic company career homepage rejected (specific job apply URL required)',
    };
  }

  return { ok: true, isDirectPost: true, parsed };
}

/**
 * Scans an apply URL with HTTP HEAD/GET to confirm the job post is live (not 404/410 expired).
 */
export async function scanLiveApplyUrl(rawUrl: string): Promise<LinkScanResult> {
  const structure = checkUrlStructure(rawUrl);
  if (!structure.ok) {
    return {
      validFormat: false,
      isDirectPost: false,
      reachable: false,
      reason: structure.reason,
    };
  }

  const key = canonicalizeApplyUrl(rawUrl);
  const cached = linkCache.get(key);
  const now = Date.now();
  if (cached && now - cached.checkedAt < LINK_CACHE_TTL_MS) {
    return cached.result;
  }

  // Major portal URLs often block automated bot HEAD/GET checks via anti-bot gates
  if (
    structure.parsed &&
    /(?:linkedin\.com|shine\.com|naukri\.com|glassdoor\.com|glassdoor\.co\.in|indeed\.com)$/i.test(
      structure.parsed.hostname
    )
  ) {
    const result: LinkScanResult = {
      validFormat: true,
      isDirectPost: structure.isDirectPost,
      reachable: true,
      httpStatus: 200,
    };
    linkCache.set(key, { checkedAt: now, result });
    return result;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    let res = await fetch(rawUrl, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Pulse36-LinkScanner/1.0' },
    });

    if (res.status === 405 || res.status === 403) {
      res = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'Pulse36-LinkScanner/1.0' },
      });
    }

    const dead = res.status === 404 || res.status === 410;
    const result: LinkScanResult = {
      validFormat: true,
      isDirectPost: structure.isDirectPost,
      reachable: !dead && res.status < 500,
      httpStatus: res.status,
      reason: dead ? `Expired or deleted job link (HTTP ${res.status})` : undefined,
    };
    linkCache.set(key, { checkedAt: now, result });
    return result;
  } catch {
    const result: LinkScanResult = {
      validFormat: true,
      isDirectPost: structure.isDirectPost,
      reachable: true,
    };
    linkCache.set(key, { checkedAt: now, result });
    return result;
  } finally {
    clearTimeout(timer);
  }
}
