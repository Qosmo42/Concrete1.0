// Lead session — research APIs find names; Playwright (or fetch) fills missing public contact fields.
// Never invents a phone, email, or person. DNC and existing CRM win. No LinkedIn / Facebook scrape.

export const IL_CITIES = [
  'palatine', 'arlington heights', 'rolling meadows', 'schaumburg', 'hoffman estates',
  'buffalo grove', 'wheeling', 'mount prospect', 'des plaines', 'park ridge',
  'elk grove village', 'elk grove', 'barrington', 'inverness', 'prospect heights',
  'lake zurich', 'long grove', 'deerfield', 'northbrook', 'glenview', 'niles',
  'skokie', 'evanston', 'chicago', 'rosemont', 'itasca', 'wood dale', 'bensenville',
  'addison', 'elgin', 'streamwood', 'hanover park', 'carol stream', 'bloomingdale',
];

const BLOCKED_HOSTS = [
  'linkedin.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com',
  'youtube.com', 'youtu.be', 'maps.google.', 'google.com/maps',
];

const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(?([2-9]\d{2})\)?[\s.-]?)([2-9]\d{2})[\s.-]?(\d{4})/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function digits(s) {
  return String(s || '').replace(/\D/g, '');
}

export function isHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isAllowedSourceUrl(raw) {
  if (!isHttpUrl(raw)) return false;
  const href = String(raw).toLowerCase();
  return !BLOCKED_HOSTS.some((h) => href.includes(h));
}

export function inTerritory(city = '', state = '') {
  const st = String(state || 'IL').trim().toUpperCase();
  if (st && st !== 'IL' && st !== 'ILLINOIS') return false;
  const c = String(city || '').trim().toLowerCase();
  if (!c) return true;
  return IL_CITIES.some((x) => c === x || c.includes(x) || x.includes(c));
}

export function missingFields(row = {}) {
  const miss = [];
  if (!digits(row.phone) || digits(row.phone).length < 10) miss.push('phone');
  if (!String(row.email || '').includes('@')) miss.push('email');
  if (!String(row.address || '').trim()) miss.push('address');
  if (!String(row.website || row.sourceUrl || '').trim()) miss.push('website');
  return miss;
}

