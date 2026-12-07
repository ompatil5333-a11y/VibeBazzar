import express from 'express';
import {
  register,
  login,
  adminLogin,
  getMe,
  updateProfile,
  sendEmailOtp,
  verifyEmailOtp,
  completeEmailLinkAuth,
  logoutSession,
  getAddresses,
  addAddress,
  deleteAddress
} from '../controllers/authController.js';
import { verifyToken } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Supabase Email OTP Authentication Routes
router.post('/email-otp/send', sendEmailOtp);
router.post('/email-otp/verify', verifyEmailOtp);
router.post('/email-otp/callback', completeEmailLinkAuth);
router.post('/logout', logoutSession);

// Preserved Password & Admin Authentication Routes
router.post('/register', register);
router.post('/login', login);
router.post('/admin/login', adminLogin);

// Protected Customer Profile & Address Book Routes
router.get('/me', verifyToken, getMe);
router.put('/profile', verifyToken, updateProfile);
router.get('/addresses', verifyToken, getAddresses);
router.post('/addresses', verifyToken, addAddress);
router.delete('/addresses/:id', verifyToken, deleteAddress);

export default router;
