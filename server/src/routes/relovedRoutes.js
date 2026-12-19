import express from 'express';
import {
  signUpReloved,
  signInReloved,
  logoutReloved,
  getRelovedMe,
  updateRelovedProfile,
  changeRelovedPassword,
  getCategories,
  getHomepage,
  searchListings,
  getSuggestions,
  getListingDetail,
  getPublicSellerProfile,
  getMySellerProfile,
  registerOrUpdateSeller,
  getSellerDashboard,
  uploadRelovedImage,
  createListing,
  updateListing,
  deleteListing,
  getWishlist,
  toggleWishlistItem,
  getConversations,
  startConversation,
  getConversationMessages,
  sendChatMessage,
  toggleBlockConversation,
  createOffer,
  getOffers,
  respondToOffer,
  createTransaction,
  getTransactions,
  updateTransaction,
  createReview,
  replyReview,
  createReport,
  getBuyerAccountSummary,
  getAdminOverview,
  getAdminListings,
  moderateAdminListing,
  getAdminSellers,
  updateAdminSellerStatus,
  getAdminCategories,
  upsertAdminCategory,
  deleteAdminCategory,
  getAdminReports,
  updateAdminReport,
  getAdminReviews,
  toggleAdminReviewVisibility,
  getAdminDisputes,
  getAdminUsers,
  getAdminLogs
} from '../controllers/relovedController.js';
import {
  verifyToken,
  verifyRelovedToken,
  optionalRelovedAuth,
  requireAdmin
} from '../middlewares/authMiddleware.js';
import { ensureRelovedStateLoaded } from '../services/relovedService.js';

const router = express.Router();

// Hydrate ReLoved durable storage state across serverless invocations before handling routes
router.use(async (req, res, next) => {
  try {
    await ensureRelovedStateLoaded(false);
  } catch {}
  next();
});

// Separate VibeBazzar ReLoved User Authentication
router.post('/auth/signup', signUpReloved);
router.post('/auth/signin', signInReloved);
router.post('/auth/logout', logoutReloved);
router.get('/auth/me', verifyRelovedToken, getRelovedMe);
router.put('/auth/profile', verifyRelovedToken, updateRelovedProfile);
router.put('/auth/change-password', verifyRelovedToken, changeRelovedPassword);

// Public Marketplace Discovery (strictly filters active & non-suspended listings)
router.get('/categories', getCategories);
router.get('/homepage', optionalRelovedAuth, getHomepage);
router.get('/listings', optionalRelovedAuth, searchListings);
router.get('/listings/suggestions', getSuggestions);
router.get('/listings/:id', optionalRelovedAuth, getListingDetail);
router.get('/sellers/:id/public', optionalRelovedAuth, getPublicSellerProfile);

// Authenticated Seller Onboarding & Studio (ReLoved user token)
router.get('/sellers/me', verifyRelovedToken, getMySellerProfile);
router.post('/sellers/register', verifyRelovedToken, registerOrUpdateSeller);
router.put('/sellers/me', verifyRelovedToken, registerOrUpdateSeller);
router.get('/seller/analytics', verifyRelovedToken, getSellerDashboard);

// Authenticated Media Upload (dedicated reloved-images bucket)
router.post('/listings/upload-image', verifyRelovedToken, uploadRelovedImage);

// Authenticated Listing Lifecycle
router.post('/listings', verifyRelovedToken, createListing);
router.put('/listings/:id', verifyRelovedToken, updateListing);
router.patch('/listings/:id', verifyRelovedToken, updateListing);
router.delete('/listings/:id', verifyRelovedToken, deleteListing);

// Authenticated Buyer Wishlist & Account Hub Summary
router.get('/wishlist', verifyRelovedToken, getWishlist);
router.post('/wishlist/:listingId', verifyRelovedToken, toggleWishlistItem);
router.delete('/wishlist/:listingId', verifyRelovedToken, (req, res) => {
  req.body = { ...(req.body || {}), action: 'remove' };
  return toggleWishlistItem(req, res);
});
router.get('/account/summary', verifyRelovedToken, getBuyerAccountSummary);

// Real-time Participant-only Conversations & Messages
router.get('/conversations', verifyRelovedToken, getConversations);
router.post('/conversations', verifyRelovedToken, startConversation);
router.get('/conversations/:id/messages', verifyRelovedToken, getConversationMessages);
router.post('/conversations/:id/messages', verifyRelovedToken, sendChatMessage);
router.post('/conversations/:id/block', verifyRelovedToken, toggleBlockConversation);

// Price Negotiation & Offers
router.post('/offers', verifyRelovedToken, createOffer);
router.get('/offers', verifyRelovedToken, getOffers);
router.patch('/offers/:id', verifyRelovedToken, respondToOffer);

// Transactions & Verified Seller Reviews
router.post('/transactions', verifyRelovedToken, createTransaction);
router.get('/transactions', verifyRelovedToken, getTransactions);
router.patch('/transactions/:id', verifyRelovedToken, updateTransaction);
router.post('/reviews', verifyRelovedToken, createReview);
router.patch('/reviews/:id/reply', verifyRelovedToken, replyReview);

// Safety Reports
router.post('/reports', verifyRelovedToken, createReport);

// Dedicated Marketplace Admin Panel (/api/reloved/admin/*) — strict Admin / Super Admin only
router.use('/admin', verifyToken, requireAdmin);
router.get('/admin/overview', getAdminOverview);
router.get('/admin/listings', getAdminListings);
router.patch('/admin/listings/:id/moderate', moderateAdminListing);
router.get('/admin/sellers', getAdminSellers);
router.patch('/admin/sellers/:id/status', updateAdminSellerStatus);
router.get('/admin/categories', getAdminCategories);
router.post('/admin/categories', upsertAdminCategory);
router.put('/admin/categories/:id', upsertAdminCategory);
router.delete('/admin/categories/:slug', deleteAdminCategory);
router.get('/admin/reports', getAdminReports);
router.patch('/admin/reports/:id', updateAdminReport);
router.get('/admin/reviews', getAdminReviews);
router.patch('/admin/reviews/:id/visibility', toggleAdminReviewVisibility);
router.get('/admin/disputes', getAdminDisputes);
router.get('/admin/users', getAdminUsers);
router.get('/admin/logs', getAdminLogs);

export default router;
