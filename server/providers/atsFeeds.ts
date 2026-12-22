import { matchIndianCity } from '../cities.ts';
import { getLiveAtsRegistry } from '../companyRegistry.ts';
import { classifyDepartment, extractSkillsFromText } from '../departments.ts';
import { verifyJobAuthenticity } from '../scamGuard.ts';
import type { CompanyDirectoryItem, JobPosting } from '../types.ts';
import { THIRTY_SIX_HOURS_MS, type ProviderResult } from './types.ts';

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&quot;|&rdquo;|&ldquo;/g, '"')
    .replace(/&ndash;|&mdash;/g, '–')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

export function stripHtml(html: string): string {
  const decoded = decodeEntities(decodeEntities(html));
  return decoded
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>\s*(?:<p[^>]*>)?/gi, '\n• ')
    .replace(/<\/(?:p|li|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/([•\-\*])\s*\n+\s*/g, '• ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseWorkdayPostedOn(postedOn: string | undefined, now: number): number | null {
  if (!postedOn) return null;
  const lower = postedOn.toLowerCase().trim();
  if (lower.includes('posted today') || lower === 'today') {
    return now - 4 * 60 * 60 * 1000;
  }
  if (lower.includes('posted yesterday') || lower === 'yesterday') {
    return now - 26 * 60 * 60 * 1000;
  }
  return null; // Anything "Posted 2 Days Ago" or older is >36h
}

export async function fetchSingleCareerBoard(
  board: CompanyDirectoryItem,
  now: number
): Promise<ProviderResult> {
  if (!board.atsProvider) {
    return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    if (board.atsProvider === 'greenhouse' && board.atsSlug) {
      const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board.atsSlug}/jobs?content=true`, {
        signal: controller.signal,
      });
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const data = (await res.json()) as {
        jobs?: Array<{
          id: number;
          title?: string;
          absolute_url?: string;
          updated_at?: string;
          location?: { name?: string };
          departments?: Array<{ name?: string }>;
          content?: string;
        }>;
      };

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of data.jobs || []) {
        const rawLoc = item.location?.name || '';
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = Date.parse(item.updated_at || '');
        if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.title || '').trim();
        const description = stripHtml(item.content || `${title} at ${board.name} (${rawLoc}).`);
        const applyUrl = (item.absolute_url || '').trim();

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `gh:${board.atsSlug}:${item.id}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description, item.departments?.[0]?.name || ''),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    if (board.atsProvider === 'lever' && board.atsSlug) {
      const res = await fetch(`https://api.lever.co/v0/postings/${board.atsSlug}?mode=json`, {
        signal: controller.signal,
      });
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const rows = (await res.json()) as Array<{
        id: string;
        text?: string;
        hostedUrl?: string;
        createdAt?: number;
        descriptionPlain?: string;
        categories?: { location?: string; department?: string; commitment?: string };
      }>;

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of Array.isArray(rows) ? rows : []) {
        const rawLoc = item.categories?.location || '';
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = Number(item.createdAt || 0);
        if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.text || '').trim();
        const description = (item.descriptionPlain || `${title} at ${board.name} (${rawLoc}).`).trim();
        const applyUrl = (item.hostedUrl || '').trim();

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `lever:${board.atsSlug}:${item.id}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description, item.categories?.department || ''),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: item.categories?.commitment || 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    if (board.atsProvider === 'ashby' && board.atsSlug) {
      const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${board.atsSlug}`, {
        signal: controller.signal,
      });
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const data = (await res.json()) as {
        jobs?: Array<{
          id: string;
          title?: string;
          location?: string;
          department?: string;
          employmentType?: string;
          publishedAt?: string;
          jobUrl?: string;
          descriptionPlain?: string;
        }>;
      };

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of data.jobs || []) {
        const rawLoc = item.location || '';
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = Date.parse(item.publishedAt || '');
        if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.title || '').trim();
        const description = (item.descriptionPlain || `${title} at ${board.name} (${rawLoc}).`).trim();
        const applyUrl = (item.jobUrl || '').trim();

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `ashby:${board.atsSlug}:${item.id}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description, item.department || ''),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: item.employmentType || 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    if (board.atsProvider === 'smartrecruiters' && board.atsSlug) {
      const res = await fetch(
        `https://api.smartrecruiters.com/v1/companies/${board.atsSlug}/postings?country=in&limit=50`,
        { signal: controller.signal }
      );
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const data = (await res.json()) as {
        content?: Array<{
          id: string;
          name?: string;
          releasedDate?: string;
          department?: { label?: string };
          typeOfEmployment?: { label?: string };
          location?: { city?: string; region?: string; country?: string };
        }>;
      };

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of data.content || []) {
        const rawLoc = [item.location?.city, item.location?.region, item.location?.country || 'India']
          .filter(Boolean)
          .join(', ');
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = Date.parse(item.releasedDate || '');
        if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.name || '').trim();
        const applyUrl = `https://jobs.smartrecruiters.com/${board.atsSlug}/${item.id}`;
        const description = `${title} at ${board.name} in ${rawLoc}. Direct career portal opening (${item.department?.label || board.category} role). Click Apply to open the exact job post and submit your application.`;

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `sr:${board.atsSlug}:${item.id}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description, item.department?.label || ''),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: item.typeOfEmployment?.label || 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    if (board.atsProvider === 'workable' && board.atsSlug) {
      const res = await fetch(
        `https://apply.workable.com/api/v1/widget/accounts/${board.atsSlug}`,
        { signal: controller.signal }
      );
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const data = (await res.json()) as {
        jobs?: Array<{
          shortcode?: string;
          title?: string;
          department?: string;
          url?: string;
          published_on?: string;
          city?: string;
          state?: string;
          country?: string;
          employment_type?: string;
        }>;
      };

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of data.jobs || []) {
        const rawLoc = [item.city, item.state, item.country].filter(Boolean).join(', ');
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = Date.parse(item.published_on || '');
        if (!Number.isFinite(postedAt) || now - postedAt > THIRTY_SIX_HOURS_MS) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.title || '').trim();
        const applyUrl = (item.url || '').trim();
        const description = `${title} at ${board.name} in ${rawLoc}. Direct Workable career portal job posting (${item.department || board.category}). Click Apply to open the requisition and apply directly.`;

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `wk:${board.atsSlug}:${item.shortcode || applyUrl}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description, item.department || ''),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: item.employment_type || 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    if (board.atsProvider === 'workday' && board.workdayConfig) {
      const { host, tenant, site } = board.workdayConfig;
      const res = await fetch(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: 'India' }),
        signal: controller.signal,
      });
      if (!res.ok) return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
      const data = (await res.json()) as {
        jobPostings?: Array<{
          title?: string;
          locationsText?: string;
          postedOn?: string;
          externalPath?: string;
        }>;
      };

      const jobs: JobPosting[] = [];
      let expiredSkipped = 0;
      let scamBlocked = 0;

      for (const item of data.jobPostings || []) {
        const rawLoc = item.locationsText || 'India';
        const city = matchIndianCity(rawLoc);
        if (!city) continue;

        const postedAt = parseWorkdayPostedOn(item.postedOn, now);
        if (!postedAt) {
          expiredSkipped += 1;
          continue;
        }

        const title = (item.title || '').trim();
        const ext = (item.externalPath || '').trim();
        if (!ext) continue;
        const applyUrl = `https://${host}/en-US/${site}${ext}`;
        const description = `${title} at ${board.name} (${rawLoc}). Direct Workday career portal job post (${item.postedOn}). Click Apply to open the exact job requisition on ${board.name}'s official career site.`;

        const authenticity = verifyJobAuthenticity({
          title,
          company: board.name,
          description,
          applyUrl,
          platform: 'Direct ATS',
          companyDomain: board.domain,
        });

        if (!authenticity.verified) {
          scamBlocked += 1;
          continue;
        }

        jobs.push({
          id: `wd:${tenant}:${ext}`,
          title,
          company: board.name,
          companyDomain: board.domain,
          companyCategory: board.category,
          careerPageUrl: board.careerUrl,
          city,
          rawLocation: rawLoc,
          department: classifyDepartment(title, description),
          platform: 'Direct ATS',
          applyUrl,
          description,
          employmentType: 'Full-time',
          postedAt,
          expiresAt: postedAt + THIRTY_SIX_HOURS_MS,
          sourceKind: 'live-ats',
          authenticity,
          skills: extractSkillsFromText(`${title}\n${description}`),
        });
      }
      return { jobs, scamBlocked, expiredSkipped };
    }

    return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
  } catch {
    return { jobs: [], scamBlocked: 0, expiredSkipped: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllPublicAtsOnce(now: number): Promise<ProviderResult> {
  // Poll non-Workday boards in batches, plus 2 Workday tenants gently to avoid rate limits
  const all = getLiveAtsRegistry();
  const nonWorkday = all.filter((b) => b.atsProvider !== 'workday');
  const workday = all.filter((b) => b.atsProvider === 'workday').slice(0, 2);

  const results: ProviderResult[] = [];
  const batchSize = 14;
  for (let i = 0; i < nonWorkday.length; i += batchSize) {
    const chunk = nonWorkday.slice(i, i + batchSize);
    results.push(...(await Promise.all(chunk.map((b) => fetchSingleCareerBoard(b, now)))));
  }
  for (const wd of workday) {
    results.push(await fetchSingleCareerBoard(wd, now));
  }

  return {
    jobs: results.flatMap((r) => r.jobs),
    scamBlocked: results.reduce((acc, r) => acc + r.scamBlocked, 0),
    expiredSkipped: results.reduce((acc, r) => acc + r.expiredSkipped, 0),
  };
}
