import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  RELOVED_CATEGORIES,
  RELOVED_CONDITIONS,
  RELOVED_LISTING_STATUSES,
  RELOVED_VERIFICATION_STATUSES,
  PROHIBITED_KEYWORDS,
  INITIAL_RELOVED_SELLERS,
  INITIAL_RELOVED_LISTINGS
} from '../data/relovedCategories.js';

const clone = (val) => JSON.parse(JSON.stringify(val));
const genId = (prefix) => `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
const slugify = (text) =>
  String(text || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'item';

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

// ---------------------------------------------------------------------------
// Thread-safe In-Memory Store (Seeded & Synchronized Fallback Layer)
// ---------------------------------------------------------------------------
const createInitialMemoryState = () => ({
  categories: clone(RELOVED_CATEGORIES),
  sellers: clone(INITIAL_RELOVED_SELLERS),
  listings: clone(INITIAL_RELOVED_LISTINGS),
  favorites: [],
  conversations: [],
  messages: [],
  offers: [],
  transactions: [],
  reviews: [
    {
      id: 'rev-seed-1',
      transactionId: 'tx-seed-1',
      listingId: 'rl-1001',
      sellerId: 'seller-vb-101',
      buyerUserId: 900201,
      buyerName: 'Siddharth Verma',
      rating: 5,
      comment: 'Genuine sealed-like condition iPhone with original invoice verified in person.',
      sellerReply: 'Thank you Siddharth! Pleasure dealing with you.',
      sellerRepliedAt: '2026-12-11T10:15:00.000Z',
      isHidden: false,
      createdAt: '2026-12-11T09:30:00.000Z'
    }
  ],
  reports: [],
  views: [],
  moderationLogs: [],
  relovedUsers: [],
  nextRelovedUserId: 800001,
  usersRegistry: [
    { id: 900101, fullName: 'Aarav Mehta', email: 'aarav.tech@vibebazzar.in', role: 'customer' },
    { id: 900102, fullName: 'Meera Kapoor', email: 'meera.k@vibebazzar.in', role: 'customer' },
    { id: 900103, fullName: 'Rohan Deshmukh', email: 'rohan.auto@vibebazzar.in', role: 'customer' }
  ]
});

let mem = createInitialMemoryState();

const STATE_BUCKET = 'reloved-state';
const STATE_OBJECT_KEY = 'marketplace-db.json';
let stateBucketEnsured = false;
let lastHydratedAt = 0;
let hydrateInFlight = null;

export const resetRelovedMemoryStoreForTests = () => {
  mem = createInitialMemoryState();
  lastHydratedAt = 0;
};

const ensureStateBucket = async (supabase) => {
  if (stateBucketEnsured) return true;
  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    const exists = Array.isArray(buckets) && buckets.some((b) => b.name === STATE_BUCKET);
    if (!exists) {
      await supabase.storage.createBucket(STATE_BUCKET, { public: false });
    }
    stateBucketEnsured = true;
    return true;
  } catch {
    return false;
  }
};

const withTimeout = (promise, ms = 4500) =>
  Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve({ timedOut: true }), ms))
  ]);

export const ensureRelovedStateLoaded = async (force = false) => {
  if (isTestRuntime()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (!force && lastHydratedAt > 0 && Date.now() - lastHydratedAt < 20000) return;
  if (hydrateInFlight) return hydrateInFlight;

  hydrateInFlight = (async () => {
    try {
      const ok = await withTimeout(ensureStateBucket(supabase), 3000);
      if (ok !== true) {
        lastHydratedAt = Date.now();
        return;
      }
      const dl = await withTimeout(supabase.storage.from(STATE_BUCKET).download(STATE_OBJECT_KEY), 4500);
      if (!dl || dl.timedOut || dl.error || !dl.data) {
        lastHydratedAt = Date.now();
        return;
      }
      const rawText = await dl.data.text();
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        const base = createInitialMemoryState();
        mem = {
          ...base,
          ...parsed,
          categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : base.categories,
          sellers: Array.isArray(parsed.sellers) && parsed.sellers.length ? parsed.sellers : base.sellers,
          listings: Array.isArray(parsed.listings) && parsed.listings.length ? parsed.listings : base.listings,
          relovedUsers: Array.isArray(parsed.relovedUsers) ? parsed.relovedUsers : [],
          nextRelovedUserId: Number(parsed.nextRelovedUserId) || 800001
        };
      }
      lastHydratedAt = Date.now();
    } catch {
      lastHydratedAt = Date.now();
    } finally {
      hydrateInFlight = null;
    }
  })();

  return hydrateInFlight;
};

export const flushRelovedState = async () => {
  if (isTestRuntime()) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    const ok = await withTimeout(ensureStateBucket(supabase), 2500);
    if (ok !== true) return;
    const payload = Buffer.from(JSON.stringify(mem), 'utf8');
    await withTimeout(
      supabase.storage.from(STATE_BUCKET).upload(STATE_OBJECT_KEY, payload, {
        contentType: 'application/json',
        upsert: true
      }),
      4500
    );
    lastHydratedAt = Date.now();
  } catch {
    // Keep non-fatal fallback if remote storage temporarily fails
  }
};

const ensureKnownUser = (reqUser) => {
  if (!reqUser?.id) return;
  const idx = mem.usersRegistry.findIndex((u) => Number(u.id) === Number(reqUser.id));
  const entry = {
    id: reqUser.id,
    fullName: reqUser.fullName || reqUser.username || `User #${reqUser.id}`,
    email: reqUser.email || '',
    role: reqUser.role || 'customer'
  };
  if (idx === -1) mem.usersRegistry.push(entry);
  else mem.usersRegistry[idx] = { ...mem.usersRegistry[idx], ...entry };
};

// Best-effort remote Supabase REST mirror helper (non-blocking if tables are pending SQL migration)
let supabaseTablesAvailable = null;
const checkSupabaseRelovedTables = async () => {
  if (isTestRuntime()) return false;
  if (supabaseTablesAvailable !== null) return supabaseTablesAvailable;
  const supabase = getSupabaseClient();
  if (!supabase) {
    supabaseTablesAvailable = false;
    return false;
  }
  try {
    const { error } = await supabase.from('reloved_categories').select('slug').limit(1);
    supabaseTablesAvailable = !error;
    return supabaseTablesAvailable;
  } catch {
    supabaseTablesAvailable = false;
    return false;
  }
};

export const resetSupabaseAvailabilityCache = () => {
  supabaseTablesAvailable = null;
};

export const getBootstrapDiagnostics = async () => {
  let pgReady = false;
  try {
    const res = await pool.query("SELECT to_regclass('public.reloved_listings') AS tbl");
    pgReady = Boolean(res?.rows?.[0]?.tbl);
  } catch {
    pgReady = false;
  }

  let supabaseTablesReady = false;
  let storageBucketReady = false;
  const supabase = getSupabaseClient();
  if (supabase && !isTestRuntime()) {
    try {
      const { error } = await supabase.from('reloved_listings').select('id').limit(1);
      supabaseTablesReady = !error;
    } catch {
      supabaseTablesReady = false;
    }
    try {
      const { data: buckets } = await supabase.storage.listBuckets();
      storageBucketReady = Array.isArray(buckets) && buckets.some((b) => b.name === 'reloved-images');
    } catch {
      storageBucketReady = false;
    }
  }

  return {
    persistenceMode: pgReady
      ? 'postgresql'
      : supabaseTablesReady
      ? 'supabase_rest'
      : 'in_memory_fallback',
    postgresqlReady: pgReady,
    supabaseTablesReady,
    storageBucketReady,
    schemaFile: 'server/reloved_schema.sql'
  };
};

// Optional lightweight async sync when live PG/Supabase tables exist
const syncRecordToRemote = async (table, row, conflictCol = 'id') => {
  if (isTestRuntime()) return;
  try {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    if (await checkSupabaseRelovedTables()) {
      await supabase.from(table).upsert(row, { onConflict: conflictCol }).catch(() => {});
    }
  } catch {
    // Ignore mirror write error cleanly
  }
};

// ---------------------------------------------------------------------------
// Serializers (Respect Privacy & Never Fake Verification)
// ---------------------------------------------------------------------------
export const serializeSeller = (seller, reqUser = null) => {
  if (!seller) return null;
  const isOwnerOrAdmin =
    Boolean(reqUser) &&
    (Number(reqUser.id) === Number(seller.userId) ||
      ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase()));
  return {
    id: seller.id,
    userId: seller.userId,
    sellerName: seller.sellerName,
    profileImage: seller.profileImage || '/assets/images/logo/vibe-3d-logo.jpg',
    mobileNumber: isOwnerOrAdmin || seller.showContact ? seller.mobileNumber : '',
    maskedMobile:
      seller.mobileNumber && seller.mobileNumber.length > 4
        ? `******${seller.mobileNumber.slice(-4)}`
        : '',
    showContact: Boolean(seller.showContact),
    city: seller.city,
    state: seller.state,
    sellerType: seller.sellerType,
    description: seller.description || '',
    // STRICT: only true if verificationStatus === 'verified'
    isVerified: seller.verificationStatus === 'verified',
    verificationStatus: seller.verificationStatus,
    ratingAvg: Number(seller.ratingAvg || 0),
    ratingCount: Number(seller.ratingCount || 0),
    completedSales: Number(seller.completedSales || 0),
    responseTimeLabel: seller.responseTimeLabel || 'Usually replies within 2 hrs',
    createdAt: seller.createdAt
  };
};

