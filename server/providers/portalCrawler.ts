import { matchIndianCity } from '../cities.ts';
import { matchSettledCompany } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { JobPosting } from '../types.ts';
import { stripHtml } from './atsFeeds.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderResult } from './types.ts';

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

async function fetchYCombinatorJobs(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/jobstories.json', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!idsRes.ok) return { jobs, expiredSkipped, scamBlocked };

    const ids = ((await idsRes.json()) as number[]).slice(0, 35);
    const items = await Promise.all(
      ids.map(async (id) => {
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), 4000);
        try {
          const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { signal: c.signal });
          return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
        } catch {
          return null;
        } finally {
          clearTimeout(t);
        }
      })
    );

    for (const item of items) {
      if (!item || !item.title || !item.url) continue;
      const postedAt = Number(item.time || 0) * 1000;
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const rawTitle = String(item.title).trim();
      const applyUrl = String(item.url).trim();
      const text = stripHtml(String(item.text || rawTitle));
      const companyMatch = rawTitle.match(/^(.+?)\s*\(YC\s+[WSFP]\d+\)/i);
      const company = companyMatch ? companyMatch[1].trim() : rawTitle.split(/\s+is\s+hiring/i)[0].trim();

      const city = inferCityForIndiaOrGlobal(`${rawTitle} ${text}`, /\b(remote|india|anywhere)\b/i.test(`${rawTitle} ${text}`));
      if (!city) continue;

      const settled = matchSettledCompany(company);
      const authenticity = verifyJobAuthenticity({
        title: rawTitle,
        company,
        description: text.length >= 80 ? text : `${rawTitle}. Y Combinator startup job posting.`,
        applyUrl,
        platform: 'Y Combinator',
        companyDomain: settled?.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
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
        description: text.length >= 80 ? text : `${rawTitle}. Y Combinator backed startup opening.`,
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

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchRemoteOK(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://remoteok.com/api', {
      headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { jobs, expiredSkipped, scamBlocked };
    const rows = ((await res.json()) as Array<Record<string, unknown>>).slice(1);

    for (const item of rows) {
      const postedAt = Number(item.epoch || 0) * 1000;
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const company = String(item.company || '').trim();
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const loc = String(item.location || '').trim();
      const city = inferCityForIndiaOrGlobal(loc, true);
      if (!city) continue;

      const title = stripHtml(String(item.position || '').trim());
      const description = stripHtml(String(item.description || `${title} at ${settled.name}`)).trim();
      const applyUrl = String(item.url || item.apply_url || '').trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform: 'RemoteOK',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      const minSal = Number(item.salary_min || 0);
      const maxSal = Number(item.salary_max || 0);
      const salary = minSal > 0 && maxSal > 0 ? `USD ${minSal.toLocaleString()}–${maxSal.toLocaleString()}` : undefined;

      jobs.push({
        id: `rok:${String(item.id || applyUrl)}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city,
        rawLocation: loc || 'Remote · Worldwide',
        department: classifyDepartment(title, description),
        platform: 'RemoteOK',
        applyUrl,
        description,
        salary,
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
  } finally {
    clearTimeout(timer);
  }

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchWeWorkRemotely(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://weworkremotely.com/remote-jobs.rss', {
      headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { jobs, expiredSkipped, scamBlocked };
    const xml = await res.text();

    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const pickTag = (block: string, tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
    };

    for (const block of itemMatches) {
      const pubStr = pickTag(block, 'pubDate');
      const postedAt = Date.parse(pubStr);
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const rawTitle = stripHtml(pickTag(block, 'title'));
      const colonIdx = rawTitle.indexOf(':');
      const company = colonIdx > 0 ? rawTitle.slice(0, colonIdx).trim() : '';
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const region = pickTag(block, 'region');
      const city = inferCityForIndiaOrGlobal(region, true);
      if (!city) continue;

      const title = colonIdx > 0 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;
      const link = pickTag(block, 'link').split('?')[0].trim();
      const description = stripHtml(pickTag(block, 'description') || `${title} at ${settled.name}`).trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl: link,
        platform: 'WeWorkRemotely',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      jobs.push({
        id: `wwr:${link}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city,
        rawLocation: region || 'Remote · Anywhere',
        department: classifyDepartment(title, description),
        platform: 'WeWorkRemotely',
        applyUrl: link,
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
  } finally {
    clearTimeout(timer);
  }

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchRemotive(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://remotive.com/api/remote-jobs?limit=80', {
      headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { jobs, expiredSkipped, scamBlocked };
    const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };

    for (const item of data.jobs || []) {
      const postedAt = Date.parse(String(item.publication_date || ''));
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const company = String(item.company_name || '').trim();
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const loc = String(item.candidate_required_location || '');
      const city = inferCityForIndiaOrGlobal(loc, true);
      if (!city) continue;

      const title = stripHtml(String(item.title || '').trim());
      const description = stripHtml(String(item.description || `${title} at ${settled.name}`)).trim();
      const applyUrl = String(item.url || '').trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform: 'Remotive',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      jobs.push({
        id: `remotive:${String(item.id || applyUrl)}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city,
        rawLocation: loc || 'Remote · India / Global',
        department: classifyDepartment(title, description, String(item.category || '')),
        platform: 'Remotive',
        applyUrl,
        description,
        salary: item.salary ? String(item.salary) : undefined,
        employmentType: String(item.job_type || 'Full-time'),
        postedAt,
        expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
        sourceKind: 'live-api',
        authenticity,
        skills: extractSkillsFromText(`${title}\n${description}`),
      });
    }
  } catch {
    // Non-fatal
  } finally {
    clearTimeout(timer);
  }

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchHimalayas(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  try {
    const offsets = [0, 20, 40, 60, 80];
    const pages = await Promise.all(
      offsets.map(async (offset) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        try {
          const res = await fetch(`https://himalayas.app/jobs/api?limit=20&offset=${offset}`, {
            headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
            signal: controller.signal,
          });
          if (!res.ok) return [];
          const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
          return Array.isArray(data.jobs) ? data.jobs : [];
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      })
    );

    for (const item of pages.flat()) {
      const pubSec = Number(item.pubDate || 0);
      const postedAt = pubSec > 0 ? pubSec * 1000 : NaN;
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const company = String(item.companyName || '').trim();
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const locs = Array.isArray(item.locationRestrictions)
        ? item.locationRestrictions.map((x) => String(x))
        : [];
      const city = inferCityForIndiaOrGlobal(locs.join(', '), true);
      if (!city) continue;

      const title = stripHtml(String(item.title || '').trim());
      const description = stripHtml(String(item.description || item.excerpt || `${title} at ${settled.name}`)).trim();
      const applyUrl = String(item.guid || item.applicationLink || '').split('?')[0].trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform: 'Himalayas',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      const minSal = Number(item.minSalary || 0);
      const maxSal = Number(item.maxSalary || 0);
      const curr = String(item.currency || 'USD');
      const salary = minSal > 0 && maxSal > 0 ? `${curr} ${minSal.toLocaleString()}–${maxSal.toLocaleString()}` : undefined;

      jobs.push({
        id: `himalayas:${String(item.companySlug || company)}:${applyUrl}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city,
        rawLocation: locs.length > 0 ? locs.join(', ') : 'Remote · India / Worldwide',
        department: classifyDepartment(title, description),
        platform: 'Himalayas',
        applyUrl,
        description,
        salary,
        employmentType: String(item.employmentType || 'Full-time'),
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

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchJobicy(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  try {
    const geos = ['india', 'anywhere', 'apac'];
    const batches = await Promise.all(
      geos.map(async (geo) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        try {
          const res = await fetch(`https://jobicy.com/api/v2/remote-jobs?count=50&geo=${geo}`, {
            headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
            signal: controller.signal,
          });
          if (!res.ok) return [];
          const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
          return Array.isArray(data.jobs) ? data.jobs : [];
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      })
    );

    for (const item of batches.flat()) {
      const postedAt = Date.parse(String(item.pubDate || ''));
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const company = String(item.companyName || '').trim();
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const jobGeo = String(item.jobGeo || '');
      const title = stripHtml(String(item.jobTitle || '').trim());
      if (/\bto be based in\b/i.test(title) && !/\bindia\b/i.test(title)) {
        continue;
      }
      const city = inferCityForIndiaOrGlobal(jobGeo, true);
      if (!city) continue;

      const description = stripHtml(String(item.jobDescription || item.jobExcerpt || `${title} at ${settled.name}`)).trim();
      const applyUrl = String(item.url || '').trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform: 'Jobicy',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      const minSal = Number(item.salaryMin || 0);
      const maxSal = Number(item.salaryMax || 0);
      const curr = String(item.salaryCurrency || 'USD');
      const salary = minSal > 0 && maxSal > 0 ? `${curr} ${minSal.toLocaleString()}–${maxSal.toLocaleString()}` : undefined;

      jobs.push({
        id: `jobicy:${String(item.id || applyUrl)}`,
        title,
        company: settled.name,
        companyDomain: settled.domain,
        companyCategory: settled.category,
        careerPageUrl: settled.careerUrl,
        city,
        rawLocation: jobGeo || 'Remote (India)',
        department: classifyDepartment(title, description),
        platform: 'Jobicy',
        applyUrl,
        description,
        salary,
        employmentType: Array.isArray(item.jobType) ? String(item.jobType[0] || 'Full-time') : 'Full-time',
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

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchArbeitnow(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      headers: { 'User-Agent': 'Pulse36-Crawler/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { jobs, expiredSkipped, scamBlocked };
    const data = (await res.json()) as { data?: Array<Record<string, unknown>> };

    for (const item of data.data || []) {
      const postedAt = Number(item.created_at || 0) * 1000;
      if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const company = String(item.company_name || '').trim();
      const settled = matchSettledCompany(company);
      if (!settled) continue; // Only settled & popular companies

      const loc = String(item.location || '');
      const isRemote = Boolean(item.remote);
      const city = matchIndianCity(loc) || (isRemote && /\b(india|remote|worldwide|anywhere)\b/i.test(loc) ? 'Remote (India)' : null);
      if (!city) continue;

      const title = stripHtml(String(item.title || '').trim());
      const description = stripHtml(String(item.description || `${title} at ${settled.name}`)).trim();
      const applyUrl = String(item.url || '').trim();

      const authenticity = verifyJobAuthenticity({
        title,
        company: settled.name,
        description,
        applyUrl,
        platform: 'Arbeitnow',
        companyDomain: settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      jobs.push({
        id: `an:${String(item.slug || applyUrl)}`,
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
  } finally {
    clearTimeout(timer);
  }

  return { jobs, expiredSkipped, scamBlocked };
}

export async function fetchAllOpenPortals(now: number): Promise<ProviderResult> {
  const results = await Promise.all([
    fetchYCombinatorJobs(now),
    fetchRemoteOK(now),
    fetchWeWorkRemotely(now),
    fetchRemotive(now),
    fetchHimalayas(now),
    fetchJobicy(now),
    fetchArbeitnow(now),
  ]);

  return {
    jobs: results.flatMap((r) => r.jobs),
    expiredSkipped: results.reduce((acc, r) => acc + r.expiredSkipped, 0),
    scamBlocked: results.reduce((acc, r) => acc + r.scamBlocked, 0),
  };
}
