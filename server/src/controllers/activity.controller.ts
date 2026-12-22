import { ActivityLog } from '../models/ActivityLog';
import { asyncHandler } from '../utils/asyncHandler';

// GET /api/workspaces/:id/activity  (viewer+)
export const listActivity = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const activity = await ActivityLog.find({ workspace: req.workspace!._id })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('actor', 'name');
  res.json({ activity });
});