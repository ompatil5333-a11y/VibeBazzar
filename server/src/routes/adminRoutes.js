import express from 'express';
import {
  executeAdminQuery,
  getAdminStats,
  getStudioProducts,
  getStudioCategories,
  createStudioCategory,
  updateStudioCategory,
  deleteStudioCategory,
  getStudioCustomers,
  getStudioUsers,
  createStudioStaffAccount,
  updateUserRole,
  getStudioCoupons,
  createStudioCoupon,
  toggleStudioCoupon,
  deleteStudioCoupon
} from '../controllers/adminController.js';
import {
  verifyToken,
  requireAdmin,
  requireStudioAccess
} from '../middlewares/authMiddleware.js';

const router = express.Router();

// Every Admin & Merchant Studio endpoint requires a verified non-revoked JWT with Studio privileges
router.use(verifyToken, requireStudioAccess);

// Shared Analytics & Catalog Endpoints (Automatically scoped to Merchant when role === 'merchant')
router.get('/stats', getAdminStats);
router.get('/products', getStudioProducts);
router.get('/categories', getStudioCategories);
router.get('/coupons', getStudioCoupons);
router.post('/coupons', createStudioCoupon);
router.patch('/coupons/:id', toggleStudioCoupon);
router.delete('/coupons/:id', deleteStudioCoupon);

// Admin & Super Admin Only Endpoints
router.post('/query', requireAdmin, executeAdminQuery);
router.post('/categories', requireAdmin, createStudioCategory);
router.put('/categories/:id', requireAdmin, updateStudioCategory);
router.delete('/categories/:id', requireAdmin, deleteStudioCategory);

router.get('/customers', requireAdmin, getStudioCustomers);
router.get('/users', requireAdmin, getStudioUsers);
router.post('/merchants', requireAdmin, createStudioStaffAccount);
router.post('/users', requireAdmin, createStudioStaffAccount);
router.patch('/users/:id/role', requireAdmin, updateUserRole);

export default router;
