import { Router } from 'express';
import {
    adminCategoryHandlers,
    adminCouponHandlers,
    adminProductHandlers,
    adminSampleHandlers,
    getAdminSiteSettings,
    updateAdminSiteSettings,
} from '../controllers/adminCatalogController';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import { catalogImageUpload } from '../config/cloudinary';
import { uploadCatalogImage } from '../controllers/adminCatalogController';

const router = Router();
router.use(protectAdmin);
router.post('/catalog/uploads', requireCsrf, catalogImageUpload.single('image'), uploadCatalogImage);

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
mountCrud('/coupons', adminCouponHandlers);

router.get('/site-settings', getAdminSiteSettings);
router.put('/site-settings', requireCsrf, updateAdminSiteSettings);

export default router;
