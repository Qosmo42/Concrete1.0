import crypto from 'node:crypto';
import net from 'node:net';
import { matchIndianCity } from './cities.ts';
import { classifyCompanyCategory, matchSettledCompany } from './companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from './departments.ts';
import { buildJdSummary } from './jdSummarizer.ts';
import { isDirectJobPostUrl } from './linkScanner.ts';
import { THIRTY_SIX_HOURS_MS } from './providers/types.ts';
import { verifyJobAuthenticity } from './scamGuard.ts';
import type { JobPlatform, JobPosting } from './types.ts';

export interface CustomFeedSource {
  id: string;
  label: string;
  url: string;
  defaultPlatform: JobPlatform;
  onlySettledCompanies: boolean;
  addedAt: number;
  lastCrawledAt?: number;
  lastJobCount?: number;
  lastError?: string;
}

export interface RawCustomJobRow {
  title?: string;
  company?: string;
  location?: string;
  applyUrl?: string;
  description?: string;
  platformHint?: string;
  postedAtRaw?: unknown;
  salary?: string;
  experienceLevel?: string;
  employmentType?: string;
  isRemote?: boolean;
}

export interface CustomImportOptions {
  defaultPlatform?: JobPlatform;
  onlySettledCompanies?: boolean;
  defaultCity?: string;
}

export interface CustomImportReport {
  detectedFormat: 'json' | 'csv' | 'feed';
  totalParsed: number;
  acceptedCount: number;
  expiredSkipped: number;
  nonSettledSkipped: number;
  invalidUrlSkipped: number;
  scamBlocked: number;
  platformCounts: Record<string, number>;
  acceptedJobs: JobPosting[];
}

export interface PartnerEngineKeys {
  joobleApiKey?: string;
  careerjetAffId?: string;
  rapidApiConfigured?: boolean;
  serpApiConfigured?: boolean;
}

const customFeeds: CustomFeedSource[] = [
  {
    id: 'feed-builtin-workingnomads',
    label: 'WorkingNomads Global Tech JSON',
    url: 'https://www.workingnomads.com/api/exposed_jobs/',
    defaultPlatform: 'Custom Feed',
    onlySettledCompanies: true,
    addedAt: 0,
  },
  {
    id: 'feed-builtin-rwfa',
    label: 'RealWorkFromAnywhere Tech RSS',
    url: 'https://www.realworkfromanywhere.com/rss.xml',
    defaultPlatform: 'Custom Feed',
    onlySettledCompanies: true,
    addedAt: 0,
  },
];
const sessionPartnerKeys: PartnerEngineKeys = {};
let totalCustomImportedAccepted = 0;

export function setPartnerEngineKeys(keys: PartnerEngineKeys): void {
  if (typeof keys.joobleApiKey === 'string') {
    sessionPartnerKeys.joobleApiKey = keys.joobleApiKey.trim();
  }
  if (typeof keys.careerjetAffId === 'string') {
    sessionPartnerKeys.careerjetAffId = keys.careerjetAffId.trim();
  }
  if (typeof keys.rapidApiConfigured === 'boolean') {
    sessionPartnerKeys.rapidApiConfigured = keys.rapidApiConfigured;
  }
  if (typeof keys.serpApiConfigured === 'boolean') {
    sessionPartnerKeys.serpApiConfigured = keys.serpApiConfigured;
  }
}

export function getActivePartnerKeys(): { joobleApiKey: string; careerjetAffId: string } {
  return {
    joobleApiKey: (sessionPartnerKeys.joobleApiKey ?? process.env.JOOBLE_API_KEY ?? '').trim(),
    careerjetAffId: (sessionPartnerKeys.careerjetAffId ?? process.env.CAREERJET_AFFID ?? '').trim(),
  };
}

export function isNaukriGlassdoorBridgeConfigured(): boolean {
  const { joobleApiKey, careerjetAffId } = getActivePartnerKeys();
  return Boolean(
    joobleApiKey ||
      careerjetAffId ||
      sessionPartnerKeys.rapidApiConfigured ||
      sessionPartnerKeys.serpApiConfigured ||
      process.env.RAPIDAPI_KEY?.trim() ||
      process.env.SERPAPI_KEY?.trim()
  );
}

