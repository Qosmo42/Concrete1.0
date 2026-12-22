import { Emitter } from '@socket.io/redis-emitter';
import { redis } from '../config/redis';
import { Notification } from '../models/Notification';
import type { NotificationJob } from '../queues';

// Publishes to Redis; the API's Socket.IO server (Redis adapter) delivers it to the browser
const emitter = new Emitter(redis);

export async function createAndPushNotification(data: NotificationJob) {
  const notification = await Notification.create({
    user: data.userId,
    type: data.type,
    message: data.message,
    projectId: data.projectId,
    taskId: data.taskId,
  });

  emitter.to(`user:${data.userId}`).emit('notification:new', { notification });
  return notification;
}