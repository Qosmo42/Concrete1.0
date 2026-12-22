import { Queue } from 'bullmq';
import { redis } from '../config/redis';
import type { NotificationType } from '../models/Notification';

export interface NotificationJob {
  userId: string;
  type: NotificationType;
  message: string;
  projectId?: string;
  taskId?: string;
}

const defaultJobOptions = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 2000 },
  removeOnComplete: { count: 50 },
  removeOnFail: { count: 200 },
};

export const notificationQueue = new Queue<NotificationJob>('notifications', {
  connection: redis,
  defaultJobOptions,
});
export const reminderQueue = new Queue('reminders', { connection: redis, defaultJobOptions });

notificationQueue.on('error', (e) => console.error('Notification queue error:', e.message));
reminderQueue.on('error', (e) => console.error('Reminder queue error:', e.message));

// Not awaited on purpose: if Redis is slow, the user's request must not wait
export function enqueueNotification(data: NotificationJob) {
  notificationQueue.add('create', data).catch((err) => {
    console.error('Failed to enqueue notification:', err.message);
  });
}

// Called once by the worker process on startup
export async function scheduleReminders() {
  // repeats every hour; upsert means restarting never creates duplicates
  await reminderQueue.upsertJobScheduler(
    'hourly-due-scan',
    { pattern: '0 * * * *' },
    { name: 'scan-due-tasks', data: {} }
  );
  // also scan once right now (catches up after downtime, and lets you test)
  await reminderQueue.add('scan-on-start', {});
}