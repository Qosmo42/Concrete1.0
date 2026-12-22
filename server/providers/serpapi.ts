import { getQueryCityName, matchIndianCity } from '../cities.ts';
import { matchSettledCompany } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { checkUrlStructure } from '../linkScanner.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { JobPlatform, JobPosting } from '../types.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderFetchParams, type ProviderResult } from './types.ts';

function parseRelativePostedTime(text: string | undefined, now: number): number | null {
  if (!text) return null;
  const lower = text.toLowerCase().trim();
  if (lower.includes('just posted') || lower.includes('today')) {
    return now - 20 * 60 * 1000;
  }
  if (lower.includes('1 day ago') || lower.includes('yesterday')) {
    return now - 26 * 60 * 60 * 1000;
  }
  const minMatch = lower.match(/(\d+)\s*(?:minute|min)s?\s*ago/);
  if (minMatch) {
    return now - Number(minMatch[1]) * 60 * 1000;
  }
  const hrMatch = lower.match(/(\d+)\s*(?:hour|hr)s?\s*ago/);
  if (hrMatch) {
    const hours = Number(hrMatch[1]);
    if (hours > 36) return null;
    return now - hours * 60 * 60 * 1000;
  }
  return null;
}

function normalizePlatform(label: string | undefined, url = ''): JobPlatform {
  const lower = `${label || ''} ${url}`.toLowerCase();
  if (lower.includes('naukri')) return 'Naukri';
  if (lower.includes('glassdoor')) return 'Glassdoor';
  if (lower.includes('indeed')) return 'Indeed';
  if (lower.includes('linkedin')) return 'LinkedIn';
  if (lower.includes('shine')) return 'Shine';
  return 'Direct ATS';
}

function selectBestApplyOption(
  via: string | undefined,
  options: Array<{ title?: string; link?: string }> | undefined
): { applyUrl: string; platform: JobPlatform } {
  const list = (options || []).filter((o) => o.link && checkUrlStructure(o.link.trim()).isDirectPost);
  const preferredOrder: JobPlatform[] = ['Naukri', 'Glassdoor', 'Indeed', 'LinkedIn', 'Shine'];

  for (const target of preferredOrder) {
    const hit = list.find((o) => normalizePlatform(o.title, o.link) === target);
    if (hit?.link) {
      return { applyUrl: hit.link.trim(), platform: target };
    }
  }

  if (list[0]?.link) {
    return {
      applyUrl: list[0].link.trim(),
      platform: normalizePlatform(via || list[0].title, list[0].link),
    };
  }

  const rawFirst = options?.[0]?.link?.trim() || '';
  return {
    applyUrl: rawFirst,
    platform: normalizePlatform(via || options?.[0]?.title, rawFirst),
  };
}

export async function fetchFromSerpApi(
  params: ProviderFetchParams,
  apiKey: string
): Promise<ProviderResult> {
  const cityQuery = getQueryCityName(params.city);
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_jobs');
  url.searchParams.set('q', params.query?.trim() || 'software engineer');
  url.searchParams.set('location', `${cityQuery}, India`);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('gl', 'in');
  url.searchParams.set('chips', 'date_posted:3days');
  url.searchParams.set('api_key', apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: `SerpApi HTTP ${res.status}` };
    }
    const payload = (await res.json()) as {
      jobs_results?: Array<{
        job_id?: string;
        title?: string;
        company_name?: string;
        location?: string;
        via?: string;
        description?: string;
        detected_extensions?: { posted_at?: string; schedule_type?: string; salary?: string };
        apply_options?: Array<{ title?: string; link?: string }>;
      }>;
    };

    const rows = Array.isArray(payload.jobs_results) ? payload.jobs_results : [];
    const jobs: JobPosting[] = [];
    let scamBlocked = 0;
    let expiredSkipped = 0;

    for (const row of rows) {
      const postedAt = parseRelativePostedTime(row.detected_extensions?.posted_at, params.now);
      if (!postedAt || params.now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const title = (row.title || '').trim();
      const rawCompany = (row.company_name || '').trim();
      const settled = matchSettledCompany(rawCompany);
      if (!settled) continue;

      const description = (row.description || '').trim();
      const { applyUrl, platform } = selectBestApplyOption(row.via, row.apply_options);
      const rawLocation = (row.location || `${params.city}, India`).trim();
      const fallbackCity = params.city === 'India' || params.city === 'All India' ? 'Remote (India)' : params.city;
      const matchedCity = matchIndianCity(rawLocation) || fallbackCity;

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform,
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      jobs.push({
        id: `serpapi:${row.job_id || `${settled.name}-${title}-${postedAt}`}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city: matchedCity,
        rawLocation,
        department: classifyDepartment(title, description),
        platform,
        applyUrl,
        description,
        salary: row.detected_extensions?.salary,
        employmentType: row.detected_extensions?.schedule_type || 'Full-time',
        postedAt,
        expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
        sourceKind: 'live-api',
        authenticity,
        skills: extractSkillsFromText(`${title}\n${description}`),
      });
    }

    return { jobs, scamBlocked, expiredSkipped };
  } catch (err) {
    return {
      jobs: [],
      scamBlocked: 0,
      expiredSkipped: 0,
      error: err instanceof Error ? err.message : 'SerpApi fetch failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
