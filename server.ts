import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const CATEGORY_SLUGS = [
  'ai-video-prompts',
  'ai-photo-prompts',
  'templates',
  'ai-tools',
  'tech',
];

const STATIC_PATHS = [
  { loc: '/', changefreq: 'daily', priority: '1.0' },
  { loc: '/about', changefreq: 'monthly', priority: '0.6' },
  { loc: '/contact', changefreq: 'monthly', priority: '0.6' },
  { loc: '/privacy-policy', changefreq: 'yearly', priority: '0.3' },
  { loc: '/disclaimer', changefreq: 'yearly', priority: '0.3' },
];

const SAMPLE_POST_SLUGS = [
  { slug: 'cinematic-camera-movement-ai-video-prompts', lastmod: '2026-12-18' },
  { slug: 'editorial-studio-lighting-ai-photo-prompts', lastmod: '2026-12-16' },
  { slug: 'clean-vertical-reel-and-thumbnail-templates', lastmod: '2026-12-14' },
  { slug: 'lean-ai-tools-stack-for-solo-editors', lastmod: '2026-12-12' },
  { slug: 'sharp-smartphone-video-settings-and-rig-tips', lastmod: '2026-12-10' },
  { slug: 'budget-desk-audio-and-color-grading-controls', lastmod: '2026-12-08' },
  { slug: 'seamless-ambient-loop-prompts-for-backgrounds', lastmod: '2026-12-06' },
  { slug: 'minimalist-ecommerce-product-photo-prompts', lastmod: '2026-12-04' },
  { slug: 'subtle-film-lut-templates-and-grading-guide', lastmod: '2026-12-02' },
  { slug: 'best-offline-mobile-apps-and-indie-games-for-travel', lastmod: '2026-11-30' },
];

function resolveBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL;
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface PublicFirebaseConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): PublicFirebaseConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as PublicFirebaseConfig;
        if (parsed.projectId && parsed.firestoreDatabaseId) {
          return parsed;
        }
      }
    } catch {
      // Ignore unreadable candidate and continue fallback
    }
  }
  return null;
}

async function fetchPublishedPostsForSitemap(): Promise<{ slug: string; lastmod: string }[]> {
  const cfg = loadFirebaseConfig();
  if (!cfg?.projectId || !cfg?.firestoreDatabaseId) {
    return SAMPLE_POST_SLUGS;
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'posts' }],
          select: {
            fields: [{ fieldPath: 'slug' }, { fieldPath: 'publishedAt' }],
          },
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 200,
        },
      }),
    });
    if (!resp.ok) return SAMPLE_POST_SLUGS;
    const rows = (await resp.json()) as Array<{
      document?: {
        fields?: {
          slug?: { stringValue?: string };
          publishedAt?: { stringValue?: string };
        };
      };
    }>;
    const items: { slug: string; lastmod: string }[] = [];
    const today = new Date().toISOString().slice(0, 10);
    for (const row of rows) {
      const slug = row.document?.fields?.slug?.stringValue;
      const lastmod = row.document?.fields?.publishedAt?.stringValue || today;
      if (slug && /^[a-z0-9-]+$/.test(slug)) {
        items.push({ slug, lastmod: lastmod.slice(0, 10) });
      }
    }
    return items.length > 0 ? items : SAMPLE_POST_SLUGS;
  } catch {
    return SAMPLE_POST_SLUGS;
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Baseline security headers (avoid X-Frame-Options to remain iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Prem Editor', env: isProduction ? 'production' : 'development' });
  });

  // Return JSON 404 for unknown API endpoints instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolveBaseUrl(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        '',
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = resolveBaseUrl(req);
    const today = new Date().toISOString().slice(0, 10);
    const postEntries = await fetchPublishedPostsForSitemap();

    const urls: string[] = [];

    for (const item of STATIC_PATHS) {
      urls.push(
        `  <url><loc>${escapeXml(`${baseUrl}${item.loc}`)}</loc><lastmod>${today}</lastmod><changefreq>${item.changefreq}</changefreq><priority>${item.priority}</priority></url>`
      );
    }

    for (const slug of CATEGORY_SLUGS) {
      urls.push(
        `  <url><loc>${escapeXml(`${baseUrl}/category/${slug}`)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
      );
    }

    for (const post of postEntries) {
      urls.push(
        `  <url><loc>${escapeXml(`${baseUrl}/post/${post.slug}`)}</loc><lastmod>${escapeXml(post.lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`
      );
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml').send(xml);
  });

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');

    // Long-term immutable cache for hashed Vite bundles and bundled media
    app.use(
      '/assets',
      express.static(path.join(publicDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      '/src/assets',
      express.static(path.join(publicDir, 'src/assets'), {
        maxAge: '30d',
      })
    );
    app.use(express.static(publicDir, { index: false, maxAge: '1h' }));

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  // Production error handler (never expose internal stack traces)
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Server error:', err.message);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prem Editor server listening on http://localhost:${PORT}`);
  });
}

void startServer();