export const serializeListing = (listing, reqUser = null) => {
  if (!listing) return null;
  const seller = mem.sellers.find((s) => s.id === listing.sellerId) || null;
  const category = mem.categories.find((c) => c.slug === listing.categorySlug) || null;
  const favSet = reqUser
    ? new Set(
        mem.favorites
          .filter((f) => Number(f.userId) === Number(reqUser.id))
          .map((f) => f.listingId)
      )
    : new Set();

  const images = Array.isArray(listing.images) && listing.images.length
    ? listing.images
    : listing.coverImage
    ? [{ id: `${listing.id}-cover`, imageUrl: listing.coverImage, displayOrder: 0, isCover: true }]
    : [];

  return {
    ...listing,
    categoryName: category?.name || listing.categorySlug,
    images,
    coverImage: images.find((i) => i.isCover)?.imageUrl || images[0]?.imageUrl || listing.coverImage || '',
    isWishlisted: favSet.has(listing.id),
    seller: serializeSeller(seller, reqUser)
  };
};

// ---------------------------------------------------------------------------
// Categories (16 Primary + Admin CRUD)
// ---------------------------------------------------------------------------
export const getCategories = (includeInactive = false) => {
  const counts = {};
  for (const l of mem.listings) {
    if (l.status === 'active') {
      counts[l.categorySlug] = (counts[l.categorySlug] || 0) + 1;
    }
  }
  return mem.categories
    .filter((c) => includeInactive || c.is_active !== false)
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .map((c) => ({
      ...c,
      activeCount: counts[c.slug] || 0
    }));
};

export const getCategoryBySlug = (slug) =>
  mem.categories.find((c) => c.slug === String(slug || '').toLowerCase()) || null;

export const upsertCategory = (adminUser, payload) => {
  const name = String(payload.name || '').trim();
  if (!name) return { ok: false, status: 400, message: 'Category name is required.' };
  const slug = slugify(payload.slug || name);
  const existingIdx = mem.categories.findIndex((c) => c.slug === slug || Number(c.id) === Number(payload.id));
  const record = {
    id: existingIdx !== -1 ? mem.categories[existingIdx].id : mem.categories.length + 1,
    slug,
    name,
    icon: payload.icon || 'Tag',
    description: String(payload.description || ''),
    subcategories: Array.isArray(payload.subcategories) ? payload.subcategories : [],
    spec_fields: Array.isArray(payload.spec_fields) ? payload.spec_fields : [],
    is_active: payload.is_active !== undefined ? Boolean(payload.is_active) : true,
    sort_order: Number(payload.sort_order ?? mem.categories.length + 1)
  };
  if (existingIdx !== -1) mem.categories[existingIdx] = record;
  else mem.categories.push(record);
  logModerationAction(adminUser, existingIdx !== -1 ? 'update_category' : 'create_category', 'category', slug, '');
  return { ok: true, category: record };
};

export const deleteCategory = (adminUser, slug) => {
  const idx = mem.categories.findIndex((c) => c.slug === slug || String(c.id) === String(slug));
  if (idx === -1) return { ok: false, status: 404, message: 'Category not found.' };
  const [removed] = mem.categories.splice(idx, 1);
  logModerationAction(adminUser, 'delete_category', 'category', removed.slug, 'Removed by admin');
  return { ok: true };
};

// ---------------------------------------------------------------------------
// Sellers (1 per user, explicit verification workflow)
// ---------------------------------------------------------------------------
export const getSellerByUserId = (userIdOrUser) => {
  if (!userIdOrUser) return null;
  const uid = typeof userIdOrUser === 'object' ? userIdOrUser.id : userIdOrUser;
  const email =
    typeof userIdOrUser === 'object' && userIdOrUser.email
      ? String(userIdOrUser.email).trim().toLowerCase()
      : '';
  return (
    mem.sellers.find(
      (s) =>
        (uid !== undefined && uid !== null && String(s.userId) === String(uid)) ||
        (email && s.userEmail && String(s.userEmail).toLowerCase() === email)
    ) || null
  );
};

export const getSellerById = (sellerId) =>
  mem.sellers.find((s) => s.id === sellerId || String(s.userId) === String(sellerId)) || null;

export const registerOrUpdateSeller = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const sellerName = String(payload.sellerName || reqUser.fullName || reqUser.username || '').trim();
  const city = String(payload.city || '').trim();
  const state = String(payload.state || '').trim();
  const mobileNumber = String(payload.mobileNumber || '').trim();
  const sellerType = payload.sellerType === 'business' ? 'business' : 'individual';

  if (sellerName.length < 2) {
    return { ok: false, status: 400, message: 'Seller name must be at least 2 characters.' };
  }
  if (!city) {
    return { ok: false, status: 400, message: 'City is required to become a seller.' };
  }

  const existing = getSellerByUserId(reqUser);
  if (existing) {
    if (existing.verificationStatus === 'suspended') {
      return { ok: false, status: 403, message: 'Your seller account is suspended. Contact ReLoved Support.' };
    }
    existing.userId = reqUser.id;
    if (reqUser.email) existing.userEmail = String(reqUser.email).trim().toLowerCase();
    existing.sellerName = sellerName;
    existing.city = city;
    existing.state = state || existing.state;
    if (mobileNumber) existing.mobileNumber = mobileNumber;
    if (payload.profileImage) existing.profileImage = payload.profileImage;
    if (payload.description !== undefined) existing.description = String(payload.description || '').slice(0, 800);
    if (payload.sellerType) existing.sellerType = sellerType;
    if (payload.showContact !== undefined) existing.showContact = Boolean(payload.showContact);
    if (payload.requestVerification === true && existing.verificationStatus === 'not_verified') {
      existing.verificationStatus = 'verification_pending';
    }
    existing.updatedAt = new Date().toISOString();
    return { ok: true, created: false, seller: serializeSeller(existing, reqUser) };
  }

  const newSeller = {
    id: genId('seller'),
    userId: reqUser.id,
    userEmail: reqUser.email ? String(reqUser.email).trim().toLowerCase() : '',
    sellerName,
    profileImage: payload.profileImage || '/assets/images/logo/vibe-3d-logo.jpg',
    mobileNumber,
    city,
    state,
    sellerType,
    description: String(payload.description || '').slice(0, 800),
    // STRICT: Never start verified without admin review
    verificationStatus: payload.requestVerification ? 'verification_pending' : 'not_verified',
    showContact: Boolean(payload.showContact),
    ratingAvg: 0,
    ratingCount: 0,
    completedSales: 0,
    responseTimeLabel: 'Usually replies within 2 hrs',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  mem.sellers.push(newSeller);
  syncRecordToRemote('reloved_seller_profiles', {
    id: newSeller.id,
    user_id: newSeller.userId,
    seller_name: newSeller.sellerName,
    profile_image: newSeller.profileImage,
    mobile_number: newSeller.mobileNumber,
    city: newSeller.city,
    state: newSeller.state,
    seller_type: newSeller.sellerType,
    description: newSeller.description,
    verification_status: newSeller.verificationStatus,
    show_contact: newSeller.showContact
  });

  return { ok: true, created: true, seller: serializeSeller(newSeller, reqUser) };
};

export const listVerifiedSellers = (limit = 6) =>
  mem.sellers
    .filter((s) => s.verificationStatus === 'verified')
    .sort((a, b) => Number(b.ratingAvg || 0) - Number(a.ratingAvg || 0))
    .slice(0, limit)
    .map((s) => serializeSeller(s));

// ---------------------------------------------------------------------------
// Listings Discovery, Creation, Moderation & Lifecycle
// ---------------------------------------------------------------------------
const containsProhibitedContent = (text) => {
  const lower = String(text || '').toLowerCase();
  return PROHIBITED_KEYWORDS.find((kw) => lower.includes(kw)) || null;
};

