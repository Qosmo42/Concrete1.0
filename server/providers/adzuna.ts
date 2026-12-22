import { getQueryCityName, matchIndianCity } from '../cities.ts';
import { classifyCompanyCategory } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { JobPosting } from '../types.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderFetchParams, type ProviderResult } from './types.ts';

export async function fetchFromAdzuna(
  params: ProviderFetchParams,
  appId: string,
  appKey: string
): Promise<ProviderResult> {
  const cityQuery = getQueryCityName(params.city);
  const url = new URL('https://api.adzuna.com/v1/api/jobs/in/search/1');
  url.searchParams.set('app_id', appId);
  url.searchParams.set('app_key', appKey);
  url.searchParams.set('results_per_page', '30');
  url.searchParams.set('max_days_old', '2');
  url.searchParams.set('where', cityQuery);
  if (params.query?.trim()) {
    url.searchParams.set('what', params.query.trim());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return { jobs: [], scamBlocked: 0, expiredSkipped: 0, error: `Adzuna HTTP ${res.status}` };
    }
    const payload = (await res.json()) as {
      results?: Array<{
        id?: string | number;
        title?: string;
        company?: { display_name?: string };
        location?: { display_name?: string };
        category?: { label?: string };
        created?: string;
        description?: string;
        redirect_url?: string;
        salary_min?: number;
        salary_max?: number;
        contract_time?: string;
      }>;
    };

    const rows = Array.isArray(payload.results) ? payload.results : [];
    const jobs: JobPosting[] = [];
    let scamBlocked = 0;
    let expiredSkipped = 0;

    for (const row of rows) {
      const postedAt = Date.parse(row.created || '');
      if (!Number.isFinite(postedAt) || params.now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const title = (row.title || '').replace(/<\/?[^>]+(>|$)/g, '').trim();
      const company = (row.company?.display_name || '').trim();
      const description = (row.description || '').replace(/<\/?[^>]+(>|$)/g, '').trim();
      const applyUrl = (row.redirect_url || '').trim();
      const rawLocation = (row.location?.display_name || `${params.city}, India`).trim();
      const matchedCity = matchIndianCity(rawLocation) || params.city;

      const authenticity = verifyJobAuthenticity({
        title,
        company,
        description,
        applyUrl,
        platform: 'Direct ATS',
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      const salary =
        row.salary_min && row.salary_max
          ? `₹${Math.round(row.salary_min).toLocaleString('en-IN')}–₹${Math.round(row.salary_max).toLocaleString('en-IN')}`
          : undefined;

      jobs.push({
        id: `adzuna:${String(row.id || `${company}-${title}-${postedAt}`)}`,
        title,
        company,
        companyCategory: classifyCompanyCategory(company),
        city: matchedCity,
        rawLocation,
        department: classifyDepartment(title, description, row.category?.label),
        platform: 'Direct ATS',
        applyUrl,
        description,
        salary,
        employmentType: row.contract_time === 'full_time' ? 'Full-time' : 'Full-time',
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
      error: err instanceof Error ? err.message : 'Adzuna fetch failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
