import express from 'express';
import {
  getAuthProviders,
  signUpCustomer,
  signInCustomer,
  resendConfirmation,
  forgotPassword,
  resetPassword,
  completeSessionCallback,
  register,
  login,
  adminLogin,
  getAdminSetupStatus,
  setupFirstSuperAdmin,
  getMe,
  updateProfile,
  uploadProfilePhoto,
  removeProfilePhoto,
  changePassword,
  deleteAccount,
  logoutSession,
  getAddresses,
  addAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
  getWishlist,
  syncWishlist,
  addWishlistItem,
  removeWishlistItem
} from '../controllers/authController.js';
import { verifyToken } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Supabase Auth Configuration & Customer Email + Password Authentication Routes
router.get('/providers', getAuthProviders);
router.post('/signup', signUpCustomer);
router.post('/signin', signInCustomer);
router.post('/resend-confirmation', resendConfirmation);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/callback', completeSessionCallback);
router.post('/logout', logoutSession);

// Compatibility Auth & Admin/Merchant Studio Routes
router.post('/register', register);
router.post('/login', login);
router.post('/admin/login', adminLogin);
router.get('/admin/setup-status', getAdminSetupStatus);
router.post('/admin/setup-super-admin', setupFirstSuperAdmin);

// Protected Customer Profile, Security, Address Book & Wishlist Routes
router.get('/me', verifyToken, getMe);
router.put('/profile', verifyToken, updateProfile);
router.post('/profile-photo', verifyToken, uploadProfilePhoto);
router.delete('/profile-photo', verifyToken, removeProfilePhoto);
router.post('/change-password', verifyToken, changePassword);
router.delete('/account', verifyToken, deleteAccount);

router.get('/addresses', verifyToken, getAddresses);
router.post('/addresses', verifyToken, addAddress);
router.put('/addresses/:id', verifyToken, updateAddress);
router.patch('/addresses/:id/default', verifyToken, setDefaultAddress);
router.delete('/addresses/:id', verifyToken, deleteAddress);

router.get('/wishlist', verifyToken, getWishlist);
router.post('/wishlist/sync', verifyToken, syncWishlist);
router.post('/wishlist/:productId', verifyToken, addWishlistItem);
router.delete('/wishlist/:productId', verifyToken, removeWishlistItem);

export default router;
