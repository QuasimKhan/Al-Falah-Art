import { Router } from 'express';
import { requireCsrf, requireUser } from '../middlewares/authMiddleware';
import { getMyCustomerProfile, saveMyAddress } from '../controllers/customerController';
const router = Router(); router.use(requireUser); router.get('/me', getMyCustomerProfile); router.post('/me/addresses', requireCsrf, saveMyAddress); export default router;
