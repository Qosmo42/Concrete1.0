import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const isProd = process.env.NODE_ENV === 'production';
const isVercel = Boolean(process.env.VERCEL);

if (isProd && !isVercel && !process.env.JWT_SECRET) {
  // 生产环境必须通过环境变量注入密钥，禁止使用默认值
  throw new Error('生产环境缺少 JWT_SECRET 环境变量');
}

const fallbackSecret = isVercel
  ? crypto.createHash('sha256').update(`finflow:${process.env.VERCEL_PROJECT_ID || process.env.VERCEL_URL || 'preview'}`).digest('hex')
  : 'dev-only-insecure-secret-change-me';

const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter(Boolean)
  .map((host) => (host.startsWith('http') ? host : `https://${host}`));

export const config = {
  isProd,
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || fallbackSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // 逗号分隔的白名单，自动包含 Vercel 分配的公网 HTTPS 域名
  corsOrigins: Array.from(
    new Set([
      ...(process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...vercelOrigins,
    ]),
  ),
  dbFile:
    process.env.DB_FILE ||
    (process.env.VERCEL ? '/tmp/finflow.db' : path.resolve(__dirname, '../data/finflow.db')),
  loginRateLimit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
  // 若存在前端打包产物，则由后端一并托管（单机/Docker 部署模式）
  clientDist: process.env.CLIENT_DIST || path.resolve(__dirname, '../../client/dist'),
};