export function getCustomEngineStats() {
  const partnerKeys = getActivePartnerKeys();
  return {
    customFeedCount: customFeeds.length,
    customFeeds: listCustomFeeds(),
    totalCustomImportedAccepted,
    partnerApis: {
      joobleConfigured: Boolean(partnerKeys.joobleApiKey),
      careerjetConfigured: Boolean(partnerKeys.careerjetAffId),
    },
    portalAccessReport: [
      {
        portal: 'Open Company ATS Portals (Greenhouse · Lever · Ashby · SmartRecruiters)',
        status: 'live-auto' as const,
        note: 'Over 220 direct employer career pages polled automatically every 4 hours.',
      },
      {
        portal: 'LinkedIn India & Shine.com',
        status: 'live-auto' as const,
        note: 'National India & metro feeds polled automatically every 4 hours (settled companies, <=36h).',
      },
      {
        portal: 'YC & 6 Global Remote Portals',
        status: 'live-auto' as const,
        note: 'Y Combinator, RemoteOK, WeWorkRemotely, Remotive, Himalayas, Jobicy & Arbeitnow.',
      },
      {
        portal: 'Custom Public RSS / Atom / JSON Feeds',
        status: customFeeds.length > 0 ? ('live-auto' as const) : ('configurable' as const),
        note: 'Built-in open RSS & JSON feeds polled automatically every 4 hours alongside core engines.',
      },
      {
        portal: 'Naukri.com',
        status: isNaukriGlassdoorBridgeConfigured() ? ('live-auto' as const) : ('blocked-public-ssr' as const),
        note: isNaukriGlassdoorBridgeConfigured()
          ? 'Included automatically in 4-hour server sweeps via Google Jobs & JSearch bridge.'
          : 'Uses private authenticated client APIs (SSR HTML has 0 listings; RSS 404). Covered automatically when server bridge env vars are configured.',
      },
      {
        portal: 'Glassdoor & Indeed India',
        status: isNaukriGlassdoorBridgeConfigured() ? ('live-auto' as const) : ('blocked-403' as const),
        note: isNaukriGlassdoorBridgeConfigured()
          ? 'Included automatically in 4-hour server sweeps via SerpApi & JSearch bridge.'
          : 'Direct server scraping is blocked (HTTP 403 / RSS 404). Covered automatically when server bridge env vars are configured.',
      },
    ],
  };
}

export function listCustomFeeds(): CustomFeedSource[] {
  return [...customFeeds];
}

export function isSafePublicUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 0 ||
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168)
    ) {
      return false;
    }
  } else if (ipVersion === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
      return false;
    }
  }

  return true;
}

export function registerCustomFeed(input: {
  url: string;
  label?: string;
  defaultPlatform?: JobPlatform;
  onlySettledCompanies?: boolean;
}): { feed?: CustomFeedSource; error?: string } {
  const cleanUrl = (input.url || '').trim();
  if (!isSafePublicUrl(cleanUrl)) {
    return { error: 'Please provide a valid public http:// or https:// feed URL (private/loopback hosts blocked).' };
  }

  const existing = customFeeds.find((f) => f.url.toLowerCase() === cleanUrl.toLowerCase());
  if (existing) {
    return { error: 'This custom feed URL is already registered.' };
  }

  if (customFeeds.length >= 25) {
    return { error: 'Maximum of 25 custom feeds can be active simultaneously.' };
  }

  let derivedLabel = (input.label || '').trim();
  if (!derivedLabel) {
    try {
      derivedLabel = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      derivedLabel = 'Custom Feed';
    }
  }

  const feed: CustomFeedSource = {
    id: `feed-${crypto.createHash('sha1').update(cleanUrl).digest('hex').slice(0, 10)}`,
    label: derivedLabel,
    url: cleanUrl,
    defaultPlatform: input.defaultPlatform || 'Custom Feed',
    onlySettledCompanies: input.onlySettledCompanies !== false,
    addedAt: Date.now(),
  };

  customFeeds.push(feed);
  return { feed };
}