export function formatPhone(raw) {
  const d = digits(raw);
  if (d.length === 11 && d.startsWith('1')) return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return String(raw || '').trim();
}

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFromHtml(html, pageUrl = '') {
  const text = stripTags(html);
  const phones = [];
  const emails = [];
  let m;
  const phoneRe = new RegExp(PHONE_RE.source, 'g');
  while ((m = phoneRe.exec(text))) {
    const d = (m[1] || '') + (m[2] || '') + (m[3] || '');
    if (d.length === 10 && !phones.includes(d)) phones.push(d);
  }
  const tel = String(html || '').matchAll(/href=["']tel:([^"']+)/gi);
  for (const hit of tel) {
    const d = digits(decodeURIComponent(hit[1] || ''));
    const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
    if (ten.length === 10 && !phones.includes(ten)) phones.push(ten);
  }
  const emailRe = new RegExp(EMAIL_RE.source, 'gi');
  while ((m = emailRe.exec(text))) {
    const em = m[0].toLowerCase();
    if (!/example\.com|domain\.com|sentry|wixpress|cloudflare/.test(em) && !emails.includes(em)) emails.push(em);
  }
  const mail = String(html || '').matchAll(/href=["']mailto:([^"'?]+)/gi);
  for (const hit of mail) {
    const em = decodeURIComponent(hit[1] || '').toLowerCase();
    if (em.includes('@') && !emails.includes(em)) emails.push(em);
  }
  let jsonLd = {};
  const ld = String(html || '').match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  if (ld) {
    try { jsonLd = JSON.parse(ld[1]); } catch { jsonLd = {}; }
  }
  const node = Array.isArray(jsonLd) ? jsonLd[0] : jsonLd;
  const addr = node?.address || {};
  const street = [addr.streetAddress, node.streetAddress].filter(Boolean)[0] || '';
  const city = [addr.addressLocality, node.addressLocality].filter(Boolean)[0] || '';
  const region = [addr.addressRegion, node.addressRegion].filter(Boolean)[0] || '';
  const name = node?.name || '';
  const siteName = (String(html).match(/property=["']og:site_name["'][^>]+content=["']([^"']+)/i) || [])[1]
    || (String(html).match(/<title[^>]*>([^<]+)/i) || [])[1]
    || '';
  let website = '';
  try { website = new URL(pageUrl).origin; } catch { website = pageUrl; }
  return {
    company: String(name || siteName || '').replace(/\s*[|\-–].*$/, '').trim().slice(0, 120),
    phone: phones[0] ? formatPhone(phones[0]) : '',
    email: emails[0] || '',
    address: String(street || '').slice(0, 160),
    city: String(city || '').slice(0, 60),
    state: String(region || 'IL').slice(0, 12),
    website,
    phones: phones.map(formatPhone),
    emails,
  };
}

export function normalizeCandidate(raw = {}, extra = {}) {
  const website = String(raw.website || extra.website || '').trim();
  const sourceUrl = String(raw.sourceUrl || extra.sourceUrl || website || '').trim();
  const city = String(raw.city || extra.city || '').trim();
  const state = String(raw.state || extra.state || 'IL').trim() || 'IL';
  const phone = formatPhone(raw.phone || '');
  const email = String(raw.email || '').trim().toLowerCase();
  const company = String(raw.company || raw.name || '').trim().slice(0, 120);
  const row = {
    company,
    firstName: String(raw.firstName || '').trim().slice(0, 40),
    lastName: String(raw.lastName || '').trim().slice(0, 40),
    title: String(raw.title || '').trim().slice(0, 80),
    role: ['property_manager', 'facility_director', 'owner'].includes(raw.role) ? raw.role : 'property_manager',
    phone,
    email,
    address: String(raw.address || '').trim().slice(0, 160),
    city,
    state,
    website,
    sourceUrl,
    sourceTitle: String(raw.sourceTitle || '').trim().slice(0, 120),
    evidence: String(raw.evidence || '').trim().slice(0, 280),
  };
  row.missing = missingFields(row);
  return row;
}

export function trustPageOnly(row = {}) {
  return normalizeCandidate({ ...row, phone: '', email: '', address: '' });
}

export function parseLeadJson(data) {
  const bag = data?.candidates || data?.leads || data?.items || (Array.isArray(data) ? data : []);
  if (!Array.isArray(bag)) return [];
  return bag.map((r) => normalizeCandidate(r)).filter((r) => r.company || r.sourceUrl || r.website);
}

export function gateCandidate(row, contacts = []) {
  if (!row.company && !row.sourceUrl) return { ...row, status: 'skipped', reason: 'No company and no source URL.' };
  if (!row.sourceUrl && !row.website) return { ...row, status: 'skipped', reason: 'No citation. Leads without a public source are not kept.' };
  if (row.sourceUrl && !isAllowedSourceUrl(row.sourceUrl) && !(row.website && isAllowedSourceUrl(row.website))) {
    return { ...row, status: 'skipped', reason: 'Source is a blocked network (LinkedIn, Facebook, Maps, etc.).' };
  }
  if (!inTerritory(row.city, row.state)) return { ...row, status: 'skipped', reason: 'Outside Illinois / northwest suburbs.' };
  const d = digits(row.phone);
  if (d.length >= 10) {
    const hit = contacts.find((c) => {
      const cd = digits(c.phone);
      return cd.length >= 7 && (cd.endsWith(d) || d.endsWith(cd));
    });
    if (hit?.dnc) return { ...row, status: 'dnc', reason: 'Phone is on do-not-contact.', matchId: hit.id };
    if (hit) return { ...row, status: 'duplicate', reason: 'Already in the book: ' + ([hit.firstName, hit.lastName].filter(Boolean).join(' ') || hit.company), matchId: hit.id };
  }
  const key = (row.company || '').toLowerCase();
  if (key) {
    const same = contacts.find((c) => String(c.company || '').toLowerCase() === key && String(c.city || '').toLowerCase() === String(row.city || '').toLowerCase());
    if (same?.dnc) return { ...row, status: 'dnc', reason: 'Company is on do-not-contact.', matchId: same.id };
    if (same) return { ...row, status: 'duplicate', reason: 'Company already in the book.', matchId: same.id };
  }
  const miss = missingFields(row);
  return { ...row, missing: miss, status: miss.includes('phone') ? 'needs_fill' : 'proposed', reason: '' };
}

export function mergeFill(row, fill) {
  if (!fill) return row;
  const next = { ...row };
  for (const k of ['phone', 'email', 'address', 'city', 'state', 'website', 'company']) {
    if (!String(next[k] || '').trim() && fill[k]) next[k] = k === 'phone' ? formatPhone(fill[k]) : fill[k];
  }
  if (!next.sourceUrl && fill.website) next.sourceUrl = fill.website;
  next.missing = missingFields(next);
  const keep = ['dnc', 'duplicate', 'accepted', 'skipped'];
  if (!keep.includes(next.status)) {
    next.status = next.missing.includes('phone') ? 'needs_fill' : 'proposed';
  }
  return next;
}

export function researchPrompt(brief, city) {
  const area = city || 'Palatine, Arlington Heights, Schaumburg, Rolling Meadows, Illinois';
  return `You find commercial-roofing leads for Supreme Roofing LLC (Palatine, IL, license 104.018326).
Territory: northwest Chicago suburbs. Audience: property managers, facility directors, commercial building owners.
Return JSON only: {"candidates":[{"company":"","role":"property_manager","title":"","firstName":"","lastName":"","phone":"","email":"","address":"","city":"","state":"IL","website":"","sourceUrl":"https://...","sourceTitle":"","evidence":"one sentence copied from that page"}]}.

HARD RULES:
- Every candidate MUST have sourceUrl to a public page you actually found.
- Do not invent phone numbers, emails, people, or job counts. Leave a field empty if the page does not show it.
- No LinkedIn, Facebook, Instagram, TikTok, or Google Maps URLs.
- Only Illinois commercial / property-management / industrial buildings. No residential homeowners as the account.
- 6 to 10 candidates max.

Operator brief: ${String(brief || '').slice(0, 800)}
Focus area: ${area}`;
}

let pwBrowser = null;

export async function browsePage(url, { timeoutMs = 18000 } = {}) {
  if (!isAllowedSourceUrl(url)) return { ok: false, error: 'URL not allowed', url };
  try {
    const pw = await import('playwright').catch(() => null);
    if (pw?.chromium) {
      if (!pwBrowser) {
        pwBrowser = await pw.chromium.launch({
          headless: true,
          channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge',
        }).catch(() => pw.chromium.launch({ headless: true }));
      }
      const page = await pwBrowser.newPage({
        userAgent: 'SupremeRoofingStudio/2 (+https://supremeroofingus.com) lead research',
      });
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
        await new Promise((r) => setTimeout(r, 600));
        const html = await page.content();
        const finalUrl = page.url();
        return { ok: true, via: 'playwright', url: finalUrl, html, fill: extractFromHtml(html, finalUrl) };
      } finally {
        await page.close().catch(() => {});
      }
    }
  } catch (e) {
    /* fall through to fetch */
    if (/Executable doesn't exist|browserType\.launch/i.test(e.message || '')) {
      /* playwright browsers not installed */
    } else if (!/net::|Timeout|NS_ERROR/.test(e.message || '')) {
      /* keep going */
    }
  }
  try {
    const r = await fetch(url, {
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'SupremeRoofingStudio/2 (+https://supremeroofingus.com)' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
    const html = await r.text();
    return { ok: r.ok, via: 'fetch', url: r.url || url, status: r.status, html, fill: extractFromHtml(html, r.url || url) };
  } catch (e) {
    return { ok: false, error: e.message || 'Browse failed', url };
  }
}

export async function fillCandidate(row) {
  const target = [row.website, row.sourceUrl].find((u) => isAllowedSourceUrl(u));
  if (!target) return { row, browse: { ok: false, error: 'No public URL to open' } };
  const browse = await browsePage(target);
  if (!browse.ok) return { row, browse };
  return { row: mergeFill(row, browse.fill), browse: { ok: true, via: browse.via, url: browse.url } };
}

export function packSession(session, candidates = []) {
  const counts = { proposed: 0, needs_fill: 0, accepted: 0, skipped: 0, duplicate: 0, dnc: 0 };
  for (const c of candidates) counts[c.status] = (counts[c.status] || 0) + 1;
  return { ...session, counts, candidates };
}
