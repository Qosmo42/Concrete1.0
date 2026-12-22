import { Router } from 'express';
import { protect } from '../middleware/auth';
import { requireTaskRole } from '../middleware/access';
import { updateTask, moveTask, deleteTask } from '../controllers/task.controller';
import { listComments, addComment } from '../controllers/comment.controller';

const router = Router();
router.use(protect);

router.patch('/:taskId', requireTaskRole('member'), updateTask);
router.patch('/:taskId/move', requireTaskRole('member'), moveTask);
router.delete('/:taskId', requireTaskRole('member'), deleteTask);

router.get('/:taskId/comments', requireTaskRole('viewer'), listComments);
router.post('/:taskId/comments', requireTaskRole('member'), addComment);

export default router;
