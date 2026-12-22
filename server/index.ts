import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.ts';
import { startBackgroundCrawler } from './crawler.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = createApp();
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

const distDir = path.resolve(__dirname, '../dist');
app.use(
  express.static(distDir, {
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  })
);

app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    next();
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(distDir, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Pulse36 API running at http://${HOST}:${PORT}`);
  startBackgroundCrawler();
});
