import { Schema, model, Document, Types } from 'mongoose';

export const NOTIFICATION_TYPES = ['ASSIGNED', 'MENTION', 'DEADLINE', 'ADDED'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification extends Document {
   id:string;
  user: Types.ObjectId;
  type: NotificationType;
  message: string;
  projectId?: Types.ObjectId;
  taskId?: Types.ObjectId;
  isRead: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    message: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
    taskId: { type: Schema.Types.ObjectId, ref: 'Task' },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// "my latest notifications" and the unread counter
notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

export const Notification = model<INotification>('Notification', notificationSchema);