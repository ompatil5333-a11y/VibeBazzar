import express from 'express';
import {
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
import { verifyToken, optionalAuth, requireAdmin } from '../middlewares/authMiddleware.js';
import { ensureRelovedStateLoaded } from '../services/relovedService.js';

const router = express.Router();

// Hydrate ReLoved durable storage state across serverless invocations before handling routes
router.use(async (req, res, next) => {
  try {
    await ensureRelovedStateLoaded(req.method !== 'GET');
  } catch {}
  next();
});

// Public Marketplace Discovery (strictly filters active & non-suspended listings)
router.get('/categories', getCategories);
router.get('/homepage', optionalAuth, getHomepage);
router.get('/listings', optionalAuth, searchListings);
router.get('/listings/suggestions', getSuggestions);
router.get('/listings/:id', optionalAuth, getListingDetail);
router.get('/sellers/:id/public', optionalAuth, getPublicSellerProfile);

// Authenticated Seller Onboarding & Studio
router.get('/sellers/me', verifyToken, getMySellerProfile);
router.post('/sellers/register', verifyToken, registerOrUpdateSeller);
router.put('/sellers/me', verifyToken, registerOrUpdateSeller);
router.get('/seller/analytics', verifyToken, getSellerDashboard);

// Authenticated Media Upload (dedicated reloved-images bucket)
router.post('/listings/upload-image', verifyToken, uploadRelovedImage);

// Authenticated Listing Lifecycle
router.post('/listings', verifyToken, createListing);
router.put('/listings/:id', verifyToken, updateListing);
router.patch('/listings/:id', verifyToken, updateListing);
router.delete('/listings/:id', verifyToken, deleteListing);

// Authenticated Buyer Wishlist & Account Hub Summary
router.get('/wishlist', verifyToken, getWishlist);
router.post('/wishlist/:listingId', verifyToken, toggleWishlistItem);
router.delete('/wishlist/:listingId', verifyToken, (req, res) => {
  req.body = { ...(req.body || {}), action: 'remove' };
  return toggleWishlistItem(req, res);
});
router.get('/account/summary', verifyToken, getBuyerAccountSummary);

// Real-time Participant-only Conversations & Messages
router.get('/conversations', verifyToken, getConversations);
router.post('/conversations', verifyToken, startConversation);
router.get('/conversations/:id/messages', verifyToken, getConversationMessages);
router.post('/conversations/:id/messages', verifyToken, sendChatMessage);
router.post('/conversations/:id/block', verifyToken, toggleBlockConversation);

// Price Negotiation & Offers
router.post('/offers', verifyToken, createOffer);
router.get('/offers', verifyToken, getOffers);
router.patch('/offers/:id', verifyToken, respondToOffer);

// Transactions & Verified Seller Reviews
router.post('/transactions', verifyToken, createTransaction);
router.get('/transactions', verifyToken, getTransactions);
router.patch('/transactions/:id', verifyToken, updateTransaction);
router.post('/reviews', verifyToken, createReview);
router.patch('/reviews/:id/reply', verifyToken, replyReview);

// Safety Reports
router.post('/reports', verifyToken, createReport);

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
