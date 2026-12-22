import { Schema, model, Document, Types } from 'mongoose';

export interface IActivityLog extends Document {
   id:string;
  workspace: Types.ObjectId;
  actor: Types.ObjectId;
  action: string;
  entityType: 'task' | 'project' | 'member' | 'comment';
  entityId?: Types.ObjectId;
  message: string;
  createdAt: Date;
}

const activitySchema = new Schema<IActivityLog>(
  {
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true },
    entityType: { type: String, enum: ['task', 'project', 'member', 'comment'], required: true },
    entityId: { type: Schema.Types.ObjectId },
    message: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

activitySchema.index({ workspace: 1, createdAt: -1 });
// TTL index: MongoDB deletes entries older than 90 days automatically
activitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

export const ActivityLog = model<IActivityLog>('ActivityLog', activitySchema);