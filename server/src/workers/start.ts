import { scheduleReminders } from '../queues';

// import workers lazily so they only start when asked
export async function startWorkers() {
  await import('./notification.worker');
  await import('./reminder.worker');
  await scheduleReminders();
  console.log('Workers running: notifications + reminders');
}