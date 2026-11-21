import { Router } from 'express';
import { protectAdmin } from '../middlewares/authMiddleware';
import { getAdminMetrics, getCustomerProfile, listCustomers } from '../controllers/customerController';
const router = Router(); router.use(protectAdmin); router.get('/metrics', getAdminMetrics); router.get('/customers', listCustomers); router.get('/customers/:id', getCustomerProfile); export default router;
