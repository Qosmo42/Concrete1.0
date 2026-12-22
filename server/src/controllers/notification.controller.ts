import mongoose from 'mongoose';
import { z } from 'zod';
import { Notification } from '../models/Notification';
import { asyncHandler } from '../utils/asyncHandler';

// GET /api/notifications
export const listNotifications = asyncHandler(async (req, res) => {
  const userId = req.user!._id;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ user: userId, isRead: false }),
  ]);
  res.json({ notifications, unreadCount });
});

const readSchema = z.object({ ids: z.array(z.string()).optional() });

// PATCH /api/notifications/read   body: { ids?: string[] }  (no ids = mark all)
export const markRead = asyncHandler(async (req, res) => {
  const { ids } = readSchema.parse(req.body ?? {});

  const filter: Record<string, any> = { user: req.user!._id, isRead: false };
  if (ids?.length) filter._id = { $in: ids.filter((id) => mongoose.isValidObjectId(id)) };

  const result = await Notification.updateMany(filter, { $set: { isRead: true } });
  res.json({ updated: result.modifiedCount });
});