import mongoose from 'mongoose';
import { z } from 'zod';
import { Workspace } from '../models/Workspace';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { ASSIGNABLE_ROLES } from '../utils/roles';
import { logActivity } from '../utils/activity';
import { enqueueNotification } from '../queues';
const createSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(60),
});

const addMemberSchema = z.object({
  email: z.string().email('Invalid email'),
  role: z.enum(ASSIGNABLE_ROLES).default('member'),
});

const changeRoleSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES),
});

// POST /api/workspaces
export const createWorkspace = asyncHandler(async (req, res) => {
  const { name } = createSchema.parse(req.body);
  const userId = req.user!._id;

  const workspace = await Workspace.create({
    name,
    owner: userId,
    members: [{ user: userId, role: 'owner' }],
  });

  res.status(201).json({ workspace });
});

// GET /api/workspaces  (only workspaces I belong to)
export const listMyWorkspaces = asyncHandler(async (req, res) => {
  const workspaces = await Workspace.find({ 'members.user': req.user!._id }).sort({
    createdAt: -1,
  });

  const result = workspaces.map((w) => ({
    id: w.id,
    name: w.name,
    memberCount: w.members.length,
    myRole: w.members.find((m) => m.user.toString() === req.user!.id)?.role,
  }));

  res.json({ workspaces: result });
});

// GET /api/workspaces/:id
export const getWorkspace = asyncHandler(async (req, res) => {
  const workspace = await req.workspace!.populate('members.user', 'name email');
  res.json({ workspace, myRole: req.memberRole });
});

// POST /api/workspaces/:id/members   (admin+)
export const addMember = asyncHandler(async (req, res) => {
  const { email, role } = addMemberSchema.parse(req.body);
  const workspace = req.workspace!;

  const user = await User.findOne({ email });
  if (!user) throw new ApiError(404, 'No user found with that email. Ask them to sign up first.');

  const already = workspace.members.some((m) => m.user.toString() === user.id);
  if (already) throw new ApiError(409, 'User is already a member');

  workspace.members.push({ user: user._id as mongoose.Types.ObjectId, role });
  await workspace.save();
    logActivity({
    workspace: workspace._id,
    actor: req.user!._id as any,
    action: 'member.added',
    entityType: 'member',
    entityId: user._id as any,
    message: `${req.user!.name} added ${user.name} as ${role}`,
  });
  enqueueNotification({
    userId: user.id,
    type: 'ADDED',
    message: `${req.user!.name} added you to "${workspace.name}"`,
  });
  res.status(201).json({ message: 'Member added', member: { id: user.id, name: user.name, email: user.email, role } });
});

// PATCH /api/workspaces/:id/members/:userId   (admin+)
export const changeMemberRole = asyncHandler(async (req, res) => {
  const { role } = changeRoleSchema.parse(req.body);
  const workspace = req.workspace!;
  const targetId = req.params.userId as string;

  const target = workspace.members.find((m) => m.user.toString() === targetId);
  if (!target) throw new ApiError(404, 'Member not found');
  if (target.role === 'owner') throw new ApiError(400, "The owner's role cannot be changed");

  // only the owner may change another admin
  if (target.role === 'admin' && req.memberRole !== 'owner') {
    throw new ApiError(403, 'Only the owner can change an admin');
  }

  target.role = role;
  await workspace.save();

  res.json({ message: 'Role updated' });
});

// DELETE /api/workspaces/:id/members/:userId   (admin+)
export const removeMember = asyncHandler(async (req, res) => {
  const workspace = req.workspace!;
  const targetId = req.params.userId as string;

  const target = workspace.members.find((m) => m.user.toString() === targetId);
  if (!target) throw new ApiError(404, 'Member not found');
  if (target.role === 'owner') throw new ApiError(400, 'The owner cannot be removed');
  if (target.role === 'admin' && req.memberRole !== 'owner') {
    throw new ApiError(403, 'Only the owner can remove an admin');
  }

  workspace.members = workspace.members.filter((m) => m.user.toString() !== targetId) as any;
  await workspace.save();

  res.json({ message: 'Member removed' });
});

// DELETE /api/workspaces/:id   (owner only)
export const deleteWorkspace = asyncHandler(async (req, res) => {
  await req.workspace!.deleteOne();
  res.json({ message: 'Workspace deleted' });
});