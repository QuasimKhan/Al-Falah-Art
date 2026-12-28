import { uploadSlot } from '../middlewares/capacity';
import { Router } from 'express';
import {
    submitEnquiry,
    getPriceEstimate,
    getAdminEnquiries,
    getAdminEnquiryById,
    uploadDesignProof,
    trackEnquiry,
    requestDesignRevision,
    approveDesignByCustomer
} from '../controllers/enquiryController';
import { privateReferenceUpload as upload } from '../config/cloudinary';
import { protectAdmin, requireCsrf, requireUser } from '../middlewares/authMiddleware';

const router = Router();

// Public / Customer Routes
router.post('/calculate-price', getPriceEstimate);
router.post('/', requireUser, requireCsrf, uploadSlot, upload.array('attachments', 5), submitEnquiry);
router.get('/track/:trackingToken', trackEnquiry);
router.patch('/track/:trackingToken/approve', approveDesignByCustomer);
router.patch('/track/:trackingToken/revision', requestDesignRevision);

// Admin Routes (Protected)
router.get('/admin', protectAdmin, getAdminEnquiries);
router.get('/admin/:id', protectAdmin, getAdminEnquiryById);
router.patch('/admin/:id/proof', protectAdmin, requireCsrf, uploadSlot, upload.single('proofImage'), uploadDesignProof);

export default router;
