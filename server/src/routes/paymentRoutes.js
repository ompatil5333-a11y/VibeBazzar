import express from 'express';
import {
  createRazorpayOrder,
  verifyRazorpayPayment,
  getPaymentConfig,
  verifyUpiPayment
} from '../controllers/paymentController.js';
import { optionalAuth } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.get('/config', getPaymentConfig);
router.post('/razorpay/create-order', optionalAuth, createRazorpayOrder);
router.post('/razorpay/verify', optionalAuth, verifyRazorpayPayment);
router.post('/upi/verify', optionalAuth, verifyUpiPayment);

// Backwards-compatible /create-intent
router.post('/create-intent', optionalAuth, createRazorpayOrder);

export default router;
