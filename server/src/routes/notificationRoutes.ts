import { Router } from 'express';
import { requireCsrf, requireUser } from '../middlewares/authMiddleware';
import { listNotifications, markNotificationRead } from '../controllers/notificationController';
const router = Router(); router.use(requireUser); router.get('/', listNotifications); router.patch('/:id/read', requireCsrf, markNotificationRead); export default router;
