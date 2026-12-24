import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { PORT } from './backend/config/env.ts';
import { initDatabase } from './backend/database/db.ts';
import { seedDatabase } from './backend/database/seed.ts';
import authRoutes from './backend/routes/authRoutes.ts';
import programRoutes from './backend/routes/programRoutes.ts';
import applicationRoutes from './backend/routes/applicationRoutes.ts';
import reviewRoutes from './backend/routes/reviewRoutes.ts';
import financialRoutes from './backend/routes/financialRoutes.ts';
import engagementRoutes from './backend/routes/engagementRoutes.ts';
import analyticsRoutes from './backend/routes/analyticsRoutes.ts';

async function bootstrap() {
  await initDatabase();
  await seedDatabase();

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Nexgile-EduSage API' });
  });

  // REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/programs', programRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/financial', financialRoutes);
  app.use('/api/engagement', engagementRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // Unknown API route handler
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend serving: Vite middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexgile-EduSage server running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
