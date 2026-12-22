import { findNearestIndianCity, INDIAN_CITIES, matchIndianCity } from '../../server/cities.ts';
import { COMPANY_REGISTRY, getLiveAtsRegistry, matchSettledCompany } from '../../server/companyRegistry.ts';
import { classifyDepartment, DEPARTMENTS, extractSkillsFromText } from '../../server/departments.ts';
import { buildJdSummary } from '../../server/jdSummarizer.ts';
import { canonicalizeApplyUrl, checkUrlStructure } from '../../server/linkScanner.ts';
import { fetchSingleCareerBoard, stripHtml } from '../../server/providers/atsFeeds.ts';
import { THIRTY_SIX_HOURS_MS, TTL_HOURS } from '../../server/providers/types.ts';
import { analyzeResumeText, scoreJobAgainstResume } from '../../server/resumeMatcher.ts';
import { verifyJobAuthenticity } from '../../server/scamGuard.ts';
import type { JobPosting } from '../../server/types.ts';
import type {
  CompanyCategory,
  DepartmentId,
  JobPlatform,
  JobsResponse,
  RankedJob,
  ResumeProfile,
  SourceStatus,
} from '../types';

const CRAWL_INTERVAL_MS = 4 * 60 * 60 * 1000;
const clientStore = new Map<string, JobPosting>();

let clientCrawlPromise: Promise<void> | null = null;
let clientInitialized = false;
let clientCycleCount = 0;
let clientLastCrawlAt = 0;
let clientNextCrawlAt = Date.now() + CRAWL_INTERVAL_MS;
let clientExpiredPurged = 0;
let clientScamBlocked = 0;
let clientDuplicatesRemoved = 0;

export function isStaticHostResponse(res: Response): boolean {
  if (res.status === 404 || res.status === 405) return true;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return !ct.includes('application/json');
}

function inferCityForIndiaOrGlobal(rawLoc: string, allowGlobalRemote = true): string | null {
  const exact = matchIndianCity(rawLoc);
  if (exact) return exact;
  if (!allowGlobalRemote) return null;

  const lower = (rawLoc || '').toLowerCase();
  if (!lower || /\b(india|worldwide|anywhere|global|apac|asia|remote)\b/i.test(lower)) {
    if (
      /\b(usa|united states|us only|canada|uk|united kingdom|europe|eu only|germany|australia|latam|emea|amer|singapore|japan)\b/i.test(lower) &&
      !/\b(india|worldwide|anywhere)\b/i.test(lower)
    ) {
      return null;
    }
    return 'Remote (India)';
  }
  return null;
}

function ingestIntoClientStore(candidates: JobPosting[], now: number): void {
  const seenUrls = new Set<string>();
  const sigMap = new Map<string, string>();
  for (const [id, j] of clientStore.entries()) {
    seenUrls.add(canonicalizeApplyUrl(j.applyUrl));
    const sig = `${j.company.toLowerCase().replace(/[^a-z0-9]/g, '')}::${j.title.toLowerCase().replace(/[^a-z0-9]/g, '')}::${j.city.toLowerCase()}`;
    sigMap.set(sig, id);
  }

  for (const job of candidates) {
    const lockedExpiresAt = Math.min(job.expiresAt, job.postedAt + THIRTY_SIX_HOURS_MS);
    if (now >= lockedExpiresAt || now - job.postedAt > THIRTY_SIX_HOURS_MS) {
      clientExpiredPurged += 1;
      continue;
    }
    job.expiresAt = lockedExpiresAt;

    if (!checkUrlStructure(job.applyUrl).isDirectPost) {
      clientScamBlocked += 1;
      continue;
    }

    const existing = clientStore.get(job.id);
    if (existing) {
      const earliest = Math.min(existing.postedAt, job.postedAt);
      const lockedExp = earliest + THIRTY_SIX_HOURS_MS;
      if (now >= lockedExp) {
        clientStore.delete(job.id);
        clientExpiredPurged += 1;
      } else {
        existing.postedAt = earliest;
        existing.expiresAt = lockedExp;
      }
      continue;
    }

    const canonUrl = canonicalizeApplyUrl(job.applyUrl);
    const sig = `${job.company.toLowerCase().replace(/[^a-z0-9]/g, '')}::${job.title.toLowerCase().replace(/[^a-z0-9]/g, '')}::${job.city.toLowerCase()}`;
    if (seenUrls.has(canonUrl) || (sigMap.has(sig) && sigMap.get(sig) !== job.id)) {
      clientDuplicatesRemoved += 1;
      continue;
    }

    seenUrls.add(canonUrl);
    sigMap.set(sig, job.id);
    clientStore.set(job.id, job);
  }
}

