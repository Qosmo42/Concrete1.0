import { Router } from 'express';
import { protect } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import {
  createWorkspace,
  listMyWorkspaces,
  getWorkspace,
  addMember,
  changeMemberRole,
  removeMember,
  deleteWorkspace,
} from '../controllers/workspace.controller';

const router = Router();

router.use(protect); // every workspace route needs login

router.post('/', createWorkspace);
router.get('/', listMyWorkspaces);

router.get('/:id', requireRole('viewer'), getWorkspace);
router.delete('/:id', requireRole('owner'), deleteWorkspace);

router.post('/:id/members', requireRole('admin'), addMember);
router.patch('/:id/members/:userId', requireRole('admin'), changeMemberRole);
router.delete('/:id/members/:userId', requireRole('admin'), removeMember);

export default router;