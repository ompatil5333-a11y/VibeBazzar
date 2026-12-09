import express from 'express';
import {
  signUpCustomer,
  signInCustomer,
  resendConfirmation,
  forgotPassword,
  resetPassword,
  completeSessionCallback,
  register,
  login,
  adminLogin,
  getMe,
  updateProfile,
  logoutSession,
  getAddresses,
  addAddress,
  setDefaultAddress,
  deleteAddress
} from '../controllers/authController.js';
import { verifyToken } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Supabase Email + Password Authentication Routes
router.post('/signup', signUpCustomer);
router.post('/signin', signInCustomer);
router.post('/resend-confirmation', resendConfirmation);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/callback', completeSessionCallback);
router.post('/logout', logoutSession);

// Compatibility Auth & Admin Routes
router.post('/register', register);
router.post('/login', login);
router.post('/admin/login', adminLogin);

// Protected Customer Profile & Address Book Routes
router.get('/me', verifyToken, getMe);
router.put('/profile', verifyToken, updateProfile);
router.get('/addresses', verifyToken, getAddresses);
router.post('/addresses', verifyToken, addAddress);
router.patch('/addresses/:id/default', verifyToken, setDefaultAddress);
router.delete('/addresses/:id', verifyToken, deleteAddress);

export default router;
