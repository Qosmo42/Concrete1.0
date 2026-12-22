import mongoose from 'mongoose';
import { Workspace } from '../models/Workspace';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { Role, ROLE_RANK } from '../utils/roles';

/**
 * Use after `protect`. Reads the workspace id from req.params.id,
 * checks the user is a member with at least `minRole`,
 * and attaches req.workspace and req.memberRole.
 */
export const requireRole = (minRole: Role) =>
  asyncHandler(async (req, _res, next) => {
    const workspaceId = req.params.id as string;
    if (!mongoose.isValidObjectId(workspaceId)) {
      throw new ApiError(400, 'Invalid workspace id');
    }

    const workspace = await Workspace.findById(workspaceId);
    if (!workspace) throw new ApiError(404, 'Workspace not found');

    const member = workspace.members.find((m) => m.user.toString() === req.user!.id);
    if (!member) throw new ApiError(403, 'You are not a member of this workspace');

    if (ROLE_RANK[member.role] < ROLE_RANK[minRole]) {
      throw new ApiError(403, `Requires ${minRole} role or higher`);
    }

    req.workspace = workspace;
    req.memberRole = member.role;
    next();
  });