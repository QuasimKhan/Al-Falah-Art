import { Router } from 'express';
import { getCategories, getOffers, getProductBySlug, getProducts, getSamples } from '../controllers/catalogController';

const router = Router();

router.get('/categories', getCategories);
router.get('/products', getProducts);
router.get('/products/:slug', getProductBySlug);
router.get('/samples', getSamples);
router.get('/offers', getOffers);

export default router;