function purgeClientExpired(now: number): void {
  for (const [id, job] of clientStore.entries()) {
    if (now >= job.expiresAt || now - job.postedAt > THIRTY_SIX_HOURS_MS) {
      clientStore.delete(id);
      clientExpiredPurged += 1;
    }
  }
}

async function fetchCorsPortalWave(now: number): Promise<void> {
  const jobs: JobPosting[] = [];

  const tasks: Array<Promise<void>> = [
    // Y Combinator / HackerNews Job Stories
    (async () => {
      try {
        const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/jobstories.json', {
          signal: AbortSignal.timeout(5000),
        });
        if (!idsRes.ok) return;
        const ids = ((await idsRes.json()) as number[]).slice(0, 30);
        const items = await Promise.all(
          ids.map(async (id) => {
            try {
              const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
                signal: AbortSignal.timeout(4000),
              });
              return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
            } catch {
              return null;
            }
          })
        );
        for (const item of items) {
          if (!item || !item.title || !item.url) continue;
          const postedAt = Number(item.time || 0) * 1000;
          if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
            clientExpiredPurged += 1;
            continue;
          }
          const rawTitle = String(item.title).trim();
          const applyUrl = String(item.url).trim();
          const text = stripHtml(String(item.text || rawTitle));
          const cm = rawTitle.match(/^(.+?)\s*\(YC\s+[WSFP]\d+\)/i);
          const company = cm ? cm[1].trim() : rawTitle.split(/\s+is\s+hiring/i)[0].trim();
          const city = inferCityForIndiaOrGlobal(`${rawTitle} ${text}`, /\b(remote|india|anywhere)\b/i.test(`${rawTitle} ${text}`));
          if (!city) continue;
          const settled = matchSettledCompany(company);
          const description = text.length >= 80 ? text : `${rawTitle}. Y Combinator backed startup opening.`;
          const authenticity = verifyJobAuthenticity({
            title: rawTitle,
            company,
            description,
            applyUrl,
            platform: 'Y Combinator',
            companyDomain: settled?.domain,
          });
          if (!authenticity.verified) {
            clientScamBlocked += 1;
            continue;
          }
          jobs.push({
            id: `yc:${String(item.id)}`,
            title: rawTitle,
            company,
            companyDomain: settled?.domain,
            companyCategory: 'startup',
            city,
            rawLocation: city === 'Remote (India)' ? 'Remote · YC Startup' : city,
            department: classifyDepartment(rawTitle, text),
            platform: 'Y Combinator',
            applyUrl,
            description,
            employmentType: 'Full-time',
            postedAt,
            expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
            sourceKind: 'live-api',
            authenticity,
            skills: extractSkillsFromText(`${rawTitle}\n${text}`),
          });
        }
      } catch {
        // Non-fatal
      }
    })(),

    // Arbeitnow
    (async () => {
      try {
        const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          data?: Array<{ slug?: string; company_name?: string; title?: string; description?: string; remote?: boolean; url?: string; location?: string; created_at?: number }>;
        };
        for (const item of (data.data || []).slice(0, 60)) {
          const postedAt = Number(item.created_at || 0) * 1000;
          if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
            clientExpiredPurged += 1;
            continue;
          }
          const rawCompany = (item.company_name || '').trim();
          const settled = matchSettledCompany(rawCompany);
          if (!settled) continue;
          const loc = item.location || (item.remote ? 'Remote' : '');
          const city = inferCityForIndiaOrGlobal(loc, Boolean(item.remote));
          if (!city) continue;
          const title = (item.title || '').trim();
          const applyUrl = (item.url || '').trim();
          const description = stripHtml(item.description || '');
          const authenticity = verifyJobAuthenticity({ title, company: settled.name, description, applyUrl, platform: 'Arbeitnow', companyDomain: settled.domain });
          if (!authenticity.verified) {
            clientScamBlocked += 1;
            continue;
          }
          jobs.push({
            id: `ab:${item.slug || applyUrl}`,
            title,
            company: settled.name,
            companyDomain: settled.domain,
            companyCategory: settled.category,
            careerPageUrl: settled.careerUrl,
            city,
            rawLocation: loc || 'Remote',
            department: classifyDepartment(title, description),
            platform: 'Arbeitnow',
            applyUrl,
            description,
            employmentType: 'Full-time',
            postedAt,
            expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
            sourceKind: 'live-api',
            authenticity,
            skills: extractSkillsFromText(`${title}\n${description}`),
          });
        }
      } catch {
        // Non-fatal
      }
    })(),

    // Jobicy
    (async () => {
      try {
        const res = await fetch('https://jobicy.com/api/v2/remote-jobs?count=50', {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          jobs?: Array<{ id: number | string; url?: string; jobTitle?: string; companyName?: string; jobGeo?: string; jobDescription?: string; pubDate?: string }>;
        };
        for (const item of data.jobs || []) {
          const postedAt = Date.parse(item.pubDate || '');
          if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
            clientExpiredPurged += 1;
            continue;
          }
          const rawCompany = (item.companyName || '').trim();
          const settled = matchSettledCompany(rawCompany);
          if (!settled) continue;
          const city = inferCityForIndiaOrGlobal(item.jobGeo || 'Worldwide', true);
          if (!city) continue;
          const title = (item.jobTitle || '').trim();
          const applyUrl = (item.url || '').trim();
          const description = stripHtml(item.jobDescription || '');
          const authenticity = verifyJobAuthenticity({ title, company: settled.name, description, applyUrl, platform: 'Jobicy', companyDomain: settled.domain });
          if (!authenticity.verified) {
            clientScamBlocked += 1;
            continue;
          }
          jobs.push({
            id: `jb:${item.id}`,
            title,
            company: settled.name,
            companyDomain: settled.domain,
            companyCategory: settled.category,
            careerPageUrl: settled.careerUrl,
            city,
            rawLocation: item.jobGeo || 'Remote',
            department: classifyDepartment(title, description),
            platform: 'Jobicy',
            applyUrl,
            description,
            employmentType: 'Full-time',
            postedAt,
            expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
            sourceKind: 'live-api',
            authenticity,
            skills: extractSkillsFromText(`${title}\n${description}`),
          });
        }
      } catch {
        // Non-fatal
      }
    })(),

    // Remotive
    (async () => {
      try {
        const res = await fetch('https://remotive.com/api/remote-jobs?limit=60', {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          jobs?: Array<{ id: number; url?: string; title?: string; company_name?: string; publication_date?: string; candidate_required_location?: string; description?: string }>;
        };
        for (const item of data.jobs || []) {
          const postedAt = Date.parse(item.publication_date || '');
          if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
            clientExpiredPurged += 1;
            continue;
          }
          const rawCompany = (item.company_name || '').trim();
          const settled = matchSettledCompany(rawCompany);
          if (!settled) continue;
          const city = inferCityForIndiaOrGlobal(item.candidate_required_location || 'Anywhere', true);
          if (!city) continue;
          const title = (item.title || '').trim();
          const applyUrl = (item.url || '').trim();
          const description = stripHtml(item.description || '');
          const authenticity = verifyJobAuthenticity({ title, company: settled.name, description, applyUrl, platform: 'Remotive', companyDomain: settled.domain });
          if (!authenticity.verified) {
            clientScamBlocked += 1;
            continue;
          }
          jobs.push({
            id: `rm:${item.id}`,
            title,
            company: settled.name,
            companyDomain: settled.domain,
            companyCategory: settled.category,
            careerPageUrl: settled.careerUrl,
            city,
            rawLocation: item.candidate_required_location || 'Remote',
            department: classifyDepartment(title, description),
            platform: 'Remotive',
            applyUrl,
            description,
            employmentType: 'Full-time',
            postedAt,
            expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
            sourceKind: 'live-api',
            authenticity,
            skills: extractSkillsFromText(`${title}\n${description}`),
          });
        }
      } catch {
        // Non-fatal
      }
    })(),

    // RemoteOK
    (async () => {
      try {
        const res = await fetch('https://remoteok.com/api', { signal: AbortSignal.timeout(6000) });
        if (!res.ok) return;
        const raw = (await res.json()) as Array<{ id?: string; date?: string; company?: string; position?: string; location?: string; description?: string; apply_url?: string; url?: string }>;
        for (const item of (Array.isArray(raw) ? raw : []).slice(1, 60)) {
          const postedAt = Date.parse(item.date || '');
          if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
            clientExpiredPurged += 1;
            continue;
          }
          const settled = matchSettledCompany((item.company || '').trim());
          if (!settled) continue;
          const city = inferCityForIndiaOrGlobal(item.location || 'Worldwide', true);
          if (!city) continue;
          const title = (item.position || '').trim();
          const applyUrl = (item.apply_url || item.url || '').trim();
          const description = stripHtml(item.description || '');
          const authenticity = verifyJobAuthenticity({ title, company: settled.name, description, applyUrl, platform: 'RemoteOK', companyDomain: settled.domain });
          if (!authenticity.verified) {
            clientScamBlocked += 1;
            continue;
          }
          jobs.push({
            id: `rok:${item.id || applyUrl}`,
            title,
            company: settled.name,
            companyDomain: settled.domain,
            companyCategory: settled.category,
            careerPageUrl: settled.careerUrl,
            city,
            rawLocation: item.location || 'Remote',
            department: classifyDepartment(title, description),
            platform: 'RemoteOK',
            applyUrl,
            description,
            employmentType: 'Full-time',
            postedAt,
            expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
            sourceKind: 'live-api',
            authenticity,
            skills: extractSkillsFromText(`${title}\n${description}`),
          });
        }
      } catch {
        // Non-fatal
      }
    })(),
  ];

  await Promise.all(tasks);
  if (jobs.length > 0) ingestIntoClientStore(jobs, now);
}

