import { Schema, model, Document, Types } from 'mongoose';

export interface IProject extends Document {
   id:string;
  workspace: Types.ObjectId;
  name: string;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const Project = model<IProject>('Project', projectSchema);