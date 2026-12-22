import { Router } from 'express';
import { protect } from '../middleware/auth';
import { listNotifications, markRead } from '../controllers/notification.controller';

const router = Router();
router.use(protect);

router.get('/', listNotifications);
router.patch('/read', markRead);

export default router;