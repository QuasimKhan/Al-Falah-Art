import { Router } from 'express';
import { getCategories, getOffers, getProductBySlug, getProductTemplates, getRecentProducts, getProducts, getSamples } from '../controllers/catalogController';

const router = Router();

router.get('/categories', getCategories);
router.get('/recent',getRecentProducts);
router.get('/products', getProducts);
router.get('/products/:slug/templates', getProductTemplates);
router.get('/products/:slug', getProductBySlug);
router.get('/samples', getSamples);
router.get('/offers', getOffers);

export default router;
