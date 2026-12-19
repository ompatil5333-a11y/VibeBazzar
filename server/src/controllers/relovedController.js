import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import * as relovedService from '../services/relovedService.js';
import { uploadRelovedImageToStorage } from '../services/relovedStorageService.js';
import { RELOVED_CITIES, RELOVED_CONDITIONS } from '../data/relovedCategories.js';
import {
  getJwtSecret,
  RELOVED_SESSION_COOKIE,
  revokeTokenJti,
  extractRelovedToken
} from '../middlewares/authMiddleware.js';

const signRelovedJwt = (user, rememberMe = true) => {
  const jti = `rl-${crypto.randomBytes(10).toString('hex')}`;
  return jwt.sign(
    {
      id: user.id,
      username: user.email,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || '',
      role: 'reloved_user',
      scope: 'reloved',
      jti
    },
    getJwtSecret(),
    { expiresIn: rememberMe ? '7d' : '1d' }
  );
};

const setRelovedCookie = (res, token, rememberMe = true) => {
  res.cookie(RELOVED_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: (rememberMe ? 7 : 1) * 24 * 60 * 60 * 1000
  });
};

// Separate VibeBazzar ReLoved User Authentication
export const signUpReloved = async (req, res) => {
  const result = await relovedService.signUpRelovedUser(req.body || {});
  if (!result.ok) {
    return res.status(result.status || 400).json({ success: false, message: result.message });
  }
  await relovedService.flushRelovedState();
  const rememberMe = req.body?.rememberMe !== false;
  const token = signRelovedJwt(result.user, rememberMe);
  setRelovedCookie(res, token, rememberMe);
  return res.status(201).json({
    success: true,
    user: result.user,
    token
  });
};

export const signInReloved = async (req, res) => {
  const result = await relovedService.signInRelovedUser(req.body || {});
  if (!result.ok) {
    return res.status(result.status || 401).json({ success: false, message: result.message });
  }
  const rememberMe = req.body?.rememberMe !== false;
  const token = signRelovedJwt(result.user, rememberMe);
  setRelovedCookie(res, token, rememberMe);
  return res.json({
    success: true,
    user: result.user,
    token
  });
};

export const logoutReloved = async (req, res) => {
  const rawToken = extractRelovedToken(req);
  if (rawToken) {
    try {
      const decoded = jwt.verify(rawToken, getJwtSecret());
      if (decoded?.jti) await revokeTokenJti(decoded.jti, decoded.exp);
    } catch {}
  }
  res.clearCookie(RELOVED_SESSION_COOKIE, { path: '/' });
  return res.json({ success: true, message: 'Signed out of VibeBazzar ReLoved cleanly.' });
};

export const getRelovedMe = (req, res) => {
  const stored = relovedService.getRelovedUserById(req.user.id);
  const profile = stored || {
    id: req.user.id,
    fullName: req.user.fullName || req.user.username || 'ReLoved Member',
    username: req.user.username || req.user.email,
    email: req.user.email || '',
    phone: req.user.phone || '',
    avatarUrl: '/assets/images/logo/vibe-3d-logo.jpg',
    role: 'reloved_user'
  };
  return res.json({ success: true, user: profile });
};

export const updateRelovedProfile = (req, res) => {
  const result = relovedService.updateRelovedUserProfile(req.user.id, req.body || {});
  return sendResult(res, result, 'user');
};

export const changeRelovedPassword = async (req, res) => {
  const result = await relovedService.changeRelovedUserPassword(req.user.id, req.body || {});
  return sendResult(res, result);
};

const sendResult = async (res, result, successKey = null, statusOnOk = 200) => {
  if (!result.ok) {
    return res.status(result.status || 400).json({
      success: false,
      message: result.message || 'Operation failed'
    });
  }
  if (res.req && res.req.method !== 'GET') {
    await relovedService.flushRelovedState();
  }
  const body = { success: true, ...result };
  delete body.ok;
  if (successKey && result[successKey] !== undefined) {
    body.data = result[successKey];
  }
  return res.status(statusOnOk).json(body);
};

// Public Discovery & Categories
export const getCategories = (req, res) => {
  res.json({
    success: true,
    data: relovedService.getCategories(false),
    conditions: RELOVED_CONDITIONS,
    cities: RELOVED_CITIES
  });
};

