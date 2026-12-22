import { matchIndianCity } from '../cities.ts';
import { matchSettledCompany } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { JobPosting } from '../types.ts';
import { stripHtml } from './atsFeeds.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderResult } from './types.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SHINE_FEEDS: Array<{ url: string; canonicalCity: string }> = [
  { url: 'https://www.shine.com/job-search/it-software-jobs?sort=1', canonicalCity: 'Remote (India)' },
  { url: 'https://www.shine.com/job-search/jobs?sort=1', canonicalCity: 'Remote (India)' },
  { url: 'https://www.shine.com/job-search/jobs-in-pune?sort=1', canonicalCity: 'Pune' },
  { url: 'https://www.shine.com/job-search/jobs-in-delhi?sort=1', canonicalCity: 'Delhi NCR' },
  { url: 'https://www.shine.com/job-search/jobs-in-hyderabad?sort=1', canonicalCity: 'Hyderabad' },
  { url: 'https://www.shine.com/job-search/jobs-in-lucknow?sort=1', canonicalCity: 'Lucknow' },
  { url: 'https://www.shine.com/job-search/jobs-in-bengaluru?sort=1', canonicalCity: 'Bengaluru' },
  { url: 'https://www.shine.com/job-search/jobs-in-mumbai?sort=1', canonicalCity: 'Mumbai' },
  { url: 'https://www.shine.com/job-search/jobs-in-chennai?sort=1', canonicalCity: 'Chennai' },
];

const LINKEDIN_CITIES: Array<{ slug: string; canonicalCity: string }> = [
  { slug: 'bengaluru-india', canonicalCity: 'Bengaluru' },
  { slug: 'pune', canonicalCity: 'Pune' },
  { slug: 'delhi-india', canonicalCity: 'Delhi NCR' },
  { slug: 'hyderabad-india', canonicalCity: 'Hyderabad' },
  { slug: 'mumbai-india', canonicalCity: 'Mumbai' },
  { slug: 'chennai-india', canonicalCity: 'Chennai' },
  { slug: 'lucknow-india', canonicalCity: 'Lucknow' },
];

function parseRelativeTimeMs(text: string, now: number): number | null {
  const lower = (text || '').toLowerCase().trim();
  if (!lower) return null;
  if (lower.includes('just now') || lower.includes('today')) {
    return now - 30 * 60 * 1000;
  }
  const minM = lower.match(/(\d+)\s*(?:minute|min)s?\s*ago/);
  if (minM) return now - Number(minM[1]) * 60 * 1000;

  const hrM = lower.match(/(\d+)\s*(?:hour|hr)s?\s*ago/);
  if (hrM) {
    const hrs = Number(hrM[1]);
    return hrs <= 36 ? now - hrs * 3600 * 1000 : null;
  }
  const dayM = lower.match(/(\d+)\s*days?\s*ago/);
  if (dayM) {
    const days = Number(dayM[1]);
    return days <= 1 ? now - 24 * 3600 * 1000 : null;
  }
  return null;
}

