import express from 'express';
import {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  getBanners,
  getTestimonials,
  getBlogs
} from '../controllers/productController.js';
import { verifyToken, requireAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Public Catalog Read Endpoints
router.get('/', getAllProducts);
router.get('/categories', getCategories);
router.get('/banners', getBanners);
router.get('/testimonials', getTestimonials);
router.get('/blogs', getBlogs);
router.get('/:id', getProductById);

// Protected Admin Catalog Mutation Endpoints
router.post('/', verifyToken, requireAdmin, createProduct);
router.put('/:id', verifyToken, requireAdmin, updateProduct);
router.delete('/:id', verifyToken, requireAdmin, deleteProduct);

export default router;
