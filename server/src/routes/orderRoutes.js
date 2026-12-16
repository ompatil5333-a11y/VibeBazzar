import express from 'express';
import {
  createOrder,
  getOrders,
  getOrderById,
  updateOrderStatus
} from '../controllers/orderController.js';
import { verifyToken, optionalAuth, requireStudioAccess } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.post('/', optionalAuth, createOrder);
router.get('/', verifyToken, getOrders);
router.get('/:id', verifyToken, getOrderById);
router.patch('/:id/status', verifyToken, requireStudioAccess, updateOrderStatus);

export default router;
