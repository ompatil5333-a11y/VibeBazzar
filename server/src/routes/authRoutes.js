import express from 'express';
import {
  register,
  login,
  adminLogin,
  getMe,
  updateProfile,
  sendOtp,
  verifyOtp,
  logoutSession,
  getAddresses,
  addAddress,
  deleteAddress
} from '../controllers/authController.js';
import { verifyToken } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Mobile Number OTP Authentication Routes
router.post('/otp/send', sendOtp);
router.post('/otp/verify', verifyOtp);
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
