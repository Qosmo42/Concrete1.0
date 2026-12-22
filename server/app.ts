import dotenv from 'dotenv';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { findNearestIndianCity, INDIAN_CITIES } from './cities.ts';
import { COMPANY_REGISTRY } from './companyRegistry.ts';
import {
  configureCrawlerKeyProvider,
  ingestCustomEngineJobs,
  runCrawlCycle,
} from './crawler.ts';
import {
  fetchSingleCustomFeed,
  getCustomEngineStats,
  importBatchJobs,
  registerCustomFeed,
  removeCustomFeed,
  setPartnerEngineKeys,
} from './customEngine.ts';
import { DEPARTMENTS } from './departments.ts';
import { buildSourceStatusList, queryFreshJobs } from './jobService.ts';
import { createOpenApiRouter } from './openApiRouter.ts';
import type { RuntimeApiKeys } from './providers/types.ts';
import { analyzeResumeText, extractResumeText } from './resumeParser.ts';
import type { CompanyCategory, DepartmentId, JobPlatform, ResumeProfile } from './types.ts';

dotenv.config();

const sessionApiKeys: RuntimeApiKeys = {};

export function getActiveKeys(): RuntimeApiKeys {
  return {
    rapidApiKey: sessionApiKeys.rapidApiKey ?? process.env.RAPIDAPI_KEY,
    serpApiKey: sessionApiKeys.serpApiKey ?? process.env.SERPAPI_KEY,
    adzunaAppId: sessionApiKeys.adzunaAppId ?? process.env.ADZUNA_APP_ID,
    adzunaAppKey: sessionApiKeys.adzunaAppKey ?? process.env.ADZUNA_APP_KEY,
  };
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  configureCrawlerKeyProvider(getActiveKeys);
  app.use('/api/v1', createOpenApiRouter(getActiveKeys));

  // Memory-only upload: zero resume files persisted on disk, zero sign-in required
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      cities: INDIAN_CITIES,
      departments: DEPARTMENTS,
      windowHours: 36,
      crawlIntervalMinutes: 240,
    });
  });

  app.get('/api/companies', (_req, res) => {
    res.json({
      companies: COMPANY_REGISTRY,
      summary: {
        total: COMPANY_REGISTRY.length,
        liveAtsFeeds: COMPANY_REGISTRY.filter((c) => c.liveFeedSupported).length,
        product: COMPANY_REGISTRY.filter((c) => c.category === 'product').length,
        service: COMPANY_REGISTRY.filter((c) => c.category === 'service').length,
        startup: COMPANY_REGISTRY.filter((c) => c.category === 'startup').length,
      },
    });
  });

  app.get('/api/locate', (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ error: 'Valid lat and lon coordinates required' });
      return;
    }
    const nearest = findNearestIndianCity(lat, lon);
    res.json({ city: nearest });
  });

  app.post('/api/crawl/now', async (_req, res) => {
    await runCrawlCycle();
    res.json({ ok: true });
  });

  app.post('/api/sources', (req, res) => {
    const body = req.body as RuntimeApiKeys & { joobleApiKey?: string; careerjetAffId?: string };
    if (typeof body.rapidApiKey === 'string') sessionApiKeys.rapidApiKey = body.rapidApiKey.trim();
    if (typeof body.serpApiKey === 'string') sessionApiKeys.serpApiKey = body.serpApiKey.trim();
    if (typeof body.adzunaAppId === 'string') sessionApiKeys.adzunaAppId = body.adzunaAppId.trim();
    if (typeof body.adzunaAppKey === 'string') sessionApiKeys.adzunaAppKey = body.adzunaAppKey.trim();

    const keys = getActiveKeys();
    setPartnerEngineKeys({
      joobleApiKey: body.joobleApiKey,
      careerjetAffId: body.careerjetAffId,
      rapidApiConfigured: Boolean(keys.rapidApiKey?.trim()),
      serpApiConfigured: Boolean(keys.serpApiKey?.trim()),
    });

    const engineStats = getCustomEngineStats();
    if (
      keys.rapidApiKey?.trim() ||
      keys.serpApiKey?.trim() ||
      (keys.adzunaAppId?.trim() && keys.adzunaAppKey?.trim()) ||
      engineStats.partnerApis.joobleConfigured ||
      engineStats.partnerApis.careerjetConfigured
    ) {
      void runCrawlCycle(true);
    }

    res.json({
      ok: true,
      configured: {
        jsearch: Boolean(keys.rapidApiKey?.trim()),
        serpapi: Boolean(keys.serpApiKey?.trim()),
        adzuna: Boolean(keys.adzunaAppId?.trim() && keys.adzunaAppKey?.trim()),
        jooble: engineStats.partnerApis.joobleConfigured,
        careerjet: engineStats.partnerApis.careerjetConfigured,
      },
    });
  });

  app.get('/api/engines/custom', async (_req, res) => {
    const sources = await buildSourceStatusList(getActiveKeys());
    res.json({
      ...getCustomEngineStats(),
      sources,
    });
  });

  app.post('/api/engines/feeds', async (req, res) => {
    const body = (req.body || {}) as {
      url?: string;
      label?: string;
      defaultPlatform?: JobPlatform;
      onlySettledCompanies?: boolean;
    };
    const registered = registerCustomFeed({
      url: body.url || '',
      label: body.label,
      defaultPlatform: body.defaultPlatform,
      onlySettledCompanies: body.onlySettledCompanies,
    });

    if (registered.error || !registered.feed) {
      res.status(400).json({ error: registered.error || 'Invalid feed URL' });
      return;
    }

    const fetched = await fetchSingleCustomFeed(registered.feed, Date.now());
    if (fetched.jobs.length > 0) {
      await ingestCustomEngineJobs(fetched.jobs, Date.now());
    }

    res.json({
      ok: !fetched.error,
      feed: registered.feed,
      importedCount: fetched.jobs.length,
      expiredSkipped: fetched.expiredSkipped,
      scamBlocked: fetched.scamBlocked,
      error: fetched.error,
    });
  });

  app.delete('/api/engines/feeds/:id', (req, res) => {
    const removed = removeCustomFeed(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Feed not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/engines/crawl', async (_req, res) => {
    await runCrawlCycle();
    res.json({
      ok: true,
      stats: getCustomEngineStats(),
    });
  });

  app.post('/api/engines/import', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        payload?: string | unknown[];
        defaultPlatform?: JobPlatform;
        onlySettledCompanies?: boolean;
        defaultCity?: string;
      };
      if (!body.payload || (typeof body.payload === 'string' && !body.payload.trim())) {
        res.status(400).json({ error: 'Paste JSON or CSV job records to import.' });
        return;
      }

      if (typeof body.payload === 'string' && /^https?:\/\/\S+$/i.test(body.payload.trim())) {
        res.status(400).json({
          error:
            'This box accepts CSV/JSON data, not a single webpage link. Add public RSS/JSON feeds above to auto-poll every 4 hours (note: Naukri search pages use private APIs and cannot be crawled directly).',
        });
        return;
      }

      const now = Date.now();
      const report = importBatchJobs(
        body.payload,
        {
          defaultPlatform: body.defaultPlatform,
          onlySettledCompanies: body.onlySettledCompanies,
          defaultCity: body.defaultCity,
        },
        now
      );

      if (report.acceptedJobs.length > 0) {
        await ingestCustomEngineJobs(report.acceptedJobs, now);
      }

      res.json({
        ok: true,
        detectedFormat: report.detectedFormat,
        totalParsed: report.totalParsed,
        acceptedCount: report.acceptedCount,
        expiredSkipped: report.expiredSkipped,
        nonSettledSkipped: report.nonSettledSkipped,
        invalidUrlSkipped: report.invalidUrlSkipped,
        scamBlocked: report.scamBlocked,
        platformCounts: report.platformCounts,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to import custom jobs batch',
      });
    }
  });

  app.post('/api/engines/upload', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a .csv or .json export file.' });
        return;
      }
      const text = req.file.buffer.toString('utf8');
      const onlySettledCompanies = req.body?.onlySettledCompanies !== 'false';
      const defaultPlatform = (req.body?.defaultPlatform as JobPlatform | undefined) || undefined;
      const now = Date.now();
      const report = importBatchJobs(text, { onlySettledCompanies, defaultPlatform }, now);

      if (report.acceptedJobs.length > 0) {
        await ingestCustomEngineJobs(report.acceptedJobs, now);
      }

      res.json({
        ok: true,
        fileName: req.file.originalname,
        detectedFormat: report.detectedFormat,
        totalParsed: report.totalParsed,
        acceptedCount: report.acceptedCount,
        expiredSkipped: report.expiredSkipped,
        nonSettledSkipped: report.nonSettledSkipped,
        invalidUrlSkipped: report.invalidUrlSkipped,
        scamBlocked: report.scamBlocked,
        platformCounts: report.platformCounts,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to process uploaded export file',
      });
    }
  });

  app.post('/api/resume/parse', upload.single('file'), async (req, res) => {
    try {
      let rawText = '';
      let fileName: string | undefined;

      if (req.file) {
        fileName = req.file.originalname;
        rawText = await extractResumeText(req.file.buffer, req.file.originalname, req.file.mimetype);
      } else if (typeof req.body?.text === 'string') {
        rawText = req.body.text;
        fileName = 'Pasted Resume';
      }

      if (!rawText || rawText.trim().length < 25) {
        res.status(400).json({
          error: 'Could not extract enough text from resume. Try a text-based PDF, DOCX, TXT, or paste text directly.',
        });
        return;
      }

      const profile = analyzeResumeText(rawText, fileName);
      res.json({ profile });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to parse resume',
      });
    }
  });

  app.post('/api/jobs', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        city?: string;
        department?: DepartmentId;
        platform?: 'all' | JobPlatform;
        companyCategory?: 'all' | CompanyCategory;
        includeRemote?: boolean;
        query?: string;
        sortMode?: 'oldest' | 'latest';
        resume?: ResumeProfile | null;
      };

      const result = await queryFreshJobs({
        city: body.city || 'All India',
        department: body.department || 'all',
        platform: body.platform || 'all',
        companyCategory: body.companyCategory || 'all',
        includeRemote: body.includeRemote !== false,
        query: body.query || '',
        sortMode: body.sortMode === 'latest' ? 'latest' : 'oldest',
        resume: body.resume || null,
        keys: getActiveKeys(),
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch fresh 36h jobs',
      });
    }
  });

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send('User-agent: *\nAllow: /\nSitemap: /sitemap.xml\n');
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = `${req.protocol}://${req.get('host') || '127.0.0.1:3001'}`;
    const urls = ['', ...INDIAN_CITIES.map((c) => `/?city=${encodeURIComponent(c.name)}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${origin}${u}</loc><changefreq>hourly</changefreq></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  return app;
}