export function removeCustomFeed(id: string): boolean {
  const idx = customFeeds.findIndex((f) => f.id === id);
  if (idx === -1) return false;
  customFeeds.splice(idx, 1);
  return true;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtmlClean(raw: string): string {
  const decoded = decodeHtmlEntities(decodeHtmlEntities(raw || ''));
  return decoded
    .replace(/<li[^>]*>\s*<p[^>]*>/gi, '\n• ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|li|h\d|tr|ul|ol)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function detectPlatformFromTextOrUrl(
  hint?: string,
  url?: string,
  fallback: JobPlatform = 'Custom Feed'
): JobPlatform {
  const combined = `${hint || ''} ${url || ''}`.toLowerCase();
  if (combined.includes('naukri')) return 'Naukri';
  if (combined.includes('glassdoor')) return 'Glassdoor';
  if (combined.includes('indeed')) return 'Indeed';
  if (combined.includes('linkedin')) return 'LinkedIn';
  if (combined.includes('shine')) return 'Shine';
  if (combined.includes('ycombinator') || combined.includes('y combinator')) return 'Y Combinator';
  if (combined.includes('remoteok')) return 'RemoteOK';
  if (combined.includes('weworkremotely')) return 'WeWorkRemotely';
  if (combined.includes('remotive')) return 'Remotive';
  if (combined.includes('himalayas')) return 'Himalayas';
  if (combined.includes('jobicy')) return 'Jobicy';
  if (combined.includes('arbeitnow')) return 'Arbeitnow';
  if (
    combined.includes('greenhouse') ||
    combined.includes('lever.co') ||
    combined.includes('ashbyhq') ||
    combined.includes('smartrecruiters') ||
    combined.includes('workable') ||
    combined.includes('direct ats')
  ) {
    return 'Direct ATS';
  }
  return fallback;
}

export function parseFlexibleTimestamp(value: unknown, now: number): number | null {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number' && Number.isFinite(value)) {
    const ts = value < 1e12 ? value * 1000 : value;
    return ts <= now + 15 * 60 * 1000 ? ts : null;
  }

  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{10,13}$/.test(raw)) {
    const n = Number(raw);
    const ts = raw.length === 10 ? n * 1000 : n;
    return ts <= now + 15 * 60 * 1000 ? ts : null;
  }

  const lower = raw.toLowerCase();
  if (/\b(just\s+now|just\s+posted|moments?\s+ago|few\s+seconds?\s+ago)\b/.test(lower)) {
    return now - 10 * 60 * 1000;
  }
  if (/\b(today|posted\s+today)\b/.test(lower)) {
    return now - 3 * 60 * 60 * 1000;
  }
  if (/\byesterday\b/.test(lower)) {
    return now - 24 * 60 * 60 * 1000;
  }

  const relMatch = lower.match(/(\d+)\s*\+?\s*(min|minute|minutes|hr|hrs|hour|hours|day|days|wk|week|month|mo)s?\s*(?:ago)?/);
  if (relMatch) {
    const qty = Number(relMatch[1]);
    const unit = relMatch[2];
    if (unit.startsWith('min')) return now - qty * 60 * 1000;
    if (unit.startsWith('h')) return now - qty * 3600 * 1000;
    if (unit.startsWith('d')) return now - qty * 24 * 3600 * 1000;
    if (unit.startsWith('w')) return now - qty * 7 * 24 * 3600 * 1000;
    return now - qty * 30 * 24 * 3600 * 1000;
  }

  // Date-only ISO string (e.g., YYYY-MM-DD without time): anchor to 00:00:00 UTC so a job NEVER stays >36h past start of post date
  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    const utcStart = Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0);
    return Math.min(utcStart, now);
  }

  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return Math.min(parsed, now);
  }

  return null;
}

export function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'));
  const records: Array<Record<string, string>> = [];

  for (let r = 1; r < rows.length; r++) {
    const rec: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        rec[headers[c]] = (rows[r][c] || '').trim();
      }
    }
    records.push(rec);
  }
  return records;
}

