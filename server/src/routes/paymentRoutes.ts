import { Router } from 'express';
import { createOrder } from '../controllers/paymentController';

import {verifyPayment} from '../controllers/orderPaymentController';
import {requireUser,requireCsrf} from '../middlewares/authMiddleware';

const router = Router();
router.post('/verify',(req,res,next)=>typeof req.body?.trackingToken==='string'
    ?verifyPayment(req,res,next):next(),requireUser,requireCsrf,verifyPayment);
router.post('/create-order', createOrder);

export default router;