export const getHomepage = (req, res) => {
  const city = String(req.query.city || '');
  res.json({
    success: true,
    data: relovedService.getHomepageSections(city, req.user || null)
  });
};

export const searchListings = (req, res) => {
  const result = relovedService.searchListings(req.query, req.user || null);
  res.json({ success: true, data: result.items, pagination: result.pagination, facets: result.facets });
};

export const getSuggestions = (req, res) => {
  res.json({
    success: true,
    data: relovedService.getSearchSuggestions(req.query.q || '')
  });
};

export const getListingDetail = (req, res) => {
  const recordView = req.query.track !== '0';
  const result = relovedService.getListingById(
    req.params.id,
    req.user || null,
    recordView,
    req.ip || 'web'
  );
  if (!result.ok) {
    return res.status(result.status || 404).json({ success: false, message: result.message });
  }
  return res.json({ success: true, data: result });
};

export const getPublicSellerProfile = (req, res) => {
  const seller = relovedService.getSellerById(req.params.id);
  if (!seller || seller.verificationStatus === 'suspended') {
    return res.status(404).json({ success: false, message: 'Seller profile not found.' });
  }
  const listings = relovedService.searchListings({ sellerId: seller.id, limit: 40 }, req.user || null);
  const reviews = relovedService.getSellerReviews(seller.id);
  return res.json({
    success: true,
    data: {
      seller: relovedService.serializeSeller(seller, req.user || null),
      listings: listings.items,
      reviews
    }
  });
};

// Authenticated Seller Onboarding & Studio
export const getMySellerProfile = (req, res) => {
  const seller = relovedService.getSellerByUserId(req.user);
  return res.json({
    success: true,
    data: seller ? relovedService.serializeSeller(seller, req.user) : null
  });
};

export const registerOrUpdateSeller = (req, res) => {
  const result = relovedService.registerOrUpdateSeller(req.user, req.body || {});
  return sendResult(res, result, 'seller', result.created ? 201 : 200);
};

export const getSellerDashboard = (req, res) => {
  const result = relovedService.getSellerAnalytics(req.user);
  return sendResult(res, result);
};

// Image Upload to dedicated 'reloved-images' bucket
export const uploadRelovedImage = async (req, res) => {
  const { imageData, scope } = req.body || {};
  const result = await uploadRelovedImageToStorage({
    reqUser: req.user,
    rawDataUrl: imageData,
    scope: scope || 'listings'
  });
  return sendResult(res, result, null, 201);
};

// Listings CRUD
export const createListing = (req, res) => {
  const result = relovedService.createListing(req.user, req.body || {});
  return sendResult(res, result, 'listing', 201);
};

export const updateListing = (req, res) => {
  const result = relovedService.updateSellerListing(req.user, req.params.id, req.body || {});
  return sendResult(res, result, 'listing');
};

export const deleteListing = (req, res) => {
  const result = relovedService.deleteSellerListing(req.user, req.params.id);
  return sendResult(res, result);
};

// ReLoved Wishlist
export const getWishlist = (req, res) => {
  const items = relovedService.getUserWishlistListings(req.user);
  res.json({ success: true, data: items });
};

export const toggleWishlistItem = (req, res) => {
  const action = String(req.body?.action || 'toggle');
  const result = relovedService.toggleWishlist(req.user, req.params.listingId, action);
  return sendResult(res, result);
};

// Real-time Messaging & Moderation
export const getConversations = (req, res) => {
  const role = String(req.query.role || 'all');
  res.json({
    success: true,
    data: relovedService.getUserConversations(req.user, role)
  });
};

export const startConversation = (req, res) => {
  const { listingId, initialMessage } = req.body || {};
  const result = relovedService.getOrCreateConversation(req.user, listingId, initialMessage);
  return sendResult(res, result, 'conversation', result.created ? 201 : 200);
};

export const getConversationMessages = (req, res) => {
  const result = relovedService.getConversationMessages(req.user, req.params.id);
  return sendResult(res, result);
};

export const sendChatMessage = (req, res) => {
  const result = relovedService.sendMessage(req.user, req.params.id, req.body || {});
  return sendResult(res, result, 'message', 201);
};