function pickField(obj: Record<string, unknown>, candidates: string[]): string {
  for (const key of candidates) {
    const val = obj[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function formatSalaryFromRecord(obj: Record<string, unknown>): string | undefined {
  const direct = pickField(obj, ['salary', 'compensation', 'ctc']);
  if (direct) return direct;

  const minAmt = Number(obj.min_amount ?? obj.salary_min);
  const maxAmt = Number(obj.max_amount ?? obj.salary_max);
  if (!Number.isFinite(minAmt) && !Number.isFinite(maxAmt)) return undefined;

  const currency = pickField(obj, ['currency']) || 'INR';
  const interval = pickField(obj, ['interval']);
  const prefix = currency === 'INR' ? '₹' : `${currency} `;

  const fmt = (n: number) => (currency === 'INR' && n >= 100000 ? `${(n / 100000).toFixed(1).replace(/\.0$/, '')}L` : n.toLocaleString('en-IN'));

  if (Number.isFinite(minAmt) && minAmt > 0 && Number.isFinite(maxAmt) && maxAmt > 0) {
    return `${prefix}${fmt(minAmt)} - ${prefix}${fmt(maxAmt)}${interval ? ` / ${interval}` : ''}`;
  }
  const single = Number.isFinite(maxAmt) && maxAmt > 0 ? maxAmt : minAmt;
  if (Number.isFinite(single) && single > 0) {
    return `${prefix}${fmt(single)}${interval ? ` / ${interval}` : ''}`;
  }
  return undefined;
}

function toRawCustomJobRow(item: unknown): RawCustomJobRow | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;

  const title = pickField(obj, ['title', 'job_title', 'role', 'position', 'headline']);
  const companyObj = obj.company && typeof obj.company === 'object' ? (obj.company as Record<string, unknown>) : null;
  const company = companyObj
    ? pickField(companyObj, ['name', 'display_name'])
    : pickField(obj, ['company', 'company_name', 'employer', 'organization', 'hiring_organization']);

  // Prefer job_url_direct over job_url (python-jobspy) when present and HTTP(S)
  const rawDirect = pickField(obj, ['job_url_direct', 'apply_url', 'applyUrl', 'direct_url']);
  const rawFallback = pickField(obj, ['job_url', 'url', 'link', 'external_url', 'id']);
  const applyUrl = /^https?:\/\//i.test(rawDirect) ? rawDirect : rawFallback;

  const location = pickField(obj, ['location', 'city', 'job_location', 'locationsText']);
  const description = pickField(obj, ['description', 'jd', 'summary', 'snippet', 'content_html', 'content_text', 'content']);
  const platformHint = pickField(obj, ['site', 'platform', 'source', 'portal']);
  const postedAtRaw =
    obj.postedAtRaw ??
    obj.pub_date ??
    obj.date_posted ??
    obj.postedAt ??
    obj.posted_at ??
    obj.date_published ??
    obj.published_at ??
    obj.created_at ??
    obj.updated ??
    obj.date;

  const salary = formatSalaryFromRecord(obj);
  const experienceLevel = pickField(obj, ['experience', 'experienceLevel', 'job_level']);
  const employmentType = pickField(obj, ['job_type', 'employmentType', 'employment_type']);
  const isRemote = obj.is_remote === true || String(obj.is_remote).toLowerCase() === 'true';

  if (!title || !applyUrl) return null;

  return {
    title,
    company: company || 'Confidential',
    location,
    applyUrl,
    description,
    platformHint,
    postedAtRaw,
    salary,
    experienceLevel: experienceLevel || undefined,
    employmentType: employmentType || undefined,
    isRemote,
  };
}

export function parseBatchPayload(payload: string | unknown[]): {
  rows: RawCustomJobRow[];
  detectedFormat: 'json' | 'csv';
} {
  if (Array.isArray(payload)) {
    return {
      rows: payload.map(toRawCustomJobRow).filter((r): r is RawCustomJobRow => Boolean(r)),
      detectedFormat: 'json',
    };
  }

  const trimmed = (payload || '').trim();
  if (!trimmed) return { rows: [], detectedFormat: 'json' };

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? (
              ((parsed as Record<string, unknown>).jobs as unknown[]) ||
              ((parsed as Record<string, unknown>).items as unknown[]) ||
              ((parsed as Record<string, unknown>).results as unknown[]) ||
              ((parsed as Record<string, unknown>).data as unknown[]) ||
              []
            )
          : [];
      return {
        rows: arr.map(toRawCustomJobRow).filter((r): r is RawCustomJobRow => Boolean(r)),
        detectedFormat: 'json',
      };
    } catch {
      // Fall through to CSV if malformed JSON-like header
    }
  }

  const csvRows = parseCsvRecords(trimmed);
  return {
    rows: csvRows.map(toRawCustomJobRow).filter((r): r is RawCustomJobRow => Boolean(r)),
    detectedFormat: 'csv',
  };
}

