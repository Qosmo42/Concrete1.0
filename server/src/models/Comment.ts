import { Schema, model, Document, Types } from 'mongoose';

export interface IComment extends Document {
   id:string;
  task: Types.ObjectId;
  project: Types.ObjectId;
  workspace: Types.ObjectId;
  author: Types.ObjectId;
  text: string;
  mentions: Types.ObjectId[];
  createdAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    task: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true },
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

commentSchema.index({ task: 1, createdAt: 1 });

export const Comment = model<IComment>('Comment', commentSchema);