export const toggleBlockConversation = (req, res) => {
  const block = req.body?.block !== false;
  const result = relovedService.blockConversation(req.user, req.params.id, block);
  return sendResult(res, result, 'conversation');
};

// Offers & Price Negotiation
export const createOffer = (req, res) => {
  const result = relovedService.createOffer(req.user, req.body || {});
  return sendResult(res, result, 'offer', 201);
};

export const getOffers = (req, res) => {
  const scope = String(req.query.scope || 'all');
  res.json({
    success: true,
    data: relovedService.listUserOffers(req.user, scope)
  });
};

export const respondToOffer = (req, res) => {
  const result = relovedService.respondOffer(req.user, req.params.id, req.body || {});
  return sendResult(res, result, 'offer');
};

// Transactions & Genuine Verified Reviews
export const createTransaction = (req, res) => {
  const result = relovedService.createTransaction(req.user, req.body || {});
  return sendResult(res, result, 'transaction', 201);
};

export const getTransactions = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listUserTransactions(req.user)
  });
};

export const updateTransaction = (req, res) => {
  const result = relovedService.updateTransactionStatus(req.user, req.params.id, req.body || {});
  return sendResult(res, result, 'transaction');
};

export const createReview = (req, res) => {
  const result = relovedService.createReview(req.user, req.body || {});
  return sendResult(res, result, 'review', 201);
};

export const replyReview = (req, res) => {
  const result = relovedService.replyToReview(req.user, req.params.id, req.body?.reply);
  return sendResult(res, result, 'review');
};

// Safety Reports & Buyer Account Summary
export const createReport = (req, res) => {
  const result = relovedService.createReport(req.user, req.body || {});
  return sendResult(res, result, 'report', 201);
};

export const getBuyerAccountSummary = (req, res) => {
  res.json({
    success: true,
    data: relovedService.getBuyerHubSummary(req.user)
  });
};

// Dedicated Marketplace Admin Endpoints (/api/reloved/admin/*)
export const getAdminOverview = async (req, res) => {
  const diagnostics = await relovedService.getBootstrapDiagnostics();
  res.json({
    success: true,
    data: {
      ...relovedService.getAdminOverview(),
      diagnostics
    }
  });
};

export const getAdminListings = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listListingsForAdmin(String(req.query.status || 'all'))
  });
};

export const moderateAdminListing = (req, res) => {
  const { action, note } = req.body || {};
  const result = relovedService.moderateListing(req.user, req.params.id, action, note);
  return sendResult(res, result, 'listing');
};

export const getAdminSellers = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listSellersForAdmin()
  });
};

export const updateAdminSellerStatus = (req, res) => {
  const { verificationStatus, note } = req.body || {};
  const result = relovedService.updateSellerVerificationStatus(
    req.user,
    req.params.id,
    verificationStatus,
    note
  );
  return sendResult(res, result, 'seller');
};

export const getAdminCategories = (req, res) => {
  res.json({
    success: true,
    data: relovedService.getCategories(true)
  });
};

export const upsertAdminCategory = (req, res) => {
  const result = relovedService.upsertCategory(req.user, req.body || {});
  return sendResult(res, result, 'category');
};

export const deleteAdminCategory = (req, res) => {
  const result = relovedService.deleteCategory(req.user, req.params.slug);
  return sendResult(res, result);
};

export const getAdminReports = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listReportsForAdmin()
  });
};

export const updateAdminReport = (req, res) => {
  const { status, resolutionNote } = req.body || {};
  const result = relovedService.updateReportStatus(req.user, req.params.id, status, resolutionNote);
  return sendResult(res, result, 'report');
};

export const getAdminReviews = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listReviewsForAdmin()
  });
};

export const toggleAdminReviewVisibility = (req, res) => {
  const { isHidden, reason } = req.body || {};
  const result = relovedService.toggleReviewVisibility(req.user, req.params.id, isHidden, reason);
  return sendResult(res, result, 'review');
};

export const getAdminDisputes = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listDisputesForAdmin()
  });
};

export const getAdminUsers = (req, res) => {
  res.json({
    success: true,
    data: relovedService.listUsersForAdmin()
  });
};

export const getAdminLogs = (req, res) => {
  res.json({
    success: true,
    data: relovedService.getModerationLogs()
  });
};