function resolveImportCity(rawLocation: string, isRemote?: boolean, fallbackCity?: string): string | null {
  const matched = matchIndianCity(rawLocation);
  if (matched) return matched;
  if (isRemote || /\b(remote|wfh|work from home|anywhere in india|pan[\s-]?india)\b/i.test(rawLocation)) {
    if (!rawLocation || /\b(india|remote|wfh|work from home|anywhere)\b/i.test(rawLocation)) {
      return 'Remote (India)';
    }
  }
  if (/\bindia\b/i.test(rawLocation)) {
    return fallbackCity || 'Remote (India)';
  }
  if (!rawLocation.trim() && fallbackCity) {
    return fallbackCity;
  }
  return null;
}

export function importRawCustomRows(
  rows: RawCustomJobRow[],
  options: CustomImportOptions = {},
  now = Date.now(),
  detectedFormat: 'json' | 'csv' | 'feed' = 'feed'
): CustomImportReport {
  const onlySettled = options.onlySettledCompanies !== false;
  const acceptedJobs: JobPosting[] = [];
  const platformCounts: Record<string, number> = {};
  let expiredSkipped = 0;
  let nonSettledSkipped = 0;
  let invalidUrlSkipped = 0;
  let scamBlocked = 0;

  for (const row of rows) {
    const title = (row.title || '').trim();
    const rawCompany = (row.company || '').trim();
    const applyUrl = (row.applyUrl || '').trim();

    let urlObj: URL;
    try {
      urlObj = new URL(applyUrl);
    } catch {
      invalidUrlSkipped++;
      continue;
    }

    if (
      !title ||
      (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') ||
      !isDirectJobPostUrl(urlObj)
    ) {
      invalidUrlSkipped++;
      continue;
    }

    const postedAt = parseFlexibleTimestamp(row.postedAtRaw, now);
    if (!postedAt || now - postedAt > THIRTY_SIX_HOURS_MS) {
      expiredSkipped++;
      continue;
    }

    const settled = matchSettledCompany(rawCompany);
    if (onlySettled && !settled) {
      nonSettledSkipped++;
      continue;
    }

    const city = resolveImportCity(row.location || '', row.isRemote, options.defaultCity);
    if (!city) {
      continue;
    }

    const platform = detectPlatformFromTextOrUrl(
      row.platformHint,
      applyUrl,
      options.defaultPlatform || 'Custom Feed'
    );
    const company = settled ? settled.name : rawCompany;
    const cleanedDesc = stripHtmlClean(row.description || `${title} opening at ${company} (${city}).`);
    const authenticity = verifyJobAuthenticity({
      title,
      company,
      description: cleanedDesc,
      applyUrl,
      platform,
      companyDomain: settled?.domain,
    });

    if (!authenticity.verified) {
      scamBlocked++;
      continue;
    }

    const skills = extractSkillsFromText(`${title} ${cleanedDesc}`);
    const { cleanedDescription, jdSummary } = buildJdSummary(title, company, cleanedDesc, skills);
    const id = crypto
      .createHash('sha1')
      .update(`custom|${applyUrl.toLowerCase()}|${company.toLowerCase()}|${title.toLowerCase()}`)
      .digest('hex')
      .slice(0, 14);

    acceptedJobs.push({
      id: `ce-${id}`,
      title,
      company,
      companyDomain: settled?.domain,
      companyCategory: settled?.category ?? classifyCompanyCategory(company),
      careerPageUrl: settled?.careerUrl,
      city,
      rawLocation: (row.location || city).trim(),
      department: classifyDepartment(title, cleanedDescription),
      platform,
      applyUrl,
      description: cleanedDescription,
      jdSummary,
      salary: row.salary,
      experienceLevel: row.experienceLevel,
      employmentType: row.employmentType || 'Full-time',
      postedAt,
      expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
      sourceKind: 'live-api',
      authenticity,
      skills,
    });

    platformCounts[platform] = (platformCounts[platform] || 0) + 1;
  }

  totalCustomImportedAccepted += acceptedJobs.length;

  return {
    detectedFormat,
    totalParsed: rows.length,
    acceptedCount: acceptedJobs.length,
    expiredSkipped,
    nonSettledSkipped,
    invalidUrlSkipped,
    scamBlocked,
    platformCounts,
    acceptedJobs,
  };
}

export function importBatchJobs(
  payload: string | unknown[],
  options: CustomImportOptions = {},
  now = Date.now(),
  formatOverride?: 'feed'
): CustomImportReport {
  const parsed = parseBatchPayload(payload);
  return importRawCustomRows(parsed.rows, options, now, formatOverride || parsed.detectedFormat);
}

function extractXmlTag(block: string, tags: string[]): string {
  for (const tag of tags) {
    const rx = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
    const m = block.match(rx);
    if (m) return decodeHtmlEntities(m[1]).trim();
  }
  return '';
}

function extractAtomLink(block: string): string {
  const relAlt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i);
  if (relAlt) return decodeHtmlEntities(relAlt[1]).trim();
  const anyHref = block.match(/<link[^>]*href=["']([^"']+)["']/i);
  if (anyHref) return decodeHtmlEntities(anyHref[1]).trim();
  return extractXmlTag(block, ['link', 'guid']);
}

