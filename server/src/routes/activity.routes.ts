import { Router } from 'express';
import { protect } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { listActivity } from '../controllers/activity.controller';

// mounted at /api/workspaces/:id/activity
export const activityRouter = Router({ mergeParams: true });
activityRouter.use(protect);
activityRouter.get('/', requireRole('viewer'), listActivity);