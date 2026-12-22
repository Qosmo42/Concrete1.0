import dotenv from 'dotenv';
dotenv.config();

const required = ['MONGO_URI', 'REDIS_URL', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing env variable: ${key}`);
}

const nodeEnv = process.env.NODE_ENV || 'development';

if (nodeEnv === 'production' && (process.env.JWT_SECRET as string).length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  mongoUri: process.env.MONGO_URI as string,
  redisUrl: process.env.REDIS_URL as string,
  jwtSecret: process.env.JWT_SECRET as string,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  // secure cookies need https; set COOKIE_SECURE=false to test a production build on http://localhost
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : nodeEnv === 'production',
  // run the BullMQ workers inside the API process (used on free hosting)
  runWorker: process.env.RUN_WORKER === 'true',
};