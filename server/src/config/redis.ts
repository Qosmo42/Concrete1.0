import IORedis from 'ioredis';
import { env } from './env';

export const redis = new IORedis(env.redisUrl, {
  maxRetriesPerRequest: null, // required by BullMQ
  enableReadyCheck: false,
  keepAlive: 10000,
});

let announced = false;
redis.on('ready', () => {
  if (!announced) {
    console.log('Redis connected');
    announced = true;
  }
});
redis.on('error', (err) => console.error('Redis error:', err.message));