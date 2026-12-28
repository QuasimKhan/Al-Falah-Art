import { uploadSlot } from '../middlewares/capacity';
import { requestCancellation, reviseArtwork } from '../controllers/recoveryController';
import {orderStream} from '../services/orderStream';
import { Router } from 'express';
import { requireCsrf, requireUser } from '../middlewares/authMiddleware';
import { privateReferenceUpload } from '../config/cloudinary';
import {
    createCustomerOrder,
    recoverCustomerOrder,
    estimatePrice,
    getMyOrder,
    getReferenceAccessUrl,
    listMyOrders,
} from '../controllers/orderController';
import { decideOrderProof, getProofAccessUrl, listOrderProofs } from '../controllers/proofController';
import { createOrderPayment } from '../controllers/orderPaymentController';

const router = Router();
router.post('/estimate', estimatePrice);
router.post('/', requireUser, requireCsrf, uploadSlot, privateReferenceUpload.array('attachments', 5), createCustomerOrder);
router.get('/events',requireUser,orderStream);
router.get('/me', requireUser, listMyOrders);
router.get('/submission', requireUser, recoverCustomerOrder);
router.post('/:id/payments', requireUser, requireCsrf, createOrderPayment);
router.get('/:id/proofs', requireUser, listOrderProofs);
router.get('/:id/proofs/:proofId/url', requireUser, getProofAccessUrl);
router.patch('/:id/proofs/:proofId/decision', requireUser, requireCsrf, decideOrderProof);
router.get('/:id/attachments/:index/url', requireUser, getReferenceAccessUrl);
router.get('/:id', requireUser, getMyOrder);
router.post('/:id/cancel', requireUser, requireCsrf, requestCancellation);
router.post('/:id/artwork', requireUser, requireCsrf, uploadSlot, privateReferenceUpload.single('artwork'), reviseArtwork);
export default router;
