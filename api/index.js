import os from 'node:os';
import path from 'node:path';
import { initDbAndSeed } from '../server/src/db/index.js';
import { createApp } from '../server/src/app.js';

// Vercel Serverless Function 入口：复用同一套 Express 应用，数据存于临时目录并在冷启动自动预置演示数据
const dbPath = process.env.DB_FILE || path.join(os.tmpdir(), 'finflow.db');
let app;

function getApp() {
  if (!app) {
    const db = initDbAndSeed(dbPath);
    app = createApp(db, { clientDist: null });
  }
  return app;
}

export default function handler(req, res) {
  return getApp()(req, res);
}
