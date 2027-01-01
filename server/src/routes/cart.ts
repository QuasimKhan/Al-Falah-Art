import { Router } from 'express';
import { requireUser, requireCsrf } from '../middlewares/authMiddleware';
import { privateReferenceUpload } from '../config/cloudinary';
import { uploadSlot } from '../middlewares/capacity';
import { estimateCart, placeCart } from '../controllers/orderController';
const cart = Router();
cart.post('/estimate', estimateCart);
cart.post('/', requireUser, requireCsrf, uploadSlot, privateReferenceUpload.array('attachments', 5), placeCart);
export default cart;
