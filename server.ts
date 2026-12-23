import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import express, { type Request, type Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Lightweight health check only — all auth, DB, storage, and AI run via Supabase.
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    backend: 'supabase',
    supabaseConfigured: Boolean(
      process.env.VITE_SUPABASE_URL?.trim() && process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
    ),
  });
});

app.use('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({
    error: 'Legacy local API routes have been removed. BrainVault uses Supabase as its primary backend.',
  });
});

async function startServer(): Promise<void> {
  if (NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BrainVault server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