export const createListing = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const seller = getSellerByUserId(reqUser);
  if (!seller) {
    return {
      ok: false,
      status: 403,
      message: 'Please complete Become a Seller registration before posting a listing.'
    };
  }
  if (seller.verificationStatus === 'suspended') {
    return {
      ok: false,
      status: 403,
      message: 'Your seller account is currently suspended from creating listings.'
    };
  }

  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();
  const categorySlug = String(payload.categorySlug || '').trim().toLowerCase();
  const sellingPrice = Number(payload.sellingPrice);
  const originalPrice =
    payload.originalPrice !== undefined && payload.originalPrice !== '' && payload.originalPrice !== null
      ? Number(payload.originalPrice)
      : null;
  const condition = String(payload.condition || '').trim();

  if (title.length < 4) {
    return { ok: false, status: 400, message: 'Product title must be at least 4 characters.' };
  }
  if (!getCategoryBySlug(categorySlug)) {
    return { ok: false, status: 400, message: 'Please choose a valid marketplace category.' };
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
    return { ok: false, status: 400, message: 'Valid selling price is required.' };
  }
  if (!RELOVED_CONDITIONS.includes(condition)) {
    return {
      ok: false,
      status: 400,
      message: `Condition must be one of: ${RELOVED_CONDITIONS.join(', ')}`
    };
  }

  const flagged = containsProhibitedContent(`${title} ${description}`);
  if (flagged) {
    return {
      ok: false,
      status: 400,
      message: `Listing violates ReLoved safety guidelines (prohibited keyword: "${flagged}").`
    };
  }

  const rawImages = Array.isArray(payload.images) ? payload.images.slice(0, 10) : [];
  if (payload.images && payload.images.length > 10) {
    return { ok: false, status: 400, message: 'A maximum of 10 images is allowed per listing.' };
  }
  const normalizedImages = rawImages
    .filter((img) => img && (img.imageUrl || typeof img === 'string'))
    .map((img, idx) => ({
      id: genId('img'),
      imageUrl: typeof img === 'string' ? img : img.imageUrl,
      storagePath: typeof img === 'object' ? img.storagePath || '' : '',
      displayOrder: idx,
      isCover: Boolean(typeof img === 'object' ? img.isCover : idx === 0)
    }));

  if (normalizedImages.length && !normalizedImages.some((i) => i.isCover)) {
    normalizedImages[0].isCover = true;
  }

  const requestedStatus = payload.saveAsDraft ? 'draft' : 'pending_approval';
  const now = new Date().toISOString();
  const newListing = {
    id: genId('rl'),
    sellerId: seller.id,
    sellerUserId: reqUser.id,
    title,
    slug: `${slugify(title)}-${Date.now().toString(36)}`,
    categorySlug,
    subcategory: String(payload.subcategory || '').trim(),
    brand: String(payload.brand || payload.specs?.brand || '').trim(),
    model: String(payload.model || payload.specs?.model || '').trim(),
    description,
    sellingPrice,
    originalPrice,
    isNegotiable: payload.isNegotiable !== undefined ? Boolean(payload.isNegotiable) : true,
    condition,
    purchaseYear: payload.purchaseYear ? Number(payload.purchaseYear) : null,
    warrantyInfo: String(payload.warrantyInfo || '').trim(),
    specs: payload.specs && typeof payload.specs === 'object' ? payload.specs : {},
    city: String(payload.city || seller.city || '').trim(),
    state: String(payload.state || seller.state || '').trim(),
    locality: String(payload.locality || '').trim(),
    pincode: String(payload.pincode || '').trim(),
    deliveryAvailable: Boolean(payload.deliveryAvailable),
    pickupAvailable: payload.pickupAvailable !== undefined ? Boolean(payload.pickupAvailable) : true,
    coverImage:
      normalizedImages.find((i) => i.isCover)?.imageUrl ||
      normalizedImages[0]?.imageUrl ||
      '/assets/images/logo/vibe-3d-logo.jpg',
    images: normalizedImages,
    // STRICT MODERATION RULE: User submissions NEVER start active automatically
    status: requestedStatus,
    moderationNote: '',
    isFeatured: false,
    viewsCount: 0,
    favoritesCount: 0,
    inquiriesCount: 0,
    createdAt: now,
    updatedAt: now
  };

  mem.listings.unshift(newListing);
  return { ok: true, listing: serializeListing(newListing, reqUser) };
};

export const updateSellerListing = (reqUser, listingId, payload) => {
  const listing = mem.listings.find((l) => l.id === listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };

  const isOwner = Number(listing.sellerUserId) === Number(reqUser.id);
  const isAdmin = ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase());
  if (!isOwner && !isAdmin) {
    return { ok: false, status: 403, message: 'You can only modify your own listings.' };
  }

  // Seller lifecycle toggles without allowing self-approval!
  if (payload.status && payload.status !== listing.status) {
    const target = String(payload.status).trim().toLowerCase();
    if (!isAdmin) {
      if (target === 'active' && ['pending_approval', 'rejected', 'draft', 'expired'].includes(listing.status)) {
        return {
          ok: false,
          status: 403,
          message: 'Listings must be approved by a ReLoved Admin before going active.'
        };
      }
      if (!['paused', 'sold', 'draft', 'pending_approval', 'active'].includes(target)) {
        return { ok: false, status: 400, message: 'Invalid status transition.' };
      }
    }
    listing.status = target;
  }

  if (payload.title !== undefined) {
    const t = String(payload.title || '').trim();
    if (t.length < 4) return { ok: false, status: 400, message: 'Title must be at least 4 characters.' };
    const flagged = containsProhibitedContent(t);
    if (flagged) return { ok: false, status: 400, message: `Prohibited keyword "${flagged}".` };
    listing.title = t;
  }
  if (payload.description !== undefined) {
    const flagged = containsProhibitedContent(payload.description);
    if (flagged) return { ok: false, status: 400, message: `Prohibited keyword "${flagged}".` };
    listing.description = String(payload.description || '').trim();
  }
  if (payload.sellingPrice !== undefined) listing.sellingPrice = Number(payload.sellingPrice);
  if (payload.originalPrice !== undefined) {
    listing.originalPrice = payload.originalPrice ? Number(payload.originalPrice) : null;
  }
  if (payload.isNegotiable !== undefined) listing.isNegotiable = Boolean(payload.isNegotiable);
  if (payload.condition && RELOVED_CONDITIONS.includes(payload.condition)) listing.condition = payload.condition;
  if (payload.categorySlug && getCategoryBySlug(payload.categorySlug)) listing.categorySlug = payload.categorySlug;
  if (payload.subcategory !== undefined) listing.subcategory = String(payload.subcategory || '');
  if (payload.brand !== undefined) listing.brand = String(payload.brand || '');
  if (payload.model !== undefined) listing.model = String(payload.model || '');
  if (payload.city !== undefined) listing.city = String(payload.city || '');
  if (payload.state !== undefined) listing.state = String(payload.state || '');
  if (payload.locality !== undefined) listing.locality = String(payload.locality || '');
  if (payload.deliveryAvailable !== undefined) listing.deliveryAvailable = Boolean(payload.deliveryAvailable);
  if (payload.pickupAvailable !== undefined) listing.pickupAvailable = Boolean(payload.pickupAvailable);
  if (payload.specs && typeof payload.specs === 'object') {
    listing.specs = { ...listing.specs, ...payload.specs };
  }
  if (Array.isArray(payload.images)) {
    if (payload.images.length > 10) {
      return { ok: false, status: 400, message: 'Maximum 10 images per listing.' };
    }
    listing.images = payload.images.map((img, idx) => ({
      id: img.id || genId('img'),
      imageUrl: typeof img === 'string' ? img : img.imageUrl,
      storagePath: img.storagePath || '',
      displayOrder: idx,
      isCover: Boolean(img.isCover)
    }));
    if (listing.images.length && !listing.images.some((i) => i.isCover)) {
      listing.images[0].isCover = true;
    }
    listing.coverImage =
      listing.images.find((i) => i.isCover)?.imageUrl || listing.images[0]?.imageUrl || listing.coverImage;
  }

  // Re-submitting draft or editing rejected listing goes to pending_approval
  if (payload.submitForApproval && !isAdmin) {
    listing.status = 'pending_approval';
  }

  listing.updatedAt = new Date().toISOString();
  return { ok: true, listing: serializeListing(listing, reqUser) };
};

export const deleteSellerListing = (reqUser, listingId) => {
  const idx = mem.listings.findIndex((l) => l.id === listingId);
  if (idx === -1) return { ok: false, status: 404, message: 'Listing not found.' };
  const listing = mem.listings[idx];
  const isOwner = Number(listing.sellerUserId) === Number(reqUser.id);
  const isAdmin = ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase());
  if (!isOwner && !isAdmin) {
    return { ok: false, status: 403, message: 'You can only delete your own listings.' };
  }
  mem.listings.splice(idx, 1);
  if (isAdmin) {
    logModerationAction(reqUser, 'delete_listing', 'listing', listingId, listing.title);
  }
  return { ok: true };
};