export function parseCustomFeedContent(rawBody: string, contentType = ''): RawCustomJobRow[] {
  const body = (rawBody || '').trim();
  if (!body) return [];

  // 1. JSON Feed / JSON Array
  if (contentType.includes('json') || body.startsWith('{') || body.startsWith('[')) {
    const { rows } = parseBatchPayload(body);
    if (rows.length > 0) return rows;
  }

  // 2. RSS 2.0 or Atom XML
  const itemMatches = body.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) || [];
  if (itemMatches.length > 0) {
    const rows: RawCustomJobRow[] = [];
    for (const block of itemMatches.slice(0, 80)) {
      const rawTitle = stripHtmlClean(extractXmlTag(block, ['title']));
      const applyUrl = extractAtomLink(block);
      const postedAtRaw = extractXmlTag(block, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
      const description = extractXmlTag(block, ['content:encoded', 'content', 'description', 'summary']);
      const explicitCompany = stripHtmlClean(extractXmlTag(block, ['company', 'job:company', 'author', 'dc:creator']));
      const explicitLocation = stripHtmlClean(extractXmlTag(block, ['location', 'job:location', 'city']));

      let title = rawTitle;
      let company = explicitCompany;
      if (!company && rawTitle.includes(' at ')) {
        const parts = rawTitle.split(/\s+at\s+/i);
        title = parts[0].trim();
        company = parts.slice(1).join(' at ').trim();
      } else if (!company && rawTitle.includes(': ')) {
        const parts = rawTitle.split(': ');
        if (parts[0].length < 40) {
          company = parts[0].trim();
          title = parts.slice(1).join(': ').trim();
        }
      }

      if (title && applyUrl) {
        rows.push({
          title,
          company: company || 'Confidential',
          location: explicitLocation || 'India',
          applyUrl,
          description,
          postedAtRaw,
        });
      }
    }
    if (rows.length > 0) return rows;
  }

  // 3. HTML with Schema.org JobPosting JSON-LD
  const ldBlocks = [...body.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const schemaRows: RawCustomJobRow[] = [];
  for (const m of ldBlocks) {
    try {
      const parsed = JSON.parse(m[1]) as Record<string, unknown> | Array<Record<string, unknown>>;
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed['@graph'])
          ? (parsed['@graph'] as Array<Record<string, unknown>>)
          : [parsed];
      for (const node of items) {
        if (String(node['@type'] || '').toLowerCase() !== 'jobposting') continue;
        const org = (node.hiringOrganization || {}) as Record<string, unknown>;
        const jobLoc = (Array.isArray(node.jobLocation) ? node.jobLocation[0] : node.jobLocation) as Record<string, unknown> | undefined;
        const addr = (jobLoc?.address || {}) as Record<string, unknown>;
        const locStr = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(', ');
        const url = String(node.url || '');
        const title = String(node.title || '');
        if (title && url) {
          schemaRows.push({
            title,
            company: String(org.name || 'Confidential'),
            location: locStr || String(node.jobLocationType || 'India'),
            applyUrl: url,
            description: String(node.description || ''),
            postedAtRaw: node.datePosted,
          });
        }
      }
    } catch {
      // Skip malformed JSON-LD blocks
    }
  }
  return schemaRows;
}