async function runClientFallbackCrawl(): Promise<void> {
  if (clientCrawlPromise) return clientCrawlPromise;

  clientCrawlPromise = (async () => {
    const now = Date.now();
    try {
      purgeClientExpired(now);
      const boards = getLiveAtsRegistry().filter((b) => b.atsProvider && b.atsProvider !== 'workday');
      const portalPromise = fetchCorsPortalWave(now);

      const batchSize = 28;
      for (let i = 0; i < boards.length; i += batchSize) {
        const chunk = boards.slice(i, i + batchSize);
        const results = await Promise.all(chunk.map((b) => fetchSingleCareerBoard(b, now)));
        const chunkJobs: JobPosting[] = [];
        for (const r of results) {
          chunkJobs.push(...r.jobs);
          clientScamBlocked += r.scamBlocked;
          clientExpiredPurged += r.expiredSkipped;
        }
        if (chunkJobs.length > 0) ingestIntoClientStore(chunkJobs, now);
      }

      await portalPromise;
      clientLastCrawlAt = now;
      clientNextCrawlAt = now + CRAWL_INTERVAL_MS;
      clientCycleCount += 1;
      clientInitialized = true;
    } finally {
      clientCrawlPromise = null;
    }
  })();

  return clientCrawlPromise;
}

export function getClientFallbackSources(): SourceStatus[] {
  const liveCount = getLiveAtsRegistry().length;
  return [
    {
      id: 'ats-browser-autopilot',
      name: `Browser Autopilot ATS Crawler (${liveCount} Open Company Career Portals)`,
      configured: true,
      kind: 'ats',
      note: 'Greenhouse, Lever, Ashby & SmartRecruiters direct company career portals queried live in-browser every 4 hours',
    },
    {
      id: 'yc-browser-autopilot',
      name: 'Y Combinator Startup Jobs (Autopilot)',
      configured: true,
      kind: 'portal',
      note: 'Live YC startup openings with direct apply links auto-filtered to <=36h',
    },
    {
      id: 'cors-open-portals',
      name: 'RemoteOK · Remotive · Jobicy · Arbeitnow',
      configured: true,
      kind: 'portal',
      note: 'CORS-open job boards filtered strictly to popular & settled companies in our 800+ registry (<=36h)',
    },
  ];
}

