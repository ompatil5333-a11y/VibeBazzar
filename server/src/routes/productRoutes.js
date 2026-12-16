import express from 'express';
import {
  getAllProducts,
  getSearchSuggestions,
  getProductById,
  addProductReview,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  getBanners,
  getTestimonials,
  getBlogs
} from '../controllers/productController.js';
import { verifyToken, requireStudioAccess } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Public Catalog & Search Endpoints
router.get('/', getAllProducts);
router.get('/suggestions', getSearchSuggestions);
router.get('/categories', getCategories);
router.get('/banners', getBanners);
router.get('/testimonials', getTestimonials);
router.get('/blogs', getBlogs);
router.get('/:id', getProductById);

// Protected Customer Review Endpoint
router.post('/:id/reviews', verifyToken, addProductReview);

// Protected Admin & Merchant Catalog Mutation Endpoints
router.post('/', verifyToken, requireStudioAccess, createProduct);
router.put('/:id', verifyToken, requireStudioAccess, updateProduct);
router.delete('/:id', verifyToken, requireStudioAccess, deleteProduct);

export default router;