export const searchListings = (queryParams = {}, reqUser = null) => {
  const {
    q = '',
    category = '',
    subcategory = '',
    minPrice,
    maxPrice,
    city = '',
    state = '',
    condition = '',
    brand = '',
    minYear,
    sellerType = '',
    sort = 'recent',
    page = 1,
    limit = 24,
    sellerId = '',
    includeOwn = false
  } = queryParams;

  let items = mem.listings.filter((l) => {
    const seller = mem.sellers.find((s) => s.id === l.sellerId);
    if (seller?.verificationStatus === 'suspended') return false;
    if (includeOwn && reqUser && Number(l.sellerUserId) === Number(reqUser.id)) {
      return true;
    }
    return l.status === 'active';
  });

  if (sellerId) {
    items = items.filter((l) => l.sellerId === sellerId || String(l.sellerUserId) === String(sellerId));
  }

  if (category && category !== 'all') {
    const catSlug = String(category).trim().toLowerCase();
    items = items.filter((l) => l.categorySlug === catSlug);
  }

  if (subcategory) {
    const sub = String(subcategory).trim().toLowerCase();
    items = items.filter((l) => String(l.subcategory || '').toLowerCase() === sub);
  }

  if (q && String(q).trim()) {
    const term = String(q).trim().toLowerCase();
    items = items.filter((l) => {
      const cat = getCategoryBySlug(l.categorySlug);
      const hay = [
        l.title,
        l.brand,
        l.model,
        l.subcategory,
        cat?.name,
        l.city,
        l.locality,
        l.description
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    });
  }

  if (minPrice !== undefined && minPrice !== '') {
    const minP = Number(minPrice);
    if (Number.isFinite(minP)) items = items.filter((l) => Number(l.sellingPrice) >= minP);
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    const maxP = Number(maxPrice);
    if (Number.isFinite(maxP)) items = items.filter((l) => Number(l.sellingPrice) <= maxP);
  }

  if (city && city !== 'All India') {
    const c = String(city).trim().toLowerCase();
    items = items.filter(
      (l) =>
        String(l.city || '').toLowerCase().includes(c) ||
        String(l.locality || '').toLowerCase().includes(c)
    );
  }

  if (state) {
    const st = String(state).trim().toLowerCase();
    items = items.filter((l) => String(l.state || '').toLowerCase().includes(st));
  }

  if (condition) {
    const cond = String(condition).trim().toLowerCase();
    items = items.filter((l) => String(l.condition || '').toLowerCase() === cond);
  }

  if (brand) {
    const br = String(brand).trim().toLowerCase();
    items = items.filter((l) => String(l.brand || '').toLowerCase().includes(br));
  }

  if (minYear) {
    const yr = Number(minYear);
    if (Number.isFinite(yr)) {
      items = items.filter((l) => {
        const lYear = Number(l.specs?.manufacturingYear || l.purchaseYear || 0);
        return lYear >= yr;
      });
    }
  }

  if (sellerType) {
    items = items.filter((l) => {
      const seller = mem.sellers.find((s) => s.id === l.sellerId);
      return seller?.sellerType === sellerType;
    });
  }

  // Sorting
  items = [...items];
  switch (sort) {
    case 'price_asc':
    case 'lowest_price':
      items.sort((a, b) => Number(a.sellingPrice) - Number(b.sellingPrice));
      break;
    case 'price_desc':
    case 'highest_price':
      items.sort((a, b) => Number(b.sellingPrice) - Number(a.sellingPrice));
      break;
    case 'most_viewed':
      items.sort((a, b) => Number(b.viewsCount || 0) - Number(a.viewsCount || 0));
      break;
    case 'nearest': {
      const prefCity = String(city || '').toLowerCase();
      items.sort((a, b) => {
        const aMatch = prefCity && String(a.city || '').toLowerCase() === prefCity ? 1 : 0;
        const bMatch = prefCity && String(b.city || '').toLowerCase() === prefCity ? 1 : 0;
        if (bMatch !== aMatch) return bMatch - aMatch;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
      break;
    }
    case 'recent':
    default:
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      break;
  }

  const total = items.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(60, Math.max(1, Number(limit) || 24));
  const paged = items.slice((pageNum - 1) * pageSize, pageNum * pageSize);

  const availableBrands = [...new Set(items.map((l) => l.brand).filter(Boolean))].sort();

  return {
    items: paged.map((l) => serializeListing(l, reqUser)),
    pagination: {
      page: pageNum,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    },
    facets: {
      brands: availableBrands
    }
  };
};

export const getSearchSuggestions = (q = '') => {
  const term = String(q || '').trim().toLowerCase();
  const active = mem.listings.filter((l) => l.status === 'active');
  if (!term) {
    return {
      listings: active.slice(0, 5).map((l) => ({
        id: l.id,
        title: l.title,
        brand: l.brand,
        city: l.city,
        sellingPrice: l.sellingPrice,
        coverImage: l.coverImage,
        categorySlug: l.categorySlug
      })),
      categories: mem.categories.slice(0, 4).map((c) => ({ slug: c.slug, name: c.name })),
      popularSearches: ['iPhone 15 Pro', 'MacBook Air M2', 'Classic 350', 'PS5', 'Sofa', 'Sony XM5']
    };
  }

  const matchedListings = active
    .filter((l) =>
      [l.title, l.brand, l.model, l.city, l.categorySlug]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
    .slice(0, 6)
    .map((l) => ({
      id: l.id,
      title: l.title,
      brand: l.brand,
      city: l.city,
      sellingPrice: l.sellingPrice,
      coverImage: l.coverImage,
      categorySlug: l.categorySlug
    }));

  const matchedCategories = mem.categories
    .filter((c) => c.name.toLowerCase().includes(term) || c.slug.includes(term))
    .slice(0, 4)
    .map((c) => ({ slug: c.slug, name: c.name }));

  return {
    listings: matchedListings,
    categories: matchedCategories,
    popularSearches: ['iPhone 15 Pro', 'MacBook Air M2', 'Classic 350', 'PS5', 'Sofa']
  };
};

export const getListingById = (listingId, reqUser = null, recordView = false, viewerKey = '') => {
  const listing = mem.listings.find((l) => l.id === listingId || l.slug === listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };

  const isOwner = reqUser && Number(listing.sellerUserId) === Number(reqUser.id);
  const isAdmin = reqUser && ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase());

  if (!['active', 'sold'].includes(listing.status) && !isOwner && !isAdmin) {
    return { ok: false, status: 404, message: 'This listing is not publicly available.' };
  }

  if (recordView && !isOwner) {
    listing.viewsCount = Number(listing.viewsCount || 0) + 1;
    mem.views.unshift({
      id: genId('vw'),
      listingId: listing.id,
      viewerUserId: reqUser?.id || null,
      viewerKey: viewerKey || (reqUser ? `user-${reqUser.id}` : 'anon'),
      viewedAt: new Date().toISOString()
    });
    if (mem.views.length > 500) mem.views.length = 500;
  }

  const serialized = serializeListing(listing, reqUser);
  const sellerOtherListings = mem.listings
    .filter((l) => l.sellerId === listing.sellerId && l.id !== listing.id && l.status === 'active')
    .slice(0, 4)
    .map((l) => serializeListing(l, reqUser));

  const similarListings = mem.listings
    .filter((l) => l.categorySlug === listing.categorySlug && l.id !== listing.id && l.status === 'active')
    .slice(0, 6)
    .map((l) => serializeListing(l, reqUser));

  const reviews = getSellerReviews(listing.sellerId);

  return {
    ok: true,
    listing: serialized,
    sellerOtherListings,
    similarListings,
    sellerReviews: reviews
  };
};

export const getHomepageSections = (city = '', reqUser = null) => {
  const active = mem.listings
    .filter((l) => {
      if (l.status !== 'active') return false;
      const seller = mem.sellers.find((s) => s.id === l.sellerId);
      return seller?.verificationStatus !== 'suspended';
    })
    .map((l) => serializeListing(l, reqUser));

  const cleanCity = String(city || '').trim().toLowerCase();
  const nearYou = cleanCity && cleanCity !== 'all india'
    ? active.filter((l) => String(l.city || '').toLowerCase().includes(cleanCity))
    : active.slice(0, 6);

  const recentIds = reqUser
    ? [...new Set(mem.views.filter((v) => Number(v.viewerUserId) === Number(reqUser.id)).map((v) => v.listingId))]
    : [...new Set(mem.views.map((v) => v.listingId))];
  const recentlyViewed = recentIds
    .map((id) => active.find((l) => l.id === id))
    .filter(Boolean)
    .slice(0, 6);

  const bestDeals = [...active]
    .filter((l) => Number(l.originalPrice || 0) > Number(l.sellingPrice || 0))
    .sort((a, b) => {
      const da = (a.originalPrice - a.sellingPrice) / a.originalPrice;
      const db = (b.originalPrice - b.sellingPrice) / b.originalPrice;
      return db - da;
    })
    .slice(0, 6);

  return {
    categories: getCategories(false),
    featuredListings: active.filter((l) => l.isFeatured).slice(0, 6),
    productsNearYou: (nearYou.length ? nearYou : active).slice(0, 6),
    recentlyAdded: [...active].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8),
    bestDeals,
    popularElectronics: active.filter((l) => ['mobiles', 'laptops', 'tablets', 'computers', 'electronics', 'watches'].includes(l.categorySlug)).slice(0, 6),
    vehiclesAndBikes: active.filter((l) => ['cars', 'bikes-scooters'].includes(l.categorySlug)).slice(0, 6),
    furnitureAndHome: active.filter((l) => ['furniture', 'home-appliances'].includes(l.categorySlug)).slice(0, 6),
    fashionAndAccessories: active.filter((l) => ['fashion', 'watches'].includes(l.categorySlug)).slice(0, 6),
    gamingAndEntertainment: active.filter((l) => ['gaming', 'books', 'sports-equipment'].includes(l.categorySlug)).slice(0, 6),
    verifiedSellers: listVerifiedSellers(6),
    recentlyViewed: recentlyViewed.length ? recentlyViewed : active.slice(0, 4)
  };
};

// ---------------------------------------------------------------------------
// Favorites / Wishlist
// ---------------------------------------------------------------------------
export const toggleWishlist = (reqUser, listingId, action = 'toggle') => {
  const listing = mem.listings.find((l) => l.id === listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };

  const existingIdx = mem.favorites.findIndex(
    (f) => Number(f.userId) === Number(reqUser.id) && f.listingId === listingId
  );

  let wishlisted = false;
  if (action === 'remove' || (action === 'toggle' && existingIdx !== -1)) {
    if (existingIdx !== -1) {
      mem.favorites.splice(existingIdx, 1);
      listing.favoritesCount = Math.max(0, Number(listing.favoritesCount || 0) - 1);
    }
    wishlisted = false;
  } else {
    if (existingIdx === -1) {
      mem.favorites.push({
        id: genId('fav'),
        userId: reqUser.id,
        listingId,
        createdAt: new Date().toISOString()
      });
      listing.favoritesCount = Number(listing.favoritesCount || 0) + 1;
    }
    wishlisted = true;
  }

  return { ok: true, wishlisted, favoritesCount: listing.favoritesCount };
};

export const getUserWishlistListings = (reqUser) => {
  const favIds = new Set(
    mem.favorites.filter((f) => Number(f.userId) === Number(reqUser.id)).map((f) => f.listingId)
  );
  return mem.listings
    .filter((l) => favIds.has(l.id))
    .map((l) => serializeListing(l, reqUser));
};

// ---------------------------------------------------------------------------
// Conversations & Real-time Messages
// ---------------------------------------------------------------------------
const serializeConversation = (conv, reqUser) => {
  const listing = mem.listings.find((l) => l.id === conv.listingId) || null;
  const buyer = mem.usersRegistry.find((u) => Number(u.id) === Number(conv.buyerUserId)) || {
    id: conv.buyerUserId,
    fullName: `Buyer #${conv.buyerUserId}`
  };
  const sellerProfile = mem.sellers.find((s) => Number(s.userId) === Number(conv.sellerUserId));
  const isBuyer = reqUser && Number(reqUser.id) === Number(conv.buyerUserId);

  return {
    ...conv,
    listing: listing
      ? {
          id: listing.id,
          title: listing.title,
          sellingPrice: listing.sellingPrice,
          coverImage: listing.coverImage,
          status: listing.status,
          city: listing.city,
          isNegotiable: listing.isNegotiable
        }
      : null,
    buyerName: buyer.fullName,
    sellerName: sellerProfile?.sellerName || `Seller #${conv.sellerUserId}`,
    sellerVerified: sellerProfile?.verificationStatus === 'verified',
    sellerImage: sellerProfile?.profileImage || '/assets/images/logo/vibe-3d-logo.jpg',
    unreadCount: isBuyer ? conv.buyerUnread : conv.sellerUnread,
    roleInChat: isBuyer ? 'buyer' : 'seller'
  };
};

export const getOrCreateConversation = (reqUser, listingId, initialMessage = '') => {
  ensureKnownUser(reqUser);
  const listing = mem.listings.find((l) => l.id === listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };
  if (listing.status !== 'active') {
    return { ok: false, status: 400, message: 'Chat is only available for active listings.' };
  }
  if (Number(listing.sellerUserId) === Number(reqUser.id)) {
    return { ok: false, status: 400, message: 'You cannot start a buyer chat on your own listing.' };
  }

  let conv = mem.conversations.find(
    (c) =>
      c.listingId === listing.id &&
      Number(c.buyerUserId) === Number(reqUser.id) &&
      Number(c.sellerUserId) === Number(listing.sellerUserId)
  );

  let created = false;
  if (!conv) {
    created = true;
    const now = new Date().toISOString();
    conv = {
      id: genId('conv'),
      listingId: listing.id,
      buyerUserId: reqUser.id,
      sellerUserId: listing.sellerUserId,
      status: 'active',
      blockedByUserId: null,
      lastMessagePreview: '',
      lastMessageAt: now,
      buyerUnread: 0,
      sellerUnread: 0,
      createdAt: now,
      updatedAt: now
    };
    mem.conversations.unshift(conv);
    listing.inquiriesCount = Number(listing.inquiriesCount || 0) + 1;
  }

  if (initialMessage && String(initialMessage).trim()) {
    sendMessage(reqUser, conv.id, { content: initialMessage.trim(), messageType: 'text' });
  }

  return { ok: true, created, conversation: serializeConversation(conv, reqUser) };
};

export const getUserConversations = (reqUser, roleFilter = 'all') => {
  const list = mem.conversations.filter((c) => {
    const isBuyer = Number(c.buyerUserId) === Number(reqUser.id);
    const isSeller = Number(c.sellerUserId) === Number(reqUser.id);
    if (roleFilter === 'seller') return isSeller;
    if (roleFilter === 'buyer') return isBuyer;
    return isBuyer || isSeller;
  });
  return list
    .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt))
    .map((c) => serializeConversation(c, reqUser));
};

