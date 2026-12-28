import { uploadSlot } from '../middlewares/capacity';
import { Router } from 'express';
import {
    adminCategoryHandlers,
    adminCouponHandlers,
    adminDesignTemplateHandlers,
    adminProductHandlers,
    adminSampleHandlers,
    adjustAdminInventory,
    getAdminSiteSettings,
    listAdminInventory,
    updateAdminSiteSettings,
    uploadDesignTemplateAsset,
} from '../controllers/adminCatalogController';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import { catalogImageUpload, privateReferenceUpload } from '../config/cloudinary';
import { uploadCatalogImage } from '../controllers/adminCatalogController';

const router = Router();
router.use(protectAdmin);
router.post('/catalog/uploads', requireCsrf, uploadSlot, catalogImageUpload.single('image'), uploadCatalogImage);
router.post('/catalog/templates/upload', requireCsrf, uploadSlot, privateReferenceUpload.single('template'), uploadDesignTemplateAsset);

function mountCrud(path: string, handlers: typeof adminCategoryHandlers) {
    router.get(path, handlers.list);
    router.post(path, requireCsrf, handlers.create);
    router.get(`${path}/:id`, handlers.get);
    router.put(`${path}/:id`, requireCsrf, handlers.update);
    router.delete(`${path}/:id`, requireCsrf, handlers.deactivate);
}

mountCrud('/catalog/categories', adminCategoryHandlers);
mountCrud('/catalog/products', adminProductHandlers);
mountCrud('/catalog/samples', adminSampleHandlers);
mountCrud('/catalog/templates', adminDesignTemplateHandlers);
mountCrud('/coupons', adminCouponHandlers);

router.get('/inventory', listAdminInventory);
router.post('/inventory/adjustments', requireCsrf, adjustAdminInventory);
router.get('/site-settings', getAdminSiteSettings);
router.put('/site-settings', requireCsrf, updateAdminSiteSettings);

export default router;