export async function fetchSingleCustomFeed(
  feed: CustomFeedSource,
  now = Date.now()
): Promise<{ jobs: JobPosting[]; scamBlocked: number; expiredSkipped: number; error?: string }> {
  if (!isSafePublicUrl(feed.url)) {
    feed.lastError = 'Unsafe or private feed URL rejected';
    return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: feed.lastError };
  }

  try {
    const res = await fetch(feed.url, {
      headers: {
        'User-Agent': 'Pulse36-FeedReader/1.0 (+https://localhost)',
        Accept: 'application/json, application/rss+xml, application/atom+xml, text/xml, text/html;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 401 || res.status === 403) {
      feed.lastError = `Blocked by host gate (HTTP ${res.status}) — no bypass performed`;
      feed.lastCrawledAt = now;
      feed.lastJobCount = 0;
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: feed.lastError };
    }

    if (!res.ok) {
      feed.lastError = `HTTP ${res.status} ${res.statusText}`;
      feed.lastCrawledAt = now;
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: feed.lastError };
    }

    const body = await res.text();
    const lower = body.toLowerCase();
    if (lower.includes('cf-turnstile') || lower.includes('just a moment...') || lower.includes('g-recaptcha')) {
      feed.lastError = 'CAPTCHA / Turnstile challenge detected — stopped safely';
      feed.lastCrawledAt = now;
      feed.lastJobCount = 0;
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: feed.lastError };
    }

    const rawRows = parseCustomFeedContent(body, res.headers.get('content-type') || '');
    const report = importRawCustomRows(
      rawRows,
      {
        defaultPlatform: feed.defaultPlatform,
        onlySettledCompanies: feed.onlySettledCompanies,
      },
      now,
      'feed'
    );

    feed.lastCrawledAt = now;
    feed.lastJobCount = report.acceptedCount;
    feed.lastError = undefined;

    return {
      jobs: report.acceptedJobs,
      scamBlocked: report.scamBlocked,
      expiredSkipped: report.expiredSkipped,
    };
  } catch (err) {
    feed.lastCrawledAt = now;
    feed.lastError = err instanceof Error ? err.message : 'Feed fetch error';
    return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: feed.lastError };
  }
}