export const getConversationMessages = (reqUser, conversationId) => {
  const conv = mem.conversations.find((c) => c.id === conversationId);
  if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };

  const isBuyer = Number(conv.buyerUserId) === Number(reqUser.id);
  const isSeller = Number(conv.sellerUserId) === Number(reqUser.id);
  const isAdmin = ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase());

  if (!isBuyer && !isSeller && !isAdmin) {
    return { ok: false, status: 403, message: 'Access denied to this conversation.' };
  }

  const now = new Date().toISOString();
  if (isBuyer) conv.buyerUnread = 0;
  if (isSeller) conv.sellerUnread = 0;

  const msgs = mem.messages
    .filter((m) => m.conversationId === conversationId)
    .map((m) => {
      if ((isBuyer || isSeller) && Number(m.senderUserId) !== Number(reqUser.id) && !m.readAt) {
        m.readAt = now;
      }
      return m;
    });

  const offers = mem.offers.filter((o) => o.conversationId === conversationId);
  const transactions = mem.transactions.filter((t) => t.conversationId === conversationId);

  return {
    ok: true,
    conversation: serializeConversation(conv, reqUser),
    messages: msgs,
    offers,
    transactions
  };
};

export const sendMessage = (reqUser, conversationId, payload) => {
  ensureKnownUser(reqUser);
  const conv = mem.conversations.find((c) => c.id === conversationId);
  if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };

  const isBuyer = Number(conv.buyerUserId) === Number(reqUser.id);
  const isSeller = Number(conv.sellerUserId) === Number(reqUser.id);
  if (!isBuyer && !isSeller) {
    return { ok: false, status: 403, message: 'Only participants can send messages in this conversation.' };
  }

  if (conv.status === 'blocked') {
    return { ok: false, status: 403, message: 'This conversation has been blocked.' };
  }

  const messageType = ['text', 'image', 'offer', 'system'].includes(payload.messageType)
    ? payload.messageType
    : 'text';
  const content = String(payload.content || '').trim();
  const attachmentUrl = String(payload.attachmentUrl || '').trim();

  if (messageType === 'text' && !content) {
    return { ok: false, status: 400, message: 'Message cannot be empty.' };
  }
  if (messageType === 'image' && !attachmentUrl) {
    return { ok: false, status: 400, message: 'Valid uploaded image URL is required.' };
  }

  const now = new Date().toISOString();
  const msg = {
    id: genId('msg'),
    conversationId,
    senderUserId: reqUser.id,
    senderName: reqUser.fullName || reqUser.username || `User #${reqUser.id}`,
    messageType,
    content,
    attachmentUrl,
    offerId: payload.offerId || null,
    readAt: null,
    createdAt: now
  };
  mem.messages.push(msg);

  conv.lastMessagePreview = messageType === 'image' ? 'Sent an image' : content.slice(0, 120);
  conv.lastMessageAt = now;
  conv.updatedAt = now;
  if (isBuyer) conv.sellerUnread = Number(conv.sellerUnread || 0) + 1;
  else conv.buyerUnread = Number(conv.buyerUnread || 0) + 1;

  return { ok: true, message: msg, conversation: serializeConversation(conv, reqUser) };
};

export const blockConversation = (reqUser, conversationId, block = true) => {
  const conv = mem.conversations.find((c) => c.id === conversationId);
  if (!conv) return { ok: false, status: 404, message: 'Conversation not found.' };
  const isParticipant =
    Number(conv.buyerUserId) === Number(reqUser.id) || Number(conv.sellerUserId) === Number(reqUser.id);
  if (!isParticipant) return { ok: false, status: 403, message: 'Not a participant.' };
  if (block) {
    conv.status = 'blocked';
    conv.blockedByUserId = reqUser.id;
  } else {
    if (conv.blockedByUserId && Number(conv.blockedByUserId) !== Number(reqUser.id)) {
      return { ok: false, status: 403, message: 'Only the user who blocked can unblock.' };
    }
    conv.status = 'active';
    conv.blockedByUserId = null;
  }
  conv.updatedAt = new Date().toISOString();
  return { ok: true, conversation: serializeConversation(conv, reqUser) };
};

