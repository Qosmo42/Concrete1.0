import { Router } from 'express';
import { protect } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { requireProjectRole } from '../middleware/access';
import {
  createProject,
  listProjects,
  getProject,
  updateProject,
  deleteProject,
} from '../controllers/project.controller';
import { listTasks, createTask } from '../controllers/task.controller';
import { getProjectAnalytics } from '../controllers/analytics.controller';

// mounted at /api/workspaces/:id/projects
export const workspaceProjectRouter = Router({ mergeParams: true });
workspaceProjectRouter.use(protect);
workspaceProjectRouter.post('/', requireRole('admin'), createProject);
workspaceProjectRouter.get('/', requireRole('viewer'), listProjects);

// mounted at /api/projects
export const projectRouter = Router();
projectRouter.use(protect);
projectRouter.get('/:projectId', requireProjectRole('viewer'), getProject);
projectRouter.patch('/:projectId', requireProjectRole('admin'), updateProject);
projectRouter.delete('/:projectId', requireProjectRole('admin'), deleteProject);
projectRouter.get('/:projectId/tasks', requireProjectRole('viewer'), listTasks);
projectRouter.post('/:projectId/tasks', requireProjectRole('member'), createTask);
projectRouter.get('/:projectId/analytics', requireProjectRole('viewer'), getProjectAnalytics);