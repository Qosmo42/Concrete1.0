import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB
const ALLOWED_LANGUAGES = new Set(['hi-IN', 'en-US']);
const SAFE_JOB_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/;
const UPSTREAM_TIMEOUT_MS = 25000;

function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === '169.254.169.254' ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata' ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // Block link-local IPv4 range 169.254.x.x
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(lower)) {
    return true;
  }
  return false;
}

function getValidatedBackendBaseUrl(): URL | null {
  const raw = (process.env.ANDAAZ_API_BASE_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isBlockedHost(parsed.hostname)) {
      return null;
    }
    // Strip trailing slash from pathname for safe joining
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    return parsed;
  } catch {
    return null;
  }
}

function buildUpstreamUrl(base: URL, apiPath: string): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  return `${base.origin}${base.pathname}${cleanPath}`;
}

async function forwardJson(
  res: Response,
  method: 'GET' | 'POST',
  apiPath: string,
  body?: unknown,
): Promise<void> {
  const baseUrl = getValidatedBackendBaseUrl();
  if (!baseUrl) {
    res.status(503).json({
      error:
        'Live processing backend is not configured. Set ANDAAZ_API_BASE_URL on the server or explore the clearly labelled sample recipe in Demo Mode.',
      code: 'BACKEND_NOT_CONFIGURED',
    });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamResponse = await fetch(buildUpstreamUrl(baseUrl, apiPath), {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = upstreamResponse.headers.get('content-type') || '';
    const text = await upstreamResponse.text();

    let payload: unknown;
    if (contentType.includes('application/json') && text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = {message: 'Upstream returned invalid JSON.'};
      }
    } else if (text) {
      payload = {detail: text.slice(0, 500)};
    } else {
      payload = {};
    }

    if (!upstreamResponse.ok) {
      const detail =
        typeof payload === 'object' && payload !== null
          ? (payload as Record<string, unknown>).detail ||
            (payload as Record<string, unknown>).error ||
            (payload as Record<string, unknown>).message
          : undefined;
      res.status(upstreamResponse.status).json({
        error:
          typeof detail === 'string' && detail.trim()
            ? detail.slice(0, 400)
            : `Backend responded with HTTP ${upstreamResponse.status}.`,
        code: 'UPSTREAM_ERROR',
      });
      return;
    }

    res.status(upstreamResponse.status).json(payload);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      res.status(504).json({
        error: 'The processing backend took too long to respond. Please try again.',
        code: 'UPSTREAM_TIMEOUT',
      });
      return;
    }
    res.status(502).json({
      error: 'Unable to reach the configured processing backend right now.',
      code: 'UPSTREAM_UNREACHABLE',
    });
  } finally {
    clearTimeout(timeout);
  }
}

function sanitizeFilename(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 180) return null;
  const base = path.basename(trimmed).replace(/[^\w.\- ()]/g, '_');
  if (!base.toLowerCase().endsWith('.mp4')) return null;
  return base;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({limit: '2mb'}));

// Public capability status (never exposes ANDAAZ_API_BASE_URL or secrets)
app.get('/api/config', (_req: Request, res: Response) => {
  const configured = getValidatedBackendBaseUrl() !== null;
  res.json({
    backendConfigured: configured,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    acceptedContentTypes: ['video/mp4'],
    supportedLanguages: [
      {code: 'hi-IN', label: 'Hindi (India)'},
      {code: 'en-US', label: 'English (US)'},
    ],
  });
});

// Proxy: POST /api/upload-url -> FastAPI /api/upload-url
app.post('/api/upload-url', async (req: Request, res: Response) => {
  const filename = sanitizeFilename(req.body?.filename);
  const contentType = typeof req.body?.content_type === 'string' ? req.body.content_type.trim() : '';

  if (!filename) {
    res.status(400).json({error: 'Please provide a valid .mp4 filename.', code: 'INVALID_FILENAME'});
    return;
  }
  if (contentType !== 'video/mp4') {
    res.status(400).json({error: 'Only video/mp4 uploads are accepted.', code: 'INVALID_CONTENT_TYPE'});
    return;
  }

  await forwardJson(res, 'POST', '/api/upload-url', {
    filename,
    content_type: contentType,
  });
});

// Proxy: POST /api/transcriptions -> FastAPI /api/transcriptions
app.post('/api/transcriptions', async (req: Request, res: Response) => {
  const s3Key = typeof req.body?.s3_key === 'string' ? req.body.s3_key.trim() : '';
  const languageCode = typeof req.body?.language_code === 'string' ? req.body.language_code.trim() : '';

  if (!s3Key || s3Key.length > 512 || s3Key.includes('..') || s3Key.startsWith('/')) {
    res.status(400).json({error: 'A valid s3_key is required.', code: 'INVALID_S3_KEY'});
    return;
  }
  if (!ALLOWED_LANGUAGES.has(languageCode)) {
    res.status(400).json({
      error: 'Unsupported language_code. Choose hi-IN or en-US.',
      code: 'INVALID_LANGUAGE',
    });
    return;
  }

  await forwardJson(res, 'POST', '/api/transcriptions', {
    s3_key: s3Key,
    language_code: languageCode,
  });
});

// Proxy: GET /api/transcriptions/:jobName -> FastAPI /api/transcriptions/{job_name}
app.get('/api/transcriptions/:jobName', async (req: Request, res: Response) => {
  const jobName = String(req.params.jobName || '').trim();
  if (!SAFE_JOB_NAME_RE.test(jobName)) {
    res.status(400).json({error: 'Invalid transcription job name.', code: 'INVALID_JOB_NAME'});
    return;
  }

  await forwardJson(res, 'GET', `/api/transcriptions/${encodeURIComponent(jobName)}`);
});

// Proxy: POST /api/recipes/generate -> FastAPI /api/recipes/generate
app.post('/api/recipes/generate', async (req: Request, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
  const visualObservations = Array.isArray(req.body?.visual_observations)
    ? req.body.visual_observations
    : [];

  if (!title || title.length > 160) {
    res.status(400).json({error: 'A recipe title (1-160 characters) is required.', code: 'INVALID_TITLE'});
    return;
  }
  if (!transcript) {
    res.status(400).json({error: 'A non-empty transcript is required.', code: 'INVALID_TRANSCRIPT'});
    return;
  }

  await forwardJson(res, 'POST', '/api/recipes/generate', {
    title,
    transcript,
    visual_observations: visualObservations,
  });
});

// Reject unknown /api routes cleanly
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({error: 'API route not found.', code: 'NOT_FOUND'});
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Andaaz Se server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
