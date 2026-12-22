import { Schema, model, Document, Types } from 'mongoose';
import { ROLES, Role } from '../utils/roles';

export interface IMember {
  user: Types.ObjectId;
  role: Role;
}

export interface IWorkspace extends Document {
   id:string;
  name: string;
  owner: Types.ObjectId;
  members: IMember[];
  createdAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: { type: String, required: true, trim: true },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: [
      {
        _id: false,
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ROLES, default: 'member' },
      },
    ],
  },
  { timestamps: true }
);

// fast "which workspaces am I in?" lookup
workspaceSchema.index({ 'members.user': 1 });

export const Workspace = model<IWorkspace>('Workspace', workspaceSchema);