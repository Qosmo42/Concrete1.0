import fs from 'node:fs';
import path from 'node:path';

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

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadFirebaseConfig() {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve('/var/task/firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (parsed.projectId && parsed.firestoreDatabaseId) {
          return parsed;
        }
      }
    } catch {
      // Try next path
    }
  }
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const firestoreDatabaseId =
    process.env.VITE_FIREBASE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID;
  if (projectId && firestoreDatabaseId) {
    return { projectId, firestoreDatabaseId };
  }
  return null;
}

async function fetchPublishedPosts() {
  const cfg = loadFirebaseConfig();
  if (!cfg) return SAMPLE_POST_SLUGS;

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
    const rows = await resp.json();
    const today = new Date().toISOString().slice(0, 10);
    const items = [];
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

export async function handler(event) {
  const envUrl = process.env.URL || process.env.APP_URL;
  const host = event.headers?.['x-forwarded-host'] || event.headers?.host || '';
  const proto = event.headers?.['x-forwarded-proto'] || 'https';
  const baseUrl =
    envUrl && /^https?:\/\//i.test(envUrl)
      ? envUrl.replace(/\/+$/, '')
      : host
        ? `${proto}://${host}`
        : '';

  const today = new Date().toISOString().slice(0, 10);
  const posts = await fetchPublishedPosts();
  const urls = [];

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

  for (const post of posts) {
    urls.push(
      `  <url><loc>${escapeXml(`${baseUrl}/post/${post.slug}`)}</loc><lastmod>${escapeXml(post.lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
    body: xml,
  };
}
