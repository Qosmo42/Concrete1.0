import express from 'express';
import { INDIAN_CITIES } from './cities.ts';
import { COMPANY_REGISTRY, getLiveAtsRegistry } from './companyRegistry.ts';
import { getCustomEngineStats } from './customEngine.ts';
import { DEPARTMENTS } from './departments.ts';
import { buildSourceStatusList, queryFreshJobs } from './jobService.ts';
import type { RuntimeApiKeys } from './providers/types.ts';
import type { CompanyCategory, DepartmentId, JobPlatform } from './types.ts';

const PLATFORM_SLUG_MAP: Record<string, JobPlatform> = {
  linkedin: 'LinkedIn',
  naukri: 'Naukri',
  glassdoor: 'Glassdoor',
  indeed: 'Indeed',
  shine: 'Shine',
  'direct-ats': 'Direct ATS',
  'y-combinator': 'Y Combinator',
  yc: 'Y Combinator',
  remoteok: 'RemoteOK',
  weworkremotely: 'WeWorkRemotely',
  remotive: 'Remotive',
  himalayas: 'Himalayas',
  jobicy: 'Jobicy',
  arbeitnow: 'Arbeitnow',
  'custom-feed': 'Custom Feed',
};

export function createOpenApiRouter(getActiveKeys: () => RuntimeApiKeys) {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    try {
      const keys = getActiveKeys();
      const snap = await queryFreshJobs({
        city: 'All India',
        department: 'all',
        platform: 'all',
        companyCategory: 'all',
        includeRemote: true,
        query: '',
        sortMode: 'oldest',
        keys,
      });

      res.json({
        service: 'pulse36-open-api',
        tagline: 'Pulse36 — Just better search',
        license: 'MIT',
        version: '1.0.0',
        status: 'ok',
        windowHours: 36,
        crawlIntervalMinutes: snap.crawler.intervalMinutes,
        totalLiveJobs: snap.jobs.length,
        companiesTracked: COMPANY_REGISTRY.length,
        liveAtsPortals: getLiveAtsRegistry().length,
        backupProviders: {
          serpApiConfigured: Boolean(keys.serpApiKey?.trim()),
          jSearchRapidApiConfigured: Boolean(keys.rapidApiKey?.trim()),
          adzunaConfigured: Boolean(keys.adzunaAppId?.trim() && keys.adzunaAppKey?.trim()),
          joobleConfigured: getCustomEngineStats().partnerApis.joobleConfigured,
          careerjetConfigured: getCustomEngineStats().partnerApis.careerjetConfigured,
        },
        generatedAt: new Date(snap.now).toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Health check failed' });
    }
  });

  router.get('/jobs', async (req, res) => {
    try {
      const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : 'All India';
      const department = (typeof req.query.department === 'string' ? req.query.department : 'all') as DepartmentId;
      const rawPlatform = typeof req.query.platform === 'string' ? req.query.platform.trim() : 'all';
      const resolvedPlatform =
        rawPlatform.toLowerCase() === 'all'
          ? 'all'
          : PLATFORM_SLUG_MAP[rawPlatform.toLowerCase()] || (rawPlatform as JobPlatform);
      const companyCategory = (
        typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'all'
      ) as 'all' | CompanyCategory;
      const includeRemote = req.query.remote !== 'false';
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const sortMode = req.query.sort === 'latest' ? 'latest' : 'oldest';
      const limit = Math.max(1, Math.min(250, Number(req.query.limit) || 100));

      const data = await queryFreshJobs({
        city,
        department,
        platform: resolvedPlatform,
        companyCategory,
        includeRemote,
        query,
        sortMode,
        keys: getActiveKeys(),
      });

      const countsByPlatform: Record<string, number> = {};
      for (const j of data.jobs) {
        countsByPlatform[j.platform] = (countsByPlatform[j.platform] || 0) + 1;
      }

      res.json({
        openSourceLicense: 'MIT',
        windowHours: 36,
        city: data.city,
        department: data.department,
        platform: resolvedPlatform,
        sort: sortMode,
        total: data.jobs.length,
        count: Math.min(limit, data.jobs.length),
        countsByPlatform,
        crawler: data.crawler,
        jobs: data.jobs.slice(0, limit),
        generatedAt: new Date(data.now).toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Jobs query failed' });
    }
  });

  router.get('/jobs/platform/:platform', async (req, res) => {
    try {
      const slug = (req.params.platform || '').toLowerCase().trim();
      const resolved = PLATFORM_SLUG_MAP[slug];
      if (!resolved) {
        res.status(400).json({
          error: `Unknown platform slug '${req.params.platform}'. Valid slugs: ${Object.keys(PLATFORM_SLUG_MAP).join(', ')}`,
        });
        return;
      }

      const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : 'All India';
      const limit = Math.max(1, Math.min(250, Number(req.query.limit) || 100));
      const sortMode = req.query.sort === 'latest' ? 'latest' : 'oldest';

      const data = await queryFreshJobs({
        city,
        department: 'all',
        platform: resolved,
        companyCategory: 'all',
        includeRemote: true,
        query: typeof req.query.q === 'string' ? req.query.q : '',
        sortMode,
        keys: getActiveKeys(),
      });

      res.json({
        openSourceLicense: 'MIT',
        platform: resolved,
        windowHours: 36,
        city: data.city,
        total: data.jobs.length,
        count: Math.min(limit, data.jobs.length),
        jobs: data.jobs.slice(0, limit),
        generatedAt: new Date(data.now).toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Platform jobs query failed' });
    }
  });

  router.get('/engines', async (_req, res) => {
    try {
      const keys = getActiveKeys();
      const [sources, allData] = await Promise.all([
        buildSourceStatusList(keys),
        queryFreshJobs({
          city: 'All India',
          department: 'all',
          platform: 'all',
          companyCategory: 'all',
          includeRemote: true,
          query: '',
          sortMode: 'oldest',
          keys,
        }),
      ]);

      const countsByPlatform: Record<string, number> = {};
      for (const j of allData.jobs) {
        countsByPlatform[j.platform] = (countsByPlatform[j.platform] || 0) + 1;
      }

      res.json({
        openSourceLicense: 'MIT',
        totalActiveJobs: allData.jobs.length,
        countsByPlatform,
        sources,
        customStats: getCustomEngineStats(),
        crawler: allData.crawler,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Engines summary failed' });
    }
  });

  router.get('/companies', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'all';
    const atsOnly = req.query.ats === 'true';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const items = COMPANY_REGISTRY.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (atsOnly && !c.liveFeedSupported) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.domain.toLowerCase().includes(q)) return false;
      return true;
    });

    res.json({
      total: items.length,
      liveAtsFeeds: items.filter((c) => c.liveFeedSupported).length,
      companies: items,
    });
  });

  router.get('/cities', (_req, res) => {
    res.json({
      total: INDIAN_CITIES.length,
      departmentsTotal: DEPARTMENTS.length,
      cities: INDIAN_CITIES,
      departments: DEPARTMENTS,
    });
  });

  router.get('/openapi.json', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host') || '127.0.0.1:3001'}`;
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'Pulse36 Open-Source Indian Jobs API',
        version: '1.0.0',
        description:
          'MIT-licensed open-source REST API for Pulse36 — aggregates <36h verified jobs across LinkedIn India, Shine.com, 227+ direct ATS career portals, open remote feeds, and optional SerpApi/JSearch Naukri & Glassdoor backup bridges.',
        license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      },
      servers: [{ url: `${baseUrl}/api/v1` }],
      paths: {
        '/health': { get: { summary: 'API health, backup status & crawler metrics' } },
        '/jobs': {
          get: {
            summary: 'Query live <36h verified jobs across India',
            parameters: [
              { name: 'city', in: 'query', schema: { type: 'string', default: 'All India' } },
              { name: 'department', in: 'query', schema: { type: 'string', default: 'all' } },
              { name: 'platform', in: 'query', schema: { type: 'string', default: 'all' } },
              { name: 'category', in: 'query', schema: { type: 'string', enum: ['all', 'product', 'service', 'startup'] } },
              { name: 'q', in: 'query', schema: { type: 'string' } },
              { name: 'sort', in: 'query', schema: { type: 'string', enum: ['oldest', 'latest'] } },
              { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 } },
            ],
          },
        },
        '/jobs/platform/{platform}': {
          get: {
            summary: 'Fetch <36h jobs filtered to a specific platform slug (linkedin, naukri, glassdoor, indeed, shine, direct-ats, etc.)',
            parameters: [{ name: 'platform', in: 'path', required: true, schema: { type: 'string' } }],
          },
        },
        '/engines': { get: { summary: 'Real-time engine states & counts by platform' } },
        '/companies': { get: { summary: '808 curated Product, Service & Startup company career directory' } },
        '/cities': { get: { summary: 'Supported Indian cities and departments' } },
      },
    });
  });

  return router;
}
