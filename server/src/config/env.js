import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/huddleup',
  autoLocalMongod: process.env.AUTO_LOCAL_MONGOD !== 'false',
  jwtSecret: process.env.JWT_SECRET || 'huddleup-dev-jwt-secret-change-in-production-32chars',
  serverEncryptionKey:
    process.env.SERVER_ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
};