// ---------------------------------------------------------------------------
// Price Negotiation & Offers
// ---------------------------------------------------------------------------
export const createOffer = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const listing = mem.listings.find((l) => l.id === payload.listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };
  if (listing.status !== 'active') {
    return { ok: false, status: 400, message: 'Offers can only be made on active listings.' };
  }
  if (!listing.isNegotiable) {
    return { ok: false, status: 400, message: 'Seller marked this listing as fixed price.' };
  }
  if (Number(listing.sellerUserId) === Number(reqUser.id)) {
    return { ok: false, status: 400, message: 'You cannot make an offer on your own listing.' };
  }

  const amount = Number(payload.offeredAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, status: 400, message: 'Offer amount must be positive.' };
  }

  const convResult = getOrCreateConversation(reqUser, listing.id);
  if (!convResult.ok) return convResult;
  const convId = convResult.conversation.id;
  const conv = mem.conversations.find((c) => c.id === convId);
  if (conv?.status === 'blocked') {
    return { ok: false, status: 403, message: 'Cannot send offer in a blocked conversation.' };
  }

  const now = new Date().toISOString();
  const offer = {
    id: genId('off'),
    listingId: listing.id,
    conversationId: convId,
    buyerUserId: reqUser.id,
    sellerUserId: listing.sellerUserId,
    offeredAmount: amount,
    counterAmount: null,
    agreedAmount: null,
    note: String(payload.note || '').trim(),
    status: 'pending',
    history: [{ action: 'offer_made', byUserId: reqUser.id, amount, note: payload.note || '', at: now }],
    expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
    createdAt: now,
    updatedAt: now
  };
  mem.offers.unshift(offer);

  sendMessage(reqUser, convId, {
    messageType: 'offer',
    offerId: offer.id,
    content: `Offer submitted: ₹${amount.toLocaleString('en-IN')}${offer.note ? ` — "${offer.note}"` : ''}`
  });

  return { ok: true, offer, conversation: serializeConversation(conv, reqUser) };
};

export const listUserOffers = (reqUser, scope = 'all') => {
  return mem.offers
    .filter((o) => {
      const isBuyer = Number(o.buyerUserId) === Number(reqUser.id);
      const isSeller = Number(o.sellerUserId) === Number(reqUser.id);
      if (scope === 'seller') return isSeller;
      if (scope === 'buyer') return isBuyer;
      return isBuyer || isSeller;
    })
    .map((o) => {
      const listing = mem.listings.find((l) => l.id === o.listingId);
      const buyer = mem.usersRegistry.find((u) => Number(u.id) === Number(o.buyerUserId));
      return {
        ...o,
        listingTitle: listing?.title || 'Listing',
        listingImage: listing?.coverImage || '',
        listingPrice: listing?.sellingPrice || 0,
        buyerName: buyer?.fullName || `Buyer #${o.buyerUserId}`
      };
    });
};

export const respondOffer = (reqUser, offerId, payload) => {
  const offer = mem.offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, status: 404, message: 'Offer not found.' };

  const isBuyer = Number(offer.buyerUserId) === Number(reqUser.id);
  const isSeller = Number(offer.sellerUserId) === Number(reqUser.id);
  if (!isBuyer && !isSeller) {
    return { ok: false, status: 403, message: 'Not authorized to respond to this offer.' };
  }

  const action = String(payload.action || '').trim().toLowerCase();
  const now = new Date().toISOString();

  if (action === 'withdraw') {
    if (!isBuyer) return { ok: false, status: 403, message: 'Only the buyer can withdraw their offer.' };
    offer.status = 'withdrawn';
    offer.history.push({ action: 'withdrawn', byUserId: reqUser.id, at: now });
  } else if (action === 'reject') {
    if (!isSeller && offer.status !== 'countered') {
      return { ok: false, status: 403, message: 'Only the seller can reject this offer.' };
    }
    offer.status = 'rejected';
    offer.history.push({ action: 'rejected', byUserId: reqUser.id, note: payload.note || '', at: now });
  } else if (action === 'counter') {
    if (!isSeller) return { ok: false, status: 403, message: 'Only the seller can submit a counter-offer.' };
    const counterAmt = Number(payload.counterAmount);
    if (!Number.isFinite(counterAmt) || counterAmt <= 0) {
      return { ok: false, status: 400, message: 'Valid positive counter-offer amount is required.' };
    }
    offer.counterAmount = counterAmt;
    offer.status = 'countered';
    offer.history.push({ action: 'countered', byUserId: reqUser.id, amount: counterAmt, at: now });
    sendMessage(reqUser, offer.conversationId, {
      messageType: 'offer',
      offerId: offer.id,
      content: `Seller sent a counter-offer: ₹${counterAmt.toLocaleString('en-IN')}`
    });
  } else if (action === 'accept' || action === 'accept_counter') {
    if (offer.status === 'pending' && !isSeller) {
      return { ok: false, status: 403, message: 'Only the seller can accept the buyer offer.' };
    }
    if (offer.status === 'countered' && !isBuyer) {
      return { ok: false, status: 403, message: 'Waiting for buyer to accept the counter-offer.' };
    }
    const agreed = Number(offer.status === 'countered' ? offer.counterAmount : offer.offeredAmount);
    offer.agreedAmount = agreed;
    offer.status = 'accepted';
    offer.history.push({ action: 'accepted', byUserId: reqUser.id, amount: agreed, at: now });
    sendMessage(reqUser, offer.conversationId, {
      messageType: 'offer',
      offerId: offer.id,
      content: `Offer accepted at ₹${agreed.toLocaleString('en-IN')}. Please coordinate safe local pickup or inspection (payment is arranged offline in person upon inspection).`
    });
  } else {
    return { ok: false, status: 400, message: 'Invalid offer action.' };
  }

  offer.updatedAt = now;
  return { ok: true, offer };
};

// ---------------------------------------------------------------------------
// Transactions & Verified Seller Reviews
// ---------------------------------------------------------------------------
export const createTransaction = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const listing = mem.listings.find((l) => l.id === payload.listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };

  let buyerUserId = reqUser.id;
  let sellerUserId = listing.sellerUserId;
  if (Number(reqUser.id) === Number(listing.sellerUserId)) {
    if (!payload.buyerUserId) {
      return { ok: false, status: 400, message: 'Buyer ID is required when seller initiates handover.' };
    }
    buyerUserId = Number(payload.buyerUserId);
  }

  const offer = payload.offerId ? mem.offers.find((o) => o.id === payload.offerId) : null;
  const agreedPrice = Number(payload.agreedPrice || offer?.agreedAmount || listing.sellingPrice);
  const handoverMode = payload.handoverMode === 'delivery' ? 'delivery' : 'local_pickup';
  const now = new Date().toISOString();

  const tx = {
    id: genId('tx'),
    listingId: listing.id,
    offerId: offer?.id || null,
    conversationId: payload.conversationId || offer?.conversationId || null,
    buyerUserId,
    sellerUserId,
    agreedPrice,
    handoverMode,
    meetingLocation: String(payload.meetingLocation || listing.city || '').trim(),
    status: 'initiated',
    buyerConfirmed: Number(reqUser.id) === Number(buyerUserId),
    sellerConfirmed: Number(reqUser.id) === Number(sellerUserId),
    notes: String(payload.notes || '').trim(),
    completedAt: null,
    createdAt: now,
    updatedAt: now
  };
  mem.transactions.unshift(tx);
  return { ok: true, transaction: tx };
};

export const listUserTransactions = (reqUser) =>
  mem.transactions
    .filter((t) => Number(t.buyerUserId) === Number(reqUser.id) || Number(t.sellerUserId) === Number(reqUser.id))
    .map((t) => {
      const listing = mem.listings.find((l) => l.id === t.listingId);
      const seller = mem.sellers.find((s) => Number(s.userId) === Number(t.sellerUserId));
      const hasReview = mem.reviews.some(
        (r) => r.transactionId === t.id && Number(r.buyerUserId) === Number(reqUser.id)
      );
      return {
        ...t,
        listingTitle: listing?.title || 'Pre-owned Item',
        listingImage: listing?.coverImage || '',
        sellerId: seller?.id || '',
        sellerName: seller?.sellerName || `Seller #${t.sellerUserId}`,
        hasReview
      };
    });

export const updateTransactionStatus = (reqUser, txId, payload) => {
  const tx = mem.transactions.find((t) => t.id === txId);
  if (!tx) return { ok: false, status: 404, message: 'Transaction not found.' };

  const isBuyer = Number(tx.buyerUserId) === Number(reqUser.id);
  const isSeller = Number(tx.sellerUserId) === Number(reqUser.id);
  const isAdmin = ['admin', 'super_admin'].includes(String(reqUser.role || '').toLowerCase());
  if (!isBuyer && !isSeller && !isAdmin) {
    return { ok: false, status: 403, message: 'Not authorized to update this transaction.' };
  }

  const nextStatus = String(payload.status || tx.status).trim().toLowerCase();
  if (!['initiated', 'awaiting_confirmation', 'confirmed', 'completed', 'cancelled', 'disputed'].includes(nextStatus)) {
    return { ok: false, status: 400, message: 'Invalid transaction status.' };
  }

  if (isBuyer) tx.buyerConfirmed = true;
  if (isSeller) tx.sellerConfirmed = true;
  tx.status = nextStatus;
  if (payload.meetingLocation !== undefined) tx.meetingLocation = String(payload.meetingLocation || '');
  if (payload.notes !== undefined) tx.notes = String(payload.notes || '');

  const now = new Date().toISOString();
  if (nextStatus === 'completed') {
    tx.completedAt = now;
    const listing = mem.listings.find((l) => l.id === tx.listingId);
    if (listing && listing.status !== 'sold') {
      listing.status = 'sold';
      listing.updatedAt = now;
    }
    const seller = mem.sellers.find((s) => Number(s.userId) === Number(tx.sellerUserId));
    if (seller) {
      seller.completedSales = Number(seller.completedSales || 0) + 1;
    }
  }
  tx.updatedAt = now;
  return { ok: true, transaction: tx };
};

