import { uploadSlot } from '../middlewares/capacity';
import { operations, recover } from '../controllers/recoveryController';
import { Router } from 'express';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import {
    changeAdminOrderState,
    completeOrder,
    dispatchCourierOrder,
    getReferenceAccessUrl,
    listAdminOrders,
} from '../controllers/orderController';
import { getProofAccessUrl, uploadOrderProof } from '../controllers/proofController';
import { recordOfflinePayment, recoverOfflinePayment } from '../controllers/orderPaymentController';
import { privateReferenceUpload } from '../config/cloudinary';
const router = Router();
router.use(protectAdmin);
router.get('/', listAdminOrders);
router.get('/operations', operations);
router.post('/:id/recover', requireCsrf, recover);
router.get('/:id/template/url', getReferenceAccessUrl);
router.get('/:id/attachments/:index/url', getReferenceAccessUrl);
router.post('/:id/proofs', requireCsrf, uploadSlot, privateReferenceUpload.single('proof'), uploadOrderProof);
router.get('/:id/proofs/:proofId/url', getProofAccessUrl);
router.get('/:id/payments/offline', recoverOfflinePayment);
router.post('/:id/payments/offline', requireCsrf, recordOfflinePayment);
router.post('/:id/dispatch', requireCsrf, dispatchCourierOrder);
router.post('/:id/complete', requireCsrf, completeOrder);
router.patch('/:id/state', requireCsrf, changeAdminOrderState);
export default router;
