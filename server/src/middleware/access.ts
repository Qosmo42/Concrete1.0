import mongoose from 'mongoose';
import { Request } from 'express';
import { Workspace } from '../models/Workspace';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { Role, ROLE_RANK } from '../utils/roles';

async function checkWorkspaceAccess(req: Request, workspaceId: string, minRole: Role) {
  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) throw new ApiError(404, 'Workspace not found');

  const member = workspace.members.find((m) => m.user.toString() === req.user!.id);
  if (!member) throw new ApiError(403, 'You are not a member of this workspace');

  if (ROLE_RANK[member.role] < ROLE_RANK[minRole]) {
    throw new ApiError(403, `Requires ${minRole} role or higher`);
  }

  req.workspace = workspace;
  req.memberRole = member.role;
}

export const requireProjectRole = (minRole: Role) =>
  asyncHandler(async (req, _res, next) => {
    const id = req.params.projectId as string;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid project id');

    const project = await Project.findById(id);
    if (!project) throw new ApiError(404, 'Project not found');

    await checkWorkspaceAccess(req, project.workspace.toString(), minRole);
    req.project = project;
    next();
  });

export const requireTaskRole = (minRole: Role) =>
  asyncHandler(async (req, _res, next) => {
    const id = req.params.taskId as string;
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid task id');

    const task = await Task.findById(id);
    if (!task) throw new ApiError(404, 'Task not found');

    await checkWorkspaceAccess(req, task.workspace.toString(), minRole);
    req.task = task;
    next();
  });