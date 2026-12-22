import { Worker } from 'bullmq';
import { redis } from '../config/redis';
import { Task } from '../models/Task';
import { createAndPushNotification } from '../services/notify';

export async function scanDueTasks() {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const tasks = await Task.find({
    dueDate: { $gte: now, $lte: in24h },
    status: { $ne: 'done' },
    assignee: { $ne: null },
    reminderSent: { $ne: true },
  });

  let sent = 0;
  for (const task of tasks) {
    // Atomically "claim" the task so two workers can never notify twice
    const claim = await Task.updateOne(
      { _id: task._id, reminderSent: { $ne: true } },
      { $set: { reminderSent: true } }
    );
    if (claim.modifiedCount !== 1) continue;

    try {
      await createAndPushNotification({
        userId: task.assignee!.toString(),
        type: 'DEADLINE',
        message: `"${task.title}" is due within 24 hours`,
        projectId: task.project.toString(),
        taskId: task.id,
      });
      sent++;
    } catch (err) {
      // release the claim so the next scan retries
      await Task.updateOne({ _id: task._id }, { $set: { reminderSent: false } });
      throw err;
    }
  }
  return sent;
}

export const reminderWorker = new Worker(
  'reminders',
  async () => {
    const sent = await scanDueTasks();
    console.log(`Reminder scan finished: ${sent} notification(s) sent`);
  },
  { connection: redis, drainDelay: 30 }
);

reminderWorker.on('failed', (job, err) => console.error(`Reminder job ${job?.id} failed:`, err.message));
reminderWorker.on('error', (err) => console.error('Reminder worker error:', err.message));