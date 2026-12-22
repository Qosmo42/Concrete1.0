import { getQueryCityName, matchIndianCity } from '../cities.ts';
import { matchSettledCompany } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { checkUrlStructure } from '../linkScanner.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { JobPlatform, JobPosting } from '../types.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderFetchParams, type ProviderResult } from './types.ts';

function normalizePlatform(label: string | undefined, url = ''): JobPlatform {
  const lower = `${label || ''} ${url}`.toLowerCase();
  if (lower.includes('naukri')) return 'Naukri';
  if (lower.includes('glassdoor')) return 'Glassdoor';
  if (lower.includes('indeed')) return 'Indeed';
  if (lower.includes('linkedin')) return 'LinkedIn';
  if (lower.includes('shine')) return 'Shine';
  return 'Direct ATS';
}

function selectApplyLink(
  publisher: string | undefined,
  primaryLink: string,
  options: Array<{ publisher?: string; apply_link?: string; is_direct?: boolean }> | undefined
): { applyUrl: string; platform: JobPlatform } {
  const candidates: Array<{ label: string; link: string }> = [];
  if (Array.isArray(options)) {
    for (const o of options) {
      if (o.apply_link && checkUrlStructure(o.apply_link.trim()).isDirectPost) {
        candidates.push({ label: o.publisher || '', link: o.apply_link.trim() });
      }
    }
  }
  if (primaryLink && checkUrlStructure(primaryLink).isDirectPost) {
    candidates.push({ label: publisher || '', link: primaryLink });
  }

  const preferredOrder: JobPlatform[] = ['Naukri', 'Glassdoor', 'Indeed', 'LinkedIn', 'Shine'];
  for (const target of preferredOrder) {
    const hit = candidates.find((c) => normalizePlatform(c.label, c.link) === target);
    if (hit) return { applyUrl: hit.link, platform: target };
  }

  if (candidates[0]) {
    return {
      applyUrl: candidates[0].link,
      platform: normalizePlatform(candidates[0].label || publisher, candidates[0].link),
    };
  }

  return {
    applyUrl: primaryLink,
    platform: normalizePlatform(publisher, primaryLink),
  };
}

export async function fetchFromJSearch(
  params: ProviderFetchParams,
  apiKey: string
): Promise<ProviderResult> {
  const cityQuery = getQueryCityName(params.city);
  const queryText = params.query?.trim()
    ? `${params.query.trim()} in ${cityQuery}, India`
    : `software engineer in ${cityQuery}, India`;

  const url = new URL('https://jsearch.p.rapidapi.com/search-v2');
  url.searchParams.set('query', queryText);
  url.searchParams.set('page', '1');
  url.searchParams.set('num_pages', '1');
  url.searchParams.set('date_posted', '3days');
  url.searchParams.set('country', 'in');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);

  try {
    const res = await fetch(url, {
      headers: {
        'X-RapidAPI-Key': apiKey,
        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: `JSearch HTTP ${res.status}` };
    }
    const payload = (await res.json()) as {
      data?: Array<Record<string, unknown>> | { jobs?: Array<Record<string, unknown>> };
    };
    const rows = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.data?.jobs)
        ? payload.data.jobs
        : [];

    const jobs: JobPosting[] = [];
    let scamBlocked = 0;
    let expiredSkipped = 0;

    for (const row of rows) {
      const tsSec = Number(row.job_posted_at_timestamp || 0);
      const postedAt = tsSec > 0 ? tsSec * 1000 : Date.parse(String(row.job_posted_at_datetime_utc || ''));
      if (!Number.isFinite(postedAt) || params.now - postedAt > THIRTY_SIX_HOURS_MS || postedAt > params.now + 60_000) {
        expiredSkipped += 1;
        continue;
      }

      const title = String(row.job_title || '').trim();
      const rawCompany = String(row.employer_name || '').trim();
      const settled = matchSettledCompany(rawCompany);
      if (!settled) continue;

      const description = String(row.job_description || '').trim();
      const primaryLink = String(row.job_apply_link || row.job_google_link || '').trim();
      const applyOpts = Array.isArray(row.apply_options)
        ? (row.apply_options as Array<{ publisher?: string; apply_link?: string; is_direct?: boolean }>)
        : undefined;
      const { applyUrl, platform } = selectApplyLink(String(row.job_publisher || ''), primaryLink, applyOpts);

      const rawLocation =
        String(row.job_location || '').trim() ||
        [row.job_city, row.job_state, row.job_country].filter(Boolean).join(', ');
      const fallbackCity = params.city === 'India' || params.city === 'All India' ? 'Remote (India)' : params.city;
      const matchedCity =
        matchIndianCity(rawLocation) || (row.job_is_remote === true ? 'Remote (India)' : fallbackCity);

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

      const minSal = row.job_min_salary ? String(row.job_min_salary) : '';
      const maxSal = row.job_max_salary ? String(row.job_max_salary) : '';
      const currency = String(row.job_salary_currency || 'INR');
      const salary = minSal && maxSal ? `${currency} ${minSal}–${maxSal}` : String(row.job_salary_string || '') || undefined;

      jobs.push({
        id: `jsearch:${String(row.job_id || `${settled.name}-${title}-${postedAt}`)}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city: matchedCity,
        rawLocation: rawLocation || `${matchedCity}, India`,
        department: classifyDepartment(title, description),
        platform,
        applyUrl,
        description,
        salary,
        employmentType: String(row.job_employment_type || 'Full-time'),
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
      error: err instanceof Error ? err.message : 'JSearch fetch failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
