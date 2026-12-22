import { Worker } from 'bullmq';
import { redis } from '../config/redis';
import { createAndPushNotification } from '../services/notify';
import type { NotificationJob } from '../queues';

export const notificationWorker = new Worker<NotificationJob>(
  'notifications',
  async (job) => {
    await createAndPushNotification(job.data);
    console.log(`Notification sent: [${job.data.type}] -> user ${job.data.userId}`);
  },
  { connection: redis, concurrency: 5, drainDelay: 30 }
);

notificationWorker.on('failed', (job, err) =>
  console.error(`Notification job ${job?.id} failed:`, err.message)
);
notificationWorker.on('error', (err) => console.error('Notification worker error:', err.message));