export async function queryClientFallbackJobs(input: {
  city: string;
  department: DepartmentId;
  companyCategory: 'all' | CompanyCategory;
  includeRemote?: boolean;
  query: string;
  sortMode: 'oldest' | 'latest';
  resume?: ResumeProfile | null;
}): Promise<JobsResponse> {
  const now = Date.now();
  if (!clientInitialized || now - clientLastCrawlAt >= CRAWL_INTERVAL_MS) {
    const crawl = runClientFallbackCrawl();
    if (clientStore.size === 0) {
      await Promise.race([crawl, new Promise<void>((resolve) => setTimeout(resolve, 2500))]);
    }
  }
  purgeClientExpired(now);

  const includeRemote = input.includeRemote !== false;
  const qLower = input.query.trim().toLowerCase();

  const filtered = Array.from(clientStore.values()).filter((job) => {
    if (now >= job.expiresAt || now - job.postedAt > THIRTY_SIX_HOURS_MS) return false;
    if (input.city !== 'All India') {
      if (input.city === 'Remote (India)') {
        if (job.city !== 'Remote (India)') return false;
      } else if (job.city !== input.city && !(includeRemote && job.city === 'Remote (India)')) {
        return false;
      }
    }
    if (input.department !== 'all' && job.department !== input.department) return false;
    if (input.companyCategory !== 'all' && job.companyCategory !== input.companyCategory) return false;
    if (qLower) {
      const hay = `${job.title} ${job.company} ${job.skills.join(' ')} ${job.description}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (input.city !== 'All India' && input.city !== 'Remote (India)') {
      const aLocal = a.city === input.city ? 0 : 1;
      const bLocal = b.city === input.city ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
    }
    return input.sortMode === 'oldest' ? a.postedAt - b.postedAt : b.postedAt - a.postedAt;
  });

  let ranked: RankedJob[] = sorted.map((job, idx) => {
    const { cleanedDescription, jdSummary } = buildJdSummary(job.title, job.company, job.description, job.skills);
    const enriched: JobPosting = { ...job, description: cleanedDescription, jdSummary };
    if (!input.resume) return { ...enriched, queueIndex: idx + 1 };
    const score = scoreJobAgainstResume(enriched, input.resume);
    return { ...enriched, ...score, queueIndex: idx + 1 };
  });

  if (input.resume) {
    ranked = ranked
      .filter((j) => (j.matchScore || 0) >= 22)
      .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0) || (input.sortMode === 'oldest' ? a.postedAt - b.postedAt : b.postedAt - a.postedAt))
      .map((j, idx) => ({ ...j, queueIndex: idx + 1 }));
  }

  const liveAtsBoards = getLiveAtsRegistry().length;
  return {
    now,
    windowHours: TTL_HOURS,
    city: input.city,
    department: input.department,
    companyCategory: input.companyCategory,
    sortMode: input.sortMode,
    jobs: ranked,
    crawler: {
      intervalMinutes: 240,
      lastCrawlAt: clientLastCrawlAt,
      nextCrawlAt: clientNextCrawlAt,
      cycleCount: clientCycleCount,
      boardsIndexed: liveAtsBoards,
      linksScanned: clientStore.size,
      deadLinksBlocked: 0,
      duplicatesRemoved: clientDuplicatesRemoved,
      isCrawling: clientCrawlPromise !== null,
    },
    stats: {
      totalActive: ranked.length,
      expiredPurged: clientExpiredPurged,
      scamBlocked: clientScamBlocked,
      liveCount: ranked.length,
      liveAtsBoards,
      directoryCount: COMPANY_REGISTRY.length,
    },
    sources: getClientFallbackSources(),
  };
}

export function getClientFallbackMeta() {
  return { cities: INDIAN_CITIES, departments: DEPARTMENTS, windowHours: 36, crawlIntervalMinutes: 240 };
}

export function getClientFallbackCompanies() {
  return COMPANY_REGISTRY;
}

export function locateClientNearestCity(lat: number, lon: number) {
  return findNearestIndianCity(lat, lon);
}

export function parseClientFallbackResumeText(rawText: string, fileName?: string): ResumeProfile | null {
  if (!rawText || rawText.trim().length < 25) return null;
  return analyzeResumeText(rawText, fileName);
}

export function getClientFallbackEngineStats() {
  return {
    customFeedCount: 0,
    customFeeds: [],
    totalCustomImportedAccepted: 0,
    partnerApis: { joobleConfigured: false, careerjetConfigured: false },
    portalAccessReport: [
      {
        portal: 'Open Company ATS Portals (Greenhouse · Lever · Ashby · SmartRecruiters)',
        status: 'live-auto' as const,
        note: 'Active live directly in browser autopilot across 220+ career portals.',
      },
      {
        portal: 'YC · RemoteOK · Remotive · Jobicy · Arbeitnow',
        status: 'live-auto' as const,
        note: 'Polled directly in browser autopilot (settled companies, <=36h).',
      },
      {
        portal: 'Browser-Only Static Mode',
        status: 'live-auto' as const,
        note: 'Runs automatically in-browser with zero setup across 220+ open ATS portals and CORS-open boards.',
      },
    ],
    sources: getClientFallbackSources(),
  };
}

export type { JobPlatform };