export const createReview = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const tx = mem.transactions.find((t) => t.id === payload.transactionId);
  if (!tx) {
    return {
      ok: false,
      status: 400,
      message: 'A genuine ReLoved transaction is required before leaving a review.'
    };
  }
  if (tx.status !== 'completed') {
    return {
      ok: false,
      status: 400,
      message: 'Reviews can only be submitted once the transaction is marked completed.'
    };
  }
  if (Number(tx.buyerUserId) !== Number(reqUser.id)) {
    return { ok: false, status: 403, message: 'Only the verified buyer can review this transaction.' };
  }
  if (Number(tx.sellerUserId) === Number(reqUser.id)) {
    return { ok: false, status: 403, message: 'Sellers cannot review themselves.' };
  }
  const dup = mem.reviews.find(
    (r) => r.transactionId === tx.id && Number(r.buyerUserId) === Number(reqUser.id)
  );
  if (dup) {
    return { ok: false, status: 409, message: 'You have already reviewed this transaction.' };
  }

  const rating = Number(payload.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, status: 400, message: 'Rating must be an integer between 1 and 5.' };
  }

  const seller = mem.sellers.find((s) => Number(s.userId) === Number(tx.sellerUserId));
  if (!seller) return { ok: false, status: 404, message: 'Seller profile not found.' };

  const review = {
    id: genId('rev'),
    transactionId: tx.id,
    listingId: tx.listingId,
    sellerId: seller.id,
    buyerUserId: reqUser.id,
    buyerName: reqUser.fullName || reqUser.username || 'Verified Buyer',
    rating,
    comment: String(payload.comment || '').trim(),
    sellerReply: '',
    sellerRepliedAt: null,
    isHidden: false,
    createdAt: new Date().toISOString()
  };
  mem.reviews.unshift(review);

  // Recompute real seller rating stats
  const visible = mem.reviews.filter((r) => r.sellerId === seller.id && !r.isHidden);
  seller.ratingCount = visible.length;
  seller.ratingAvg = visible.length
    ? Number((visible.reduce((acc, r) => acc + r.rating, 0) / visible.length).toFixed(2))
    : 0;

  return { ok: true, review };
};

export const getSellerReviews = (sellerId) =>
  mem.reviews.filter((r) => r.sellerId === sellerId && !r.isHidden);

export const replyToReview = (reqUser, reviewId, replyText) => {
  const review = mem.reviews.find((r) => r.id === reviewId);
  if (!review) return { ok: false, status: 404, message: 'Review not found.' };
  const seller = mem.sellers.find((s) => s.id === review.sellerId);
  if (!seller || Number(seller.userId) !== Number(reqUser.id)) {
    return { ok: false, status: 403, message: 'Only the reviewed seller can reply.' };
  }
  review.sellerReply = String(replyText || '').trim().slice(0, 600);
  review.sellerRepliedAt = new Date().toISOString();
  return { ok: true, review };
};

