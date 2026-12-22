import { asyncHandler } from '../utils/asyncHandler';
import { cached, analyticsKey } from '../utils/cache';
import { buildProjectAnalytics } from '../services/analytics';

// GET /api/projects/:projectId/analytics  (viewer+)
export const getProjectAnalytics = asyncHandler(async (req, res) => {
  const project = req.project!;

  const { data, hit } = await cached(analyticsKey(project.id), 60, () =>
    buildProjectAnalytics(project._id as any)
  );

  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json(data);
});