async function fetchShineDetail(url: string): Promise<{ postedAt?: number; description?: string; location?: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const ldBlocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const block of ldBlocks) {
      if (!block.includes('JobPosting')) continue;
      const inner = block.replace(/^<script[^>]*>|<\/script>$/gi, '');
      try {
        const parsed = JSON.parse(inner) as {
          datePosted?: string;
          description?: string;
          jobLocation?: { address?: { addressLocality?: string } } | Array<{ address?: { addressLocality?: string } }>;
        };
        const postedAt = parsed.datePosted ? Date.parse(parsed.datePosted) : undefined;
        const description = parsed.description ? stripHtml(parsed.description) : undefined;
        const locObj = Array.isArray(parsed.jobLocation) ? parsed.jobLocation[0] : parsed.jobLocation;
        return {
          postedAt: postedAt && Number.isFinite(postedAt) ? postedAt : undefined,
          description,
          location: locObj?.address?.addressLocality,
        };
      } catch {
        // try next ld+json block
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchShineJobs(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  interface Candidate {
    url: string;
    title: string;
    company: string;
    city: string;
    postedAt: number;
    settled: NonNullable<ReturnType<typeof matchSettledCompany>>;
  }

  const candidates: Candidate[] = [];
  const seenUrls = new Set<string>();

  await Promise.all(
    SHINE_FEEDS.map(async ({ url: feedUrl, canonicalCity }) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await fetch(feedUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0' },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const html = await res.text();

        // Split around each result card anchor
        const cardRegex = /<span class="result-card_posted__[^"]*">([^<]+)<\/span>[\s\S]{0,600}?<a[^>]+href="(\/jobs\/[^"]+)"[^>]+aria-label="([^"]+)"/gi;
        let match: RegExpExecArray | null;
        while ((match = cardRegex.exec(html)) !== null) {
          const postedStr = stripHtml(match[1]);
          const relPath = match[2].split('?')[0];
          const ariaLabel = stripHtml(match[3]);

          const postedAt = parseRelativeTimeMs(postedStr, now);
          if (!postedAt || now - postedAt > THIRTY_SIX_HOURS_MS) {
            expiredSkipped += 1;
            continue;
          }

          const atIdx = ariaLabel.lastIndexOf(' at ');
          if (atIdx <= 0) continue;
          const title = ariaLabel.slice(0, atIdx).trim();
          const company = ariaLabel.slice(atIdx + 4).trim();

          const settled = matchSettledCompany(company);
          if (!settled) continue;

          const url = `https://www.shine.com${relPath}`;
          if (seenUrls.has(url)) continue;
          seenUrls.add(url);

          candidates.push({
            url,
            title,
            company: settled.name,
            city: canonicalCity,
            postedAt,
            settled,
          });
        }
      } catch {
        // Non-fatal
      } finally {
        clearTimeout(timer);
      }
    })
  );

  // Fetch full JD & exact ISO datePosted for settled-company candidates (batches of 4)
  const batchSize = 4;
  for (let i = 0; i < Math.min(candidates.length, 24); i += batchSize) {
    const chunk = candidates.slice(i, i + batchSize);
    const details = await Promise.all(chunk.map((c) => fetchShineDetail(c.url)));

    for (let j = 0; j < chunk.length; j += 1) {
      const c = chunk[j];
      const det = details[j];
      const postedAt = det?.postedAt || c.postedAt;
      if (now - postedAt > THIRTY_SIX_HOURS_MS) {
        expiredSkipped += 1;
        continue;
      }

      const description =
        det?.description && det.description.length >= 80
          ? det.description
          : `${c.title} at ${c.company} in ${c.city}. Live job posting on Shine.com. Click Apply to view full requirements and submit your application directly.`;

      const authenticity = verifyJobAuthenticity({
        title: c.title,
        company: c.company,
        description,
        applyUrl: c.url,
        platform: 'Shine',
        companyDomain: c.settled.domain,
      });

      if (!authenticity.verified) {
        scamBlocked += 1;
        continue;
      }

      const resolvedCity = (det?.location && matchIndianCity(det.location)) || c.city;
      jobs.push({
        id: `shine:${c.url}`,
        title: c.title,
        company: c.company,
        companyDomain: c.settled.domain,
        companyCategory: c.settled.category,
        careerPageUrl: c.settled.careerUrl,
        city: resolvedCity,
        rawLocation: det?.location || `${c.city}, India`,
        department: classifyDepartment(c.title, description),
        platform: 'Shine',
        applyUrl: c.url,
        description,
        employmentType: 'Full-time',
        postedAt,
        expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
        sourceKind: 'live-api',
        authenticity,
        skills: extractSkillsFromText(`${c.title}\n${description}`),
      });
    }
  }

  return { jobs, expiredSkipped, scamBlocked };
}

async function fetchLinkedInDetail(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/class="show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    return m ? stripHtml(m[1]) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let linkedInCityOffset = 0;

async function fetchLinkedInJobs(now: number): Promise<ProviderResult> {
  const jobs: JobPosting[] = [];
  let expiredSkipped = 0;
  let scamBlocked = 0;

  const candidates: Array<{
    title: string;
    company: string;
    city: string;
    rawLocation: string;
    postedAt: number;
    applyUrl: string;
    settled: NonNullable<ReturnType<typeof matchSettledCompany>>;
  }> = [];
  const seenUrls = new Set<string>();

  const offset = linkedInCityOffset % LINKEDIN_CITIES.length;
  linkedInCityOffset += 2;
  const rotatedCities = [...LINKEDIN_CITIES.slice(offset), ...LINKEDIN_CITIES.slice(0, offset)];
  // National India feed runs first every cycle (60 multi-city cards in 1 request), followed by rotated city pages
  const orderedCities = [{ slug: 'india', canonicalCity: 'Remote (India)' }, ...rotatedCities];

  // Polite sequential crawl with 2s spacing & city rotation across hourly cycles
  for (let idx = 0; idx < orderedCities.length; idx += 1) {
    if (idx > 0) await sleep(2000);
    const { slug, canonicalCity } = orderedCities[idx];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);

    try {
      const res = await fetch(`https://www.linkedin.com/jobs/jobs-in-${slug}?f_TPR=r129600`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0' },
        signal: controller.signal,
      });
      if (res.status === 429) {
        clearTimeout(timer);
        break;
      }
      if (!res.ok) continue;
      const html = await res.text();

      const titles = [...html.matchAll(/class="base-search-card__title"[^>]*>([\s\S]*?)<\/h3>/gi)].map((m) => stripHtml(m[1]));
      const companies = [...html.matchAll(/class="base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/gi)].map((m) => stripHtml(m[1]));
      const locs = [...html.matchAll(/class="job-search-card__location"[^>]*>([\s\S]*?)<\/span>/gi)].map((m) => stripHtml(m[1]));
      const times = [...html.matchAll(/<time[^>]+datetime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/gi)];
      const links = [...html.matchAll(/href="(https:\/\/in\.linkedin\.com\/jobs\/view\/[^"?]+)/gi)].map((m) => m[1]);

      const count = Math.min(titles.length, companies.length, links.length);
      for (let i = 0; i < count; i += 1) {
        const title = titles[i];
        const company = companies[i];
        const applyUrl = links[i];
        const rawLoc = locs[i] || `${canonicalCity}, India`;

        const settled = matchSettledCompany(company);
        if (!settled) continue;
        if (seenUrls.has(applyUrl)) continue;

        const timeLabel = times[i] ? stripHtml(times[i][2]) : '';
        const dateIso = times[i]?.[1];
        const postedAt =
          parseRelativeTimeMs(timeLabel, now) ||
          (dateIso && Number.isFinite(Date.parse(dateIso)) ? Date.parse(dateIso) : null);

        if (!postedAt || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const matchedCity = matchIndianCity(rawLoc) || canonicalCity;
        seenUrls.add(applyUrl);

        candidates.push({
          title,
          company: settled.name,
          city: matchedCity,
          rawLocation: rawLoc,
          postedAt,
          applyUrl,
          settled,
        });
      }
    } catch {
      // Non-fatal
    } finally {
      clearTimeout(timer);
    }
  }

  // Fetch up to 8 full JDs politely (1.2s spacing)
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    let rawDesc: string | null = null;
    if (i < 8) {
      if (i > 0) await sleep(1200);
      rawDesc = await fetchLinkedInDetail(c.applyUrl);
    }

    const description =
      rawDesc && rawDesc.length >= 80
        ? rawDesc
        : `${c.title} at ${c.company} (${c.rawLocation}). Official LinkedIn job posting opened within the last 36 hours. Click Apply to view full qualifications and submit your application directly on LinkedIn.`;

    const authenticity = verifyJobAuthenticity({
      title: c.title,
      company: c.company,
      description,
      applyUrl: c.applyUrl,
      platform: 'LinkedIn',
      companyDomain: c.settled.domain,
    });

    if (!authenticity.verified) {
      scamBlocked += 1;
      continue;
    }

    jobs.push({
      id: `li:${c.applyUrl}`,
      title: c.title,
      company: c.company,
      companyDomain: c.settled.domain,
      companyCategory: c.settled.category,
      careerPageUrl: c.settled.careerUrl,
      city: c.city,
      rawLocation: c.rawLocation,
      department: classifyDepartment(c.title, description),
      platform: 'LinkedIn',
      applyUrl: c.applyUrl,
      description,
      employmentType: 'Full-time',
      postedAt: c.postedAt,
      expiresAt: c.postedAt + THIRTY_SIX_HOURS_MS,
      sourceKind: 'live-api',
      authenticity,
      skills: extractSkillsFromText(`${c.title}\n${description}`),
    });
  }

  return { jobs, expiredSkipped, scamBlocked };
}

export async function fetchFromIndianJobPortals(now: number): Promise<ProviderResult> {
  const [shineRes, liRes] = await Promise.all([fetchShineJobs(now), fetchLinkedInJobs(now)]);
  return {
    jobs: [...shineRes.jobs, ...liRes.jobs],
    expiredSkipped: shineRes.expiredSkipped + liRes.expiredSkipped,
    scamBlocked: shineRes.scamBlocked + liRes.scamBlocked,
  };
}
