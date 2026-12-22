import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { transactionsRouter } from './routes/transactions.js';
import { budgetsRouter, categoriesRouter, exportRouter } from './routes/budgets.js';
import { analyticsRouter } from './routes/analytics.js';

export function createApp(db, options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // 部署在 Render 等反向代理之后，正确识别客户端 IP 以便限流

  // 安全响应头：CSP、HSTS、X-Content-Type-Options、Referrer-Policy 等
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'frame-ancestors': ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // CORS 白名单：生产环境严格限定为前端域名，禁止使用 *
  const origins = options.corsOrigins || config.corsOrigins;
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || origins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.use('/api/auth', authRouter(db));
  app.use('/api/transactions', requireAuth, transactionsRouter(db));
  app.use('/api/budgets', requireAuth, budgetsRouter(db));
  app.use('/api/categories', requireAuth, categoriesRouter(db));
  app.use('/api/analytics', requireAuth, analyticsRouter(db));
  app.use('/api/export', requireAuth, exportRouter(db));
  app.use('/api', notFound);

  // 单机部署模式：托管前端打包产物，并对 SPA 子路由回退到 index.html
  const dist = options.clientDist ?? config.clientDist;
  if (dist && fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { maxAge: '1y', index: false, immutable: true }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