async function fetchFromJooble(apiKey: string, now: number): Promise<{ jobs: JobPosting[]; scamBlocked: number; expiredSkipped: number }> {
  const cities = ['Bengaluru', 'Pune', 'Hyderabad', 'Delhi', 'Mumbai'];
  const allRows: RawCustomJobRow[] = [];

  for (const city of cities) {
    try {
      const res = await fetch(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: 'software developer engineer analyst product',
          location: `${city}, India`,
          page: '1',
          searchMode: 1,
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        jobs?: Array<{
          title?: string;
          company?: string;
          location?: string;
          link?: string;
          snippet?: string;
          salary?: string;
          updated?: string;
          type?: string;
        }>;
      };
      for (const j of data.jobs || []) {
        if (!j.title || !j.link) continue;
        allRows.push({
          title: j.title,
          company: j.company || 'Confidential',
          location: j.location || city,
          applyUrl: j.link,
          description: j.snippet || '',
          salary: j.salary || undefined,
          postedAtRaw: j.updated,
          employmentType: j.type || undefined,
          platformHint: j.link,
        });
      }
    } catch {
      // Continue across cities cleanly
    }
  }

  const report = importRawCustomRows(allRows, { onlySettledCompanies: true }, now, 'feed');
  return {
    jobs: report.acceptedJobs,
    scamBlocked: report.scamBlocked,
    expiredSkipped: report.expiredSkipped,
  };
}

async function fetchFromCareerjet(affid: string, now: number): Promise<{ jobs: JobPosting[]; scamBlocked: number; expiredSkipped: number }> {
  const cities = ['Bengaluru', 'Pune', 'Hyderabad', 'Delhi', 'Mumbai'];
  const allRows: RawCustomJobRow[] = [];

  for (const city of cities) {
    try {
      const url = new URL('https://search.api.careerjet.net/v4/query');
      url.searchParams.set('locale_code', 'en_IN');
      url.searchParams.set('keywords', 'software engineer developer analyst product');
      url.searchParams.set('location', city);
      url.searchParams.set('sort', 'date');
      url.searchParams.set('pagesize', '40');
      url.searchParams.set('affid', affid);
      url.searchParams.set('user_ip', '127.0.0.1');
      url.searchParams.set('user_agent', 'Pulse36-Engine/1.0');

      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(9000) });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        jobs?: Array<{
          title?: string;
          company?: string;
          locations?: string;
          url?: string;
          description?: string;
          salary?: string;
          date?: string;
          site?: string;
        }>;
      };

      for (const j of data.jobs || []) {
        if (!j.title || !j.url) continue;
        allRows.push({
          title: j.title,
          company: j.company || 'Confidential',
          location: j.locations || city,
          applyUrl: j.url,
          description: j.description || '',
          salary: j.salary || undefined,
          postedAtRaw: j.date,
          platformHint: `${j.site || ''} ${j.url}`,
        });
      }
    } catch {
      // Continue across cities cleanly
    }
  }

  const report = importRawCustomRows(allRows, { onlySettledCompanies: true }, now, 'feed');
  return {
    jobs: report.acceptedJobs,
    scamBlocked: report.scamBlocked,
    expiredSkipped: report.expiredSkipped,
  };
}

export async function runCustomEngines(now = Date.now()): Promise<{
  jobs: JobPosting[];
  scamBlocked: number;
  expiredSkipped: number;
}> {
  const jobs: JobPosting[] = [];
  let scamBlocked = 0;
  let expiredSkipped = 0;

  if (customFeeds.length > 0) {
    const feedResults = await Promise.all(customFeeds.map((f) => fetchSingleCustomFeed(f, now)));
    for (const r of feedResults) {
      jobs.push(...r.jobs);
      scamBlocked += r.scamBlocked;
      expiredSkipped += r.expiredSkipped;
    }
  }

  const { joobleApiKey, careerjetAffId } = getActivePartnerKeys();
  const partnerTasks: Array<Promise<{ jobs: JobPosting[]; scamBlocked: number; expiredSkipped: number }>> = [];
  if (joobleApiKey) partnerTasks.push(fetchFromJooble(joobleApiKey, now));
  if (careerjetAffId) partnerTasks.push(fetchFromCareerjet(careerjetAffId, now));

  if (partnerTasks.length > 0) {
    const partnerResults = await Promise.all(partnerTasks);
    for (const r of partnerResults) {
      jobs.push(...r.jobs);
      scamBlocked += r.scamBlocked;
      expiredSkipped += r.expiredSkipped;
    }
  }

  return { jobs, scamBlocked, expiredSkipped };
}