// ---------------------------------------------------------------------------
// Reports & Safety
// ---------------------------------------------------------------------------
export const createReport = (reqUser, payload) => {
  ensureKnownUser(reqUser);
  const targetType = String(payload.targetType || '').trim().toLowerCase();
  const targetId = String(payload.targetId || '').trim();
  const reason = String(payload.reason || '').trim();
  if (!['listing', 'seller', 'conversation', 'review', 'transaction'].includes(targetType)) {
    return { ok: false, status: 400, message: 'Invalid report target type.' };
  }
  if (!targetId || !reason) {
    return { ok: false, status: 400, message: 'Target and reason are required to submit a report.' };
  }

  const report = {
    id: genId('rep'),
    reporterUserId: reqUser.id,
    reporterName: reqUser.fullName || reqUser.username || `User #${reqUser.id}`,
    targetType,
    targetId,
    reason,
    details: String(payload.details || '').trim(),
    status: 'open',
    resolutionNote: '',
    reviewedByUserId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  mem.reports.unshift(report);
  return { ok: true, report };
};

// ---------------------------------------------------------------------------
// Seller Analytics & Buyer ReLoved Hub Summary
// ---------------------------------------------------------------------------
export const getSellerAnalytics = (reqUser) => {
  const seller = getSellerByUserId(reqUser);
  if (!seller) {
    return { ok: true, hasSellerProfile: false, seller: null };
  }
  const myListings = mem.listings.filter(
    (l) => l.sellerId === seller.id || String(l.sellerUserId) === String(reqUser.id)
  );
  const myConvs = mem.conversations.filter((c) => Number(c.sellerUserId) === Number(reqUser.id));
  const myOffers = mem.offers.filter((o) => Number(o.sellerUserId) === Number(reqUser.id));
  const myTx = mem.transactions.filter((t) => Number(t.sellerUserId) === Number(reqUser.id));
  const myReviews = mem.reviews.filter((r) => r.sellerId === seller.id && !r.isHidden);

  const totalViews = myListings.reduce((sum, l) => sum + Number(l.viewsCount || 0), 0);
  const completedRevenue = myTx
    .filter((t) => t.status === 'completed')
    .reduce((sum, t) => sum + Number(t.agreedPrice || 0), 0);

  return {
    ok: true,
    hasSellerProfile: true,
    seller: serializeSeller(seller, reqUser),
    stats: {
      totalListings: myListings.length,
      activeListings: myListings.filter((l) => l.status === 'active').length,
      pendingListings: myListings.filter((l) => l.status === 'pending_approval').length,
      soldListings: myListings.filter((l) => l.status === 'sold').length,
      totalViews,
      totalInquiries: myConvs.length,
      pendingOffers: myOffers.filter((o) => o.status === 'pending').length,
      completedSales: myTx.filter((t) => t.status === 'completed').length,
      completedRevenue
    },
    listings: myListings.map((l) => serializeListing(l, reqUser)),
    topViewedListings: [...myListings]
      .sort((a, b) => Number(b.viewsCount || 0) - Number(a.viewsCount || 0))
      .slice(0, 5)
      .map((l) => serializeListing(l, reqUser)),
    reviews: myReviews
  };
};

export const getBuyerHubSummary = (reqUser) => {
  const wishlist = getUserWishlistListings(reqUser);
  const conversations = getUserConversations(reqUser, 'buyer');
  const offers = listUserOffers(reqUser, 'buyer');
  const transactions = listUserTransactions(reqUser);
  const reports = mem.reports.filter((r) => Number(r.reporterUserId) === Number(reqUser.id));
  const recentIds = [
    ...new Set(mem.views.filter((v) => Number(v.viewerUserId) === Number(reqUser.id)).map((v) => v.listingId))
  ];
  const recentlyViewed = recentIds
    .map((id) => mem.listings.find((l) => l.id === id && l.status === 'active'))
    .filter(Boolean)
    .slice(0, 8)
    .map((l) => serializeListing(l, reqUser));

  return {
    wishlist,
    conversations,
    offers,
    transactions,
    reports,
    recentlyViewed
  };
};

// ---------------------------------------------------------------------------
// Dedicated Marketplace Admin Operations + Audit Logging
// ---------------------------------------------------------------------------
const logModerationAction = (adminUser, action, targetType, targetId, reason = '', metadata = {}) => {
  mem.moderationLogs.unshift({
    id: genId('mod'),
    adminUserId: adminUser?.id || 0,
    adminName: adminUser?.fullName || adminUser?.email || 'Admin',
    action,
    targetType,
    targetId,
    reason,
    metadata,
    createdAt: new Date().toISOString()
  });
  if (mem.moderationLogs.length > 300) mem.moderationLogs.length = 300;
};

export const getAdminOverview = () => {
  return {
    metrics: {
      totalListings: mem.listings.length,
      activeListings: mem.listings.filter((l) => l.status === 'active').length,
      pendingApprovals: mem.listings.filter((l) => l.status === 'pending_approval').length,
      soldListings: mem.listings.filter((l) => l.status === 'sold').length,
      totalSellers: mem.sellers.length,
      verifiedSellers: mem.sellers.filter((s) => s.verificationStatus === 'verified').length,
      pendingVerifications: mem.sellers.filter((s) => s.verificationStatus === 'verification_pending').length,
      openReports: mem.reports.filter((r) => r.status === 'open' || r.status === 'under_review').length,
      totalConversations: mem.conversations.length,
      totalTransactions: mem.transactions.length,
      completedTransactions: mem.transactions.filter((t) => t.status === 'completed').length
    },
    categoryBreakdown: getCategories(true).map((c) => ({
      slug: c.slug,
      name: c.name,
      count: mem.listings.filter((l) => l.categorySlug === c.slug).length
    }))
  };
};

export const listListingsForAdmin = (statusFilter = 'all') => {
  let items = mem.listings;
  if (statusFilter && statusFilter !== 'all') {
    items = items.filter((l) => l.status === statusFilter);
  }
  return items.map((l) => serializeListing(l));
};

export const moderateListing = (adminUser, listingId, action, note = '') => {
  const listing = mem.listings.find((l) => l.id === listingId);
  if (!listing) return { ok: false, status: 404, message: 'Listing not found.' };

  const act = String(action || '').trim().toLowerCase();
  const statusMap = {
    approve: 'active',
    reject: 'rejected',
    request_changes: 'draft',
    remove: 'rejected',
    pause: 'paused',
    feature: listing.status
  };
  if (!(act in statusMap)) {
    return { ok: false, status: 400, message: 'Invalid moderation action.' };
  }

  if (act === 'feature') {
    listing.isFeatured = !listing.isFeatured;
  } else {
    listing.status = statusMap[act];
  }
  listing.moderationNote = String(note || '').trim();
  listing.updatedAt = new Date().toISOString();

  logModerationAction(adminUser, `listing_${act}`, 'listing', listingId, note, {
    newStatus: listing.status,
    title: listing.title
  });
  return { ok: true, listing: serializeListing(listing) };
};

export const listSellersForAdmin = () => mem.sellers.map((s) => serializeSeller(s, { role: 'admin', id: 0 }));

export const updateSellerVerificationStatus = (adminUser, sellerId, verificationStatus, note = '') => {
  const seller = getSellerById(sellerId);
  if (!seller) return { ok: false, status: 404, message: 'Seller not found.' };
  if (!RELOVED_VERIFICATION_STATUSES.includes(verificationStatus)) {
    return { ok: false, status: 400, message: 'Invalid verification status.' };
  }

  seller.verificationStatus = verificationStatus;
  seller.updatedAt = new Date().toISOString();
  logModerationAction(adminUser, `seller_${verificationStatus}`, 'seller', seller.id, note);
  return { ok: true, seller: serializeSeller(seller, { role: 'admin', id: 0 }) };
};

export const listReportsForAdmin = () => mem.reports;

export const updateReportStatus = (adminUser, reportId, status, resolutionNote = '') => {
  const report = mem.reports.find((r) => r.id === reportId);
  if (!report) return { ok: false, status: 404, message: 'Report not found.' };
  if (!['open', 'under_review', 'resolved', 'dismissed'].includes(status)) {
    return { ok: false, status: 400, message: 'Invalid report status.' };
  }
  report.status = status;
  report.resolutionNote = String(resolutionNote || '').trim();
  report.reviewedByUserId = adminUser.id;
  report.updatedAt = new Date().toISOString();
  logModerationAction(adminUser, `report_${status}`, 'report', report.id, resolutionNote);
  return { ok: true, report };
};

export const listReviewsForAdmin = () => mem.reviews;

export const toggleReviewVisibility = (adminUser, reviewId, isHidden, reason = '') => {
  const review = mem.reviews.find((r) => r.id === reviewId);
  if (!review) return { ok: false, status: 404, message: 'Review not found.' };
  review.isHidden = Boolean(isHidden);
  const seller = mem.sellers.find((s) => s.id === review.sellerId);
  if (seller) {
    const visible = mem.reviews.filter((r) => r.sellerId === seller.id && !r.isHidden);
    seller.ratingCount = visible.length;
    seller.ratingAvg = visible.length
      ? Number((visible.reduce((acc, r) => acc + r.rating, 0) / visible.length).toFixed(2))
      : 0;
  }
  logModerationAction(adminUser, isHidden ? 'hide_review' : 'restore_review', 'review', reviewId, reason);
  return { ok: true, review };
};

export const listDisputesForAdmin = () =>
  mem.transactions.filter((t) => t.status === 'disputed' || t.status === 'cancelled');

export const listUsersForAdmin = () => {
  return mem.usersRegistry.map((u) => {
    const seller = getSellerByUserId(u.id);
    return {
      ...u,
      sellerProfile: seller ? serializeSeller(seller, { role: 'admin', id: 0 }) : null,
      listingsCount: mem.listings.filter((l) => Number(l.sellerUserId) === Number(u.id)).length
    };
  });
};

export const getModerationLogs = () => mem.moderationLogs;

// ---------------------------------------------------------------------------
// Separate VibeBazzar ReLoved User Accounts (Isolated from Storefront users)
// ---------------------------------------------------------------------------
export const serializeRelovedUser = (u) => {
  if (!u) return null;
  return {
    id: u.id,
    fullName: u.fullName,
    username: u.email,
    email: u.email,
    phone: u.phone || '',
    city: u.city || '',
    state: u.state || '',
    avatarUrl: u.avatarUrl || '/assets/images/logo/vibe-3d-logo.jpg',
    role: 'reloved_user',
    createdAt: u.createdAt
  };
};

export const signUpRelovedUser = async (payload = {}) => {
  const fullName = String(payload.fullName || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const phone = String(payload.phone || '').trim();
  const password = String(payload.password || '');
  const confirmPassword = payload.confirmPassword !== undefined ? String(payload.confirmPassword) : password;

  if (fullName.length < 2) {
    return { ok: false, status: 400, message: 'Full name must be at least 2 characters.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, message: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, status: 400, message: 'Password must be at least 6 characters.' };
  }
  if (password !== confirmPassword) {
    return { ok: false, status: 400, message: 'Passwords do not match.' };
  }

  const existing = (mem.relovedUsers || []).find((u) => u.email === email);
  if (existing) {
    return {
      ok: false,
      status: 409,
      message: 'A VibeBazzar ReLoved account with this email already exists. Please sign in.'
    };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const id = Number(mem.nextRelovedUserId || 800001);
  mem.nextRelovedUserId = id + 1;
  const now = new Date().toISOString();

  const newUser = {
    id,
    fullName,
    email,
    phone,
    city: String(payload.city || '').trim(),
    state: String(payload.state || '').trim(),
    avatarUrl: '/assets/images/logo/vibe-3d-logo.jpg',
    passwordHash,
    role: 'reloved_user',
    createdAt: now,
    updatedAt: now
  };
  if (!Array.isArray(mem.relovedUsers)) mem.relovedUsers = [];
  mem.relovedUsers.push(newUser);
  ensureKnownUser(serializeRelovedUser(newUser));
  return { ok: true, user: serializeRelovedUser(newUser) };
};

export const signInRelovedUser = async ({ email, password }) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const pwd = String(password || '');
  if (!cleanEmail || !pwd) {
    return { ok: false, status: 400, message: 'Email and password are required.' };
  }
  const found = (mem.relovedUsers || []).find((u) => u.email === cleanEmail);
  if (!found) {
    return { ok: false, status: 401, message: 'Invalid ReLoved email or password.' };
  }
  const valid = await bcrypt.compare(pwd, found.passwordHash);
  if (!valid) {
    return { ok: false, status: 401, message: 'Invalid ReLoved email or password.' };
  }
  ensureKnownUser(serializeRelovedUser(found));
  return { ok: true, user: serializeRelovedUser(found) };
};

export const getRelovedUserById = (userId) => {
  const found = (mem.relovedUsers || []).find((u) => String(u.id) === String(userId));
  return found ? serializeRelovedUser(found) : null;
};

export const updateRelovedUserProfile = (userId, payload = {}) => {
  const found = (mem.relovedUsers || []).find((u) => String(u.id) === String(userId));
  if (!found) {
    return { ok: false, status: 404, message: 'ReLoved account not found.' };
  }
  if (payload.fullName !== undefined) {
    const n = String(payload.fullName || '').trim();
    if (n.length < 2) return { ok: false, status: 400, message: 'Full name must be at least 2 characters.' };
    found.fullName = n;
  }
  if (payload.phone !== undefined) found.phone = String(payload.phone || '').trim();
  if (payload.city !== undefined) found.city = String(payload.city || '').trim();
  if (payload.state !== undefined) found.state = String(payload.state || '').trim();
  if (payload.avatarUrl) found.avatarUrl = String(payload.avatarUrl);
  found.updatedAt = new Date().toISOString();
  ensureKnownUser(serializeRelovedUser(found));
  return { ok: true, user: serializeRelovedUser(found) };
};

export const changeRelovedUserPassword = async (userId, { currentPassword, newPassword }) => {
  const found = (mem.relovedUsers || []).find((u) => String(u.id) === String(userId));
  if (!found) return { ok: false, status: 404, message: 'ReLoved account not found.' };
  const okCurr = await bcrypt.compare(String(currentPassword || ''), found.passwordHash);
  if (!okCurr) return { ok: false, status: 400, message: 'Current password is incorrect.' };
  if (String(newPassword || '').length < 6) {
    return { ok: false, status: 400, message: 'New password must be at least 6 characters.' };
  }
  found.passwordHash = await bcrypt.hash(String(newPassword), 10);
  found.updatedAt = new Date().toISOString();
  return { ok: true, message: 'ReLoved password updated successfully.' };
};
