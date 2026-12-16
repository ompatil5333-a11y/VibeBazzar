import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  VALID_ROLES,
  isAdminRole,
  isSuperAdminRole
} from '../middlewares/authMiddleware.js';
import {
  getMemoryProducts,
  getMemoryCategories,
  setMemoryCategories,
  isDbConnectionError,
  matchesCategorySlug,
  parsePositiveInt,
  syncCategoryCounts,
  formatProductRow
} from '../services/catalogService.js';
import {
  getFallbackOrders,
  getMerchantProductIdSet
} from './orderController.js';
import { getFallbackUsersStore } from './authController.js';
import {
  validateAndNormalizeEmail,
  validatePasswordStrength
} from '../services/supabaseAuthService.js';

// In-memory coupons store (used when PG unreachable & Supabase `coupons` table not migrated yet)
let fallbackCoupons = [];
let fallbackCouponSeq = 1;

const isTestEnv = () => process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

// Short-lived in-flight coalescing cache (5s TTL in live mode) so parallel dashboard endpoints share one Supabase roundtrip
const studioCache = new Map();
const studioInflight = new Map();

const coalesceFetch = async (key, ttlMs, loader) => {
  if (isTestEnv()) return loader();
  const now = Date.now();
  const hit = studioCache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;
  if (studioInflight.has(key)) return studioInflight.get(key);

  const p = (async () => {
    try {
      const value = await loader();
      studioCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } finally {
      studioInflight.delete(key);
    }
  })();
  studioInflight.set(key, p);
  return p;
};

export const invalidateStudioCache = (key) => {
  if (key) {
    studioCache.delete(key);
  } else {
    studioCache.clear();
  }
};

// Helper: Fetch all users cleanly across PG -> Supabase REST -> fallbackUsers
const fetchAllUsersSafe = async () => coalesceFetch('users', 5000, async () => {
  try {
    const dbRes = await pool.query(
      'SELECT id, username, email, full_name, phone, address, store_name, profile_image, role, email_verified, created_at, updated_at FROM users ORDER BY id DESC'
    );
    return dbRes.rows.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email || '',
      fullName: u.full_name || u.username,
      phone: u.phone || '',
      address: u.address || '',
      storeName: u.store_name || '',
      profileImage: u.profile_image || '',
      role: (u.role || 'customer').toLowerCase(),
      emailVerified: Boolean(u.email_verified ?? true),
      createdAt: u.created_at
    }));
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && !isTestEnv()) {
    try {
      const { data: sbUsers, error: sbErr } = await supabase
        .from('users')
        .select('id, username, email, full_name, phone, address, profile_image, role, created_at')
        .order('id', { ascending: false });
      if (!sbErr && Array.isArray(sbUsers)) {
        return sbUsers.map((u) => ({
          id: u.id,
          username: u.username,
          email: u.email || '',
          fullName: u.full_name || u.username,
          phone: u.phone || '',
          address: u.address || '',
          storeName: u.store_name || '',
          profileImage: u.profile_image || '',
          role: (u.role || 'customer').toLowerCase(),
          emailVerified: Boolean(u.email_verified ?? true),
          createdAt: u.created_at
        }));
      }
    } catch (sbErr) {
      console.warn('Supabase REST users fetch notice:', sbErr.message);
    }
  }

  const { users } = getFallbackUsersStore();
  return users.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email || '',
    fullName: u.full_name || u.fullName || u.username,
    phone: u.phone || '',
    address: u.address || '',
    storeName: u.store_name || u.storeName || '',
    profileImage: u.profile_image || u.profileImage || '',
    role: (u.role || 'customer').toLowerCase(),
    emailVerified: Boolean(u.email_verified ?? true),
    createdAt: u.created_at || u.createdAt || new Date().toISOString()
  }));
});

// Helper: Fetch all orders with line items across PG -> Supabase REST -> memory
const fetchAllOrdersSafe = async () => coalesceFetch('orders', 5000, async () => {
  try {
    const dbRes = await pool.query('SELECT * FROM orders ORDER BY created_at DESC');
    const itemsRes = await pool.query('SELECT * FROM order_items');
    const itemsByOrder = new Map();
    for (const row of itemsRes.rows) {
      const list = itemsByOrder.get(row.order_id) || [];
      list.push({
        id: row.product_id,
        title: row.product_title,
        quantity: Number(row.quantity) || 1,
        price: parseFloat(row.unit_price || 0)
      });
      itemsByOrder.set(row.order_id, list);
    }
    return dbRes.rows.map((o) => ({
      id: o.id,
      userId: o.user_id,
      customerName: o.customer_name,
      customerEmail: o.customer_email,
      customerPhone: o.customer_phone,
      shippingAddress: o.shipping_address,
      totalAmount: parseFloat(o.total_amount || 0),
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      orderStatus: o.order_status,
      adminNotes: o.admin_notes || '',
      createdAt: o.created_at,
      items: itemsByOrder.get(o.id) || []
    }));
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && !isTestEnv()) {
    try {
      const { data: sbOrders, error: sbErr } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (!sbErr && Array.isArray(sbOrders)) {
        const orderIds = sbOrders.map((o) => o.id);
        const itemsByOrder = new Map();
        if (orderIds.length > 0) {
          const { data: sbItems } = await supabase
            .from('order_items')
            .select('*')
            .in('order_id', orderIds);
          for (const row of sbItems || []) {
            const list = itemsByOrder.get(row.order_id) || [];
            list.push({
              id: row.product_id,
              title: row.product_title,
              quantity: Number(row.quantity) || 1,
              price: parseFloat(row.unit_price || 0)
            });
            itemsByOrder.set(row.order_id, list);
          }
        }
        return sbOrders.map((o) => ({
          id: o.id,
          userId: o.user_id,
          customerName: o.customer_name,
          customerEmail: o.customer_email,
          customerPhone: o.customer_phone,
          shippingAddress: o.shipping_address,
          totalAmount: parseFloat(o.total_amount || 0),
          paymentMethod: o.payment_method,
          paymentStatus: o.payment_status,
          orderStatus: o.order_status,
          adminNotes: o.admin_notes || '',
          createdAt: o.created_at,
          items: itemsByOrder.get(o.id) || []
        }));
      }
    } catch (sbErr) {
      console.warn('Supabase REST orders fetch notice:', sbErr.message);
    }
  }

  return getFallbackOrders().map((o) => ({
    ...o,
    totalAmount: parseFloat(o.totalAmount || 0)
  }));
});

// Helper: Fetch all products across PG -> Supabase REST -> memory
const fetchAllProductsSafe = async () => coalesceFetch('products', 8000, async () => {
  try {
    const dbRes = await pool.query('SELECT * FROM products ORDER BY id DESC');
    if (dbRes.rows.length > 0) {
      return dbRes.rows.map(formatProductRow);
    }
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && !isTestEnv()) {
    try {
      const { data: sbProds, error: sbErr } = await supabase
        .from('products')
        .select('id, title, brand, category, subcategory, badge, price, original_price, discount_percent, cost_price, rating, rating_count, stock, sold, sku, availability, image_default, image_hover, specifications, is_new, is_trending, is_top_rated, is_deal_of_day')
        .order('id', { ascending: false })
        .limit(3000);
      if (!sbErr && Array.isArray(sbProds) && sbProds.length > 0) {
        return sbProds.map(formatProductRow);
      }
    } catch {
      // Fallback cleanly
    }
  }

  return getMemoryProducts();
});

// Helper: Fetch all coupons across PG -> Supabase REST -> memory
const fetchCouponsSafe = async () => coalesceFetch('coupons', 5000, async () => {
  try {
    const dbRes = await pool.query('SELECT * FROM coupons ORDER BY id DESC');
    return dbRes.rows.map((c) => ({
      id: c.id,
      code: c.code,
      description: c.description || '',
      discountType: c.discount_type || 'percent',
      discountValue: parseFloat(c.discount_value || 0),
      minOrderAmount: parseFloat(c.min_order_amount || 0),
      maxDiscount: c.max_discount !== null ? parseFloat(c.max_discount) : null,
      merchantId: c.merchant_id || null,
      active: Boolean(c.active),
      usageLimit: c.usage_limit || 1000,
      usedCount: c.used_count || 0,
      expiresAt: c.expires_at,
      createdAt: c.created_at
    }));
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && !isTestEnv()) {
    try {
      const { data: sbCoupons, error: sbErr } = await supabase
        .from('coupons')
        .select('*')
        .order('id', { ascending: false });
      if (!sbErr && Array.isArray(sbCoupons)) {
        return sbCoupons.map((c) => ({
          id: c.id,
          code: c.code,
          description: c.description || '',
          discountType: c.discount_type || 'percent',
          discountValue: parseFloat(c.discount_value || 0),
          minOrderAmount: parseFloat(c.min_order_amount || 0),
          maxDiscount: c.max_discount !== null ? parseFloat(c.max_discount) : null,
          merchantId: c.merchant_id || null,
          active: Boolean(c.active),
          usageLimit: c.usage_limit || 1000,
          usedCount: c.used_count || 0,
          expiresAt: c.expires_at,
          createdAt: c.created_at
        }));
      }
    } catch {
      // Optional table not yet created in Supabase -> use memory fallback
    }
  }

  return [...fallbackCoupons];
});

// SQL Query Runner (Disabled in Production; strictly read-only SELECT in local opt-in dev for Admin/SuperAdmin)
export const executeAdminQuery = async (req, res) => {
  try {
    if (!isAdminRole(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Only Administrators can run database queries.'
      });
    }
    if (process.env.NODE_ENV === 'production' || process.env.ALLOW_ADMIN_SQL !== 'true') {
      return res.status(403).json({
        success: false,
        message: 'Raw SQL execution is disabled in production for security.'
      });
    }

    const { query } = req.body || {};
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ success: false, message: 'SQL query string is required.' });
    }

    const trimmed = query.trim().replace(/;+\s*$/, '');
    const lower = trimmed.toLowerCase();

    if (!lower.startsWith('select ') || trimmed.includes(';')) {
      return res.status(403).json({
        success: false,
        message: 'Only single read-only SELECT queries are permitted in development mode.'
      });
    }

    const blockedPatterns = /\b(users|password_hash|insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|execute|pg_sleep)\b/i;
    if (blockedPatterns.test(lower)) {
      return res.status(403).json({
        success: false,
        message: 'Query references restricted keywords or sensitive tables.'
      });
    }

    try {
      const startTime = Date.now();
      const result = await pool.query(trimmed);
      const executionTimeMs = Date.now() - startTime;

      return res.json({
        success: true,
        dataSource: 'supabase_postgresql',
        rowCount: result.rowCount || (result.rows ? result.rows.length : 0),
        command: result.command,
        rows: result.rows || [],
        fields: result.fields ? result.fields.map((f) => f.name) : [],
        executionTimeMs
      });
    } catch (dbErr) {
      return res.status(400).json({
        success: false,
        dataSource: 'supabase_postgresql',
        error: dbErr.message
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Overview KPI Stats & Real Revenue Analytics (Role-scoped for Super Admin / Admin vs Merchant)
export const getAdminStats = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    const isMerchant = role === 'merchant';
    const merchantId = Number(req.user?.id);

    const [allProducts, allOrders, allCoupons, allUsers] = await Promise.all([
      fetchAllProductsSafe(),
      fetchAllOrdersSafe(),
      fetchCouponsSafe(),
      isMerchant ? Promise.resolve([]) : fetchAllUsersSafe()
    ]);

    let scopedProducts = allProducts;
    let scopedOrders = allOrders;
    let scopedCoupons = allCoupons;

    if (isMerchant) {
      const merchantProdIds = await getMerchantProductIdSet(merchantId);
      scopedProducts = allProducts.filter((p) => merchantProdIds.has(Number(p.id)));
      scopedOrders = allOrders
        .map((o) => {
          const ownItems = (o.items || []).filter((it) => merchantProdIds.has(Number(it.id)));
          if (ownItems.length === 0) return null;
          const ownTotal = ownItems.reduce(
            (sum, it) => sum + parseFloat(it.price || 0) * (parseInt(it.quantity, 10) || 1),
            0
          );
          return { ...o, items: ownItems, totalAmount: Number(ownTotal.toFixed(2)) };
        })
        .filter(Boolean);
      scopedCoupons = allCoupons.filter((c) => Number(c.merchantId) === merchantId);
    }

    const totalRevenue = Number(
      scopedOrders
        .filter((o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'rejected')
        .reduce((sum, o) => sum + parseFloat(o.totalAmount || 0), 0)
        .toFixed(2)
    );

    const statusCounts = {
      pending: 0,
      accepted: 0,
      processing: 0,
      shipped: 0,
      delivered: 0,
      rejected: 0,
      cancelled: 0
    };
    for (const o of scopedOrders) {
      const st = String(o.orderStatus || 'pending').toLowerCase();
      if (statusCounts[st] !== undefined) statusCounts[st] += 1;
    }

    // Monthly revenue timeseries computed cleanly from actual database orders
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const monthlyBuckets = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthlyBuckets.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: monthNames[d.getMonth()],
        revenue: 0,
        orders: 0
      });
    }
    const bucketMap = new Map(monthlyBuckets.map((b) => [b.key, b]));
    for (const o of scopedOrders) {
      if (o.orderStatus === 'cancelled' || o.orderStatus === 'rejected') continue;
      const dt = new Date(o.createdAt || Date.now());
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (bucketMap.has(key)) {
        const b = bucketMap.get(key);
        b.revenue = Number((b.revenue + parseFloat(o.totalAmount || 0)).toFixed(2));
        b.orders += 1;
      }
    }

    // Category inventory & valuation breakdown from actual products
    const catStatsMap = new Map();
    for (const p of scopedProducts) {
      const cat = String(p.category || 'general');
      const cur = catStatsMap.get(cat) || { category: cat, count: 0, stock: 0, valuation: 0 };
      cur.count += 1;
      cur.stock += parseInt(p.stock || 0, 10);
      cur.valuation += parseFloat(p.price || 0) * Math.max(0, parseInt(p.stock || 0, 10));
      catStatsMap.set(cat, cur);
    }
    const categoryBreakdown = [...catStatsMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((c) => ({ ...c, valuation: Number(c.valuation.toFixed(2)) }));

    const customerCount = isMerchant
      ? new Set(scopedOrders.map((o) => o.customerEmail || o.userId).filter(Boolean)).size
      : allUsers.filter((u) => u.role === 'customer').length;
    const merchantCount = isMerchant ? 1 : allUsers.filter((u) => u.role === 'merchant').length;

    let pgConnected = false;
    try {
      await pool.query('SELECT 1');
      pgConnected = true;
    } catch {
      pgConnected = false;
    }

    return res.json({
      success: true,
      data: {
        role,
        totalProducts: scopedProducts.length,
        totalOrders: scopedOrders.length,
        totalSales: totalRevenue,
        totalRevenue,
        totalCustomers: customerCount,
        totalMerchants: merchantCount,
        lowStockProducts: scopedProducts.filter((p) => (p.stock || 0) > 0 && (p.stock || 0) < 15).length,
        outOfStockProducts: scopedProducts.filter((p) => (p.stock || 0) <= 0).length,
        activeCoupons: scopedCoupons.filter((c) => c.active).length,
        pendingOrders: statusCounts.pending,
        acceptedOrders: statusCounts.accepted,
        processingOrders: statusCounts.processing,
        shippedOrders: statusCounts.shipped,
        deliveredOrders: statusCounts.delivered,
        rejectedOrders: statusCounts.rejected,
        cancelledOrders: statusCounts.cancelled,
        statusDistribution: statusCounts,
        monthlyRevenue: monthlyBuckets,
        categoryBreakdown,
        recentOrders: scopedOrders.slice(0, 8),
        dbConnected: pgConnected
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Studio Products Listing (Super Admin/Admin sees all; Merchant sees ONLY own products)
export const getStudioProducts = async (req, res) => {
  try {
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    const merchantId = Number(req.user?.id);
    const search = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'all').trim().toLowerCase();
    const stockFilter = String(req.query.stock || 'all').trim().toLowerCase();
    const page = parsePositiveInt(req.query.page) || 1;
    const limit = Math.min(200, parsePositiveInt(req.query.limit) || 40);

    let list = await fetchAllProductsSafe();
    if (isMerchant) {
      list = list.filter((p) => Number(p.merchantId) === merchantId);
    }

    if (category && category !== 'all') {
      list = list.filter((p) => matchesCategorySlug(p.category, category));
    }
    if (search) {
      list = list.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(search) ||
          (p.brand || '').toLowerCase().includes(search) ||
          (p.sku || '').toLowerCase().includes(search) ||
          (p.category || '').toLowerCase().includes(search)
      );
    }
    if (stockFilter === 'low') {
      list = list.filter((p) => (p.stock || 0) > 0 && (p.stock || 0) < 15);
    } else if (stockFilter === 'out') {
      list = list.filter((p) => (p.stock || 0) <= 0);
    } else if (stockFilter === 'in') {
      list = list.filter((p) => (p.stock || 0) >= 15);
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const items = list.slice(offset, offset + limit);

    return res.json({
      success: true,
      total,
      page,
      totalPages,
      data: items
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Category Management (GET for all studio users; POST/PUT/DELETE for Admin/SuperAdmin)
export const getStudioCategories = async (req, res) => {
  try {
    const allProducts = await fetchAllProductsSafe();
    let cats = [];
    try {
      const catRes = await pool.query('SELECT id, name, slug, icon, item_count, created_at FROM categories ORDER BY id ASC');
      if (catRes.rows.length > 0) {
        cats = catRes.rows.map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
          icon: r.icon || 'tag',
          count: allProducts.filter((p) => matchesCategorySlug(p.category, r.slug)).length || r.item_count || 0
        }));
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    if (cats.length === 0) {
      const supabase = getSupabaseClient();
      if (supabase && !isTestEnv()) {
        try {
          const { data: sbCats } = await supabase.from('categories').select('*').order('id', { ascending: true });
          if (Array.isArray(sbCats) && sbCats.length > 0) {
            cats = sbCats.map((r) => ({
              id: r.id,
              name: r.name,
              slug: r.slug,
              icon: r.icon || 'tag',
              count: allProducts.filter((p) => matchesCategorySlug(p.category, r.slug)).length || r.item_count || 0
            }));
          }
        } catch {}
      }
    }

    if (cats.length === 0) {
      cats = getMemoryCategories().map((c) => ({
        ...c,
        count: allProducts.filter((p) => matchesCategorySlug(p.category, c.slug)).length
      }));
    }

    return res.json({ success: true, count: cats.length, data: cats });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createStudioCategory = async (req, res) => {
  try {
    const { name, slug, icon = 'tag' } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Category name is required (min 2 characters).' });
    }
    const cleanName = name.trim().slice(0, 80);
    const cleanSlug = (
      (slug && typeof slug === 'string' && slug.trim()) ||
      cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    ).toLowerCase();

    try {
      const ins = await pool.query(
        `INSERT INTO categories (name, slug, icon, item_count) VALUES ($1, $2, $3, 0) RETURNING *`,
        [cleanName, cleanSlug, String(icon).slice(0, 60)]
      );
      return res.status(201).json({ success: true, data: ins.rows[0] });
    } catch (dbErr) {
      if (dbErr.code === '23505') {
        return res.status(409).json({ success: false, message: 'A category with this slug already exists.' });
      }
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const memCats = getMemoryCategories();
    if (memCats.some((c) => c.slug.toLowerCase() === cleanSlug)) {
      return res.status(409).json({ success: false, message: 'A category with this slug already exists.' });
    }
    const newCat = {
      id: (memCats.length > 0 ? Math.max(...memCats.map((c) => c.id || 0)) : 0) + 1,
      name: cleanName,
      slug: cleanSlug,
      icon: String(icon).slice(0, 60),
      count: 0
    };
    setMemoryCategories([...memCats, newCat]);
    return res.status(201).json({ success: true, data: newCat });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateStudioCategory = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    const { name, icon } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }
    const cleanName = name.trim().slice(0, 80);

    try {
      const upd = await pool.query(
        `UPDATE categories SET name = $1, icon = COALESCE($2, icon) WHERE id = $3 RETURNING *`,
        [cleanName, icon ? String(icon).slice(0, 60) : null, id]
      );
      if (upd.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Category not found.' });
      }
      return res.json({ success: true, data: upd.rows[0] });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const memCats = getMemoryCategories();
    const idx = memCats.findIndex((c) => Number(c.id) === id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Category not found.' });
    const updated = { ...memCats[idx], name: cleanName, ...(icon ? { icon: String(icon).slice(0, 60) } : {}) };
    memCats[idx] = updated;
    setMemoryCategories([...memCats]);
    return res.json({ success: true, data: updated });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteStudioCategory = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid category ID.' });

    try {
      const del = await pool.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
      if (del.rows.length === 0) return res.status(404).json({ success: false, message: 'Category not found.' });
      await syncCategoryCounts();
      return res.json({ success: true, message: 'Category deleted.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const memCats = getMemoryCategories();
    if (!memCats.some((c) => Number(c.id) === id)) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }
    setMemoryCategories(memCats.filter((c) => Number(c.id) !== id));
    return res.json({ success: true, message: 'Category deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Customers List (Admin & Super Admin Only)
export const getStudioCustomers = async (req, res) => {
  try {
    const [allUsers, allOrders] = await Promise.all([fetchAllUsersSafe(), fetchAllOrdersSafe()]);
    const customers = allUsers.filter((u) => u.role === 'customer');

    const enriched = customers.map((c) => {
      const custOrders = allOrders.filter(
        (o) =>
          (o.userId && Number(o.userId) === Number(c.id)) ||
          (c.email && o.customerEmail && o.customerEmail.toLowerCase() === c.email.toLowerCase())
      );
      const totalSpent = Number(
        custOrders
          .filter((o) => o.orderStatus !== 'cancelled' && o.orderStatus !== 'rejected')
          .reduce((s, o) => s + parseFloat(o.totalAmount || 0), 0)
          .toFixed(2)
      );
      return {
        ...c,
        orderCount: custOrders.length,
        totalSpent,
        lastOrderAt: custOrders[0]?.createdAt || null
      };
    });

    return res.json({ success: true, count: enriched.length, data: enriched });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Merchants & Studio Users Listing (Admin & Super Admin)
export const getStudioUsers = async (req, res) => {
  try {
    const roleFilter = String(req.query.role || 'all').trim().toLowerCase();
    const [allUsers, allProducts, allOrders] = await Promise.all([
      fetchAllUsersSafe(),
      fetchAllProductsSafe(),
      fetchAllOrdersSafe()
    ]);

    let list = allUsers;
    if (roleFilter === 'staff') {
      list = allUsers.filter((u) => ['super_admin', 'admin', 'merchant'].includes(u.role));
    } else if (roleFilter !== 'all') {
      list = allUsers.filter((u) => u.role === roleFilter);
    }

    const enriched = list.map((u) => {
      if (u.role !== 'merchant') return { ...u, productCount: 0, merchantSales: 0 };
      const mProducts = allProducts.filter((p) => Number(p.merchantId) === Number(u.id));
      const mProdIds = new Set(mProducts.map((p) => Number(p.id)));
      let merchantSales = 0;
      for (const o of allOrders) {
        if (o.orderStatus === 'cancelled' || o.orderStatus === 'rejected') continue;
        for (const it of o.items || []) {
          if (mProdIds.has(Number(it.id))) {
            merchantSales += parseFloat(it.price || 0) * (parseInt(it.quantity, 10) || 1);
          }
        }
      }
      return {
        ...u,
        productCount: mProducts.length,
        merchantSales: Number(merchantSales.toFixed(2))
      };
    });

    return res.json({ success: true, count: enriched.length, data: enriched });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Create Merchant or Admin/Super Admin Staff Account
export const createStudioStaffAccount = async (req, res) => {
  try {
    const actorRole = String(req.user?.role || '').toLowerCase();
    const {
      fullName,
      email: rawEmail,
      username: rawUsername,
      password = '',
      storeName = '',
      phone = '',
      role: requestedRole = 'merchant'
    } = req.body || {};

    const targetRole = String(requestedRole || 'merchant').trim().toLowerCase();
    if (!['merchant', 'admin', 'super_admin'].includes(targetRole)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid studio role. Allowed: merchant, admin, super_admin.'
      });
    }

    // Strict RBAC escalation guard: ONLY Super Admin can create admin or super_admin accounts!
    if ((targetRole === 'admin' || targetRole === 'super_admin') && !isSuperAdminRole(actorRole)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Only a Super Admin can create Admin or Super Admin accounts.'
      });
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Full name is required (min 2 characters).' });
    }
    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }
    const cleanEmail = emailCheck.email;

    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({ success: false, message: pwdCheck.message });
    }

    const cleanUsername = (
      (rawUsername && typeof rawUsername === 'string' && rawUsername.trim()) ||
      cleanEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 32) ||
      targetRole
    ).toLowerCase();

    const cleanFullName = fullName.trim().slice(0, 120);
    const cleanStoreName = String(storeName || (targetRole === 'merchant' ? `${cleanFullName} Store` : 'VibeBazzar HQ')).trim().slice(0, 140);
    const passwordHash = await bcrypt.hash(password, 12);

    let created = null;
    try {
      const existing = await pool.query(
        'SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1',
        [cleanEmail, cleanUsername]
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({ success: false, message: 'An account with this email or username already exists.' });
      }

      const ins = await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, phone, store_name, role, email_verified)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         RETURNING id, username, email, full_name, phone, store_name, role, created_at`,
        [cleanUsername, cleanEmail, passwordHash, cleanFullName, String(phone || '').slice(0, 30), cleanStoreName, targetRole]
      );
      created = ins.rows[0];
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (!created && supabase && !isTestEnv()) {
      const { data: existingSb } = await supabase
        .from('users')
        .select('id')
        .ilike('email', cleanEmail)
        .limit(1)
        .maybeSingle();
      if (existingSb) {
        return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      }
      const { data: insSb, error: sbErr } = await supabase
        .from('users')
        .insert({
          username: cleanUsername,
          email: cleanEmail,
          password_hash: passwordHash,
          full_name: cleanFullName,
          phone: String(phone || '').slice(0, 30),
          role: targetRole,
          email_verified: true
        })
        .select('id, username, email, full_name, phone, role, created_at')
        .single();
      if (sbErr) {
        return res.status(400).json({ success: false, message: sbErr.message });
      }
      created = { ...insSb, store_name: cleanStoreName };
    }

    if (!created) {
      const store = getFallbackUsersStore();
      const dup = store.users.find(
        (u) => (u.email && u.email.toLowerCase() === cleanEmail) || u.username === cleanUsername
      );
      if (dup) {
        return res.status(409).json({ success: false, message: 'An account with this email or username already exists.' });
      }
      created = {
        id: store.nextId(),
        username: cleanUsername,
        email: cleanEmail,
        password_hash: passwordHash,
        full_name: cleanFullName,
        phone: String(phone || '').slice(0, 30),
        store_name: cleanStoreName,
        role: targetRole,
        email_verified: true,
        created_at: new Date().toISOString()
      };
      store.users.push(created);
    }

    return res.status(201).json({
      success: true,
      message: `${targetRole} account created for ${cleanEmail}.`,
      data: {
        id: created.id,
        username: created.username,
        email: created.email,
        fullName: created.full_name,
        phone: created.phone || '',
        storeName: created.store_name || cleanStoreName,
        role: (created.role || targetRole).toLowerCase(),
        createdAt: created.created_at
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Update User Role (Super Admin manages all roles; Admin can only assign customer/merchant)
export const updateUserRole = async (req, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) return res.status(400).json({ success: false, message: 'Invalid user ID.' });

    const actorRole = String(req.user?.role || '').toLowerCase();
    const nextRole = String(req.body?.role || '').trim().toLowerCase();

    if (!VALID_ROLES.includes(nextRole)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Allowed roles: ${VALID_ROLES.join(', ')}`
      });
    }

    if (Number(req.user?.id) === targetId && isSuperAdminRole(actorRole) && nextRole !== 'super_admin') {
      return res.status(400).json({
        success: false,
        message: 'You cannot demote your own Super Admin account.'
      });
    }

    if ((nextRole === 'admin' || nextRole === 'super_admin') && !isSuperAdminRole(actorRole)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Only a Super Admin can grant Admin or Super Admin privileges.'
      });
    }

    // Fetch existing user first to prevent non-super_admin modifying an existing admin/super_admin
    const allUsers = await fetchAllUsersSafe();
    const target = allUsers.find((u) => Number(u.id) === targetId);
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (isAdminRole(target.role) && !isSuperAdminRole(actorRole)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Only a Super Admin can modify Administrator roles.'
      });
    }

    try {
      const upd = await pool.query(
        'UPDATE users SET role = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, username, email, full_name, role',
        [nextRole, targetId]
      );
      if (upd.rows.length > 0) {
        return res.json({ success: true, data: upd.rows[0] });
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && !isTestEnv()) {
      const { data: sbUpd, error: sbErr } = await supabase
        .from('users')
        .update({ role: nextRole })
        .eq('id', targetId)
        .select('id, username, email, full_name, role')
        .single();
      if (!sbErr && sbUpd) {
        return res.json({ success: true, data: sbUpd });
      }
    }

    const store = getFallbackUsersStore();
    const idx = store.users.findIndex((u) => Number(u.id) === targetId);
    if (idx === -1) return res.status(404).json({ success: false, message: 'User not found.' });
    store.users[idx] = { ...store.users[idx], role: nextRole };
    return res.json({
      success: true,
      data: {
        id: store.users[idx].id,
        username: store.users[idx].username,
        email: store.users[idx].email,
        fullName: store.users[idx].full_name || store.users[idx].fullName,
        role: nextRole
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Coupons & Discounts CRUD (Merchant scoped to own coupons; Admin/SuperAdmin sees all)
export const getStudioCoupons = async (req, res) => {
  try {
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    const coupons = await fetchCouponsSafe();
    const scoped = isMerchant
      ? coupons.filter((c) => Number(c.merchantId) === Number(req.user.id))
      : coupons;
    return res.json({ success: true, count: scoped.length, data: scoped });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createStudioCoupon = async (req, res) => {
  try {
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    const {
      code = '',
      description = '',
      discountType = 'percent',
      discountValue,
      minOrderAmount = 0,
      maxDiscount = null,
      expiresAt = null,
      usageLimit = 500
    } = req.body || {};

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3 || cleanCode.length > 32) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code must be 3 to 32 alphanumeric characters.'
      });
    }

    const type = discountType === 'fixed' ? 'fixed' : 'percent';
    const valueNum = parseFloat(discountValue);
    if (!Number.isFinite(valueNum) || valueNum <= 0 || (type === 'percent' && valueNum > 90)) {
      return res.status(400).json({
        success: false,
        message: type === 'percent'
          ? 'Percent discount must be between 1 and 90.'
          : 'Fixed discount must be greater than 0.'
      });
    }

    const minAmountNum = Math.max(0, parseFloat(minOrderAmount || 0) || 0);
    const maxDiscNum = maxDiscount !== null && maxDiscount !== '' ? Math.max(0, parseFloat(maxDiscount)) : null;
    const merchantId = isMerchant ? Number(req.user.id) : null;

    try {
      const ins = await pool.query(
        `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, max_discount, merchant_id, active, usage_limit, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9)
         RETURNING *`,
        [cleanCode, String(description).slice(0, 300), type, valueNum, minAmountNum, maxDiscNum, merchantId, parsePositiveInt(usageLimit) || 500, expiresAt || null]
      );
      const r = ins.rows[0];
      return res.status(201).json({
        success: true,
        data: {
          id: r.id,
          code: r.code,
          description: r.description,
          discountType: r.discount_type,
          discountValue: parseFloat(r.discount_value),
          minOrderAmount: parseFloat(r.min_order_amount),
          maxDiscount: r.max_discount !== null ? parseFloat(r.max_discount) : null,
          merchantId: r.merchant_id,
          active: r.active,
          usageLimit: r.usage_limit,
          usedCount: r.used_count || 0,
          expiresAt: r.expires_at,
          createdAt: r.created_at
        }
      });
    } catch (dbErr) {
      if (dbErr.code === '23505') {
        return res.status(409).json({ success: false, message: `Coupon code "${cleanCode}" already exists.` });
      }
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && !isTestEnv()) {
      try {
        const { data: sbIns, error: sbErr } = await supabase
          .from('coupons')
          .insert({
            code: cleanCode,
            description: String(description).slice(0, 300),
            discount_type: type,
            discount_value: valueNum,
            min_order_amount: minAmountNum,
            max_discount: maxDiscNum,
            merchant_id: merchantId,
            active: true,
            usage_limit: parsePositiveInt(usageLimit) || 500,
            expires_at: expiresAt || null
          })
          .select('*')
          .single();
        if (!sbErr && sbIns) {
          return res.status(201).json({
            success: true,
            data: {
              id: sbIns.id,
              code: sbIns.code,
              description: sbIns.description,
              discountType: sbIns.discount_type,
              discountValue: parseFloat(sbIns.discount_value),
              minOrderAmount: parseFloat(sbIns.min_order_amount),
              maxDiscount: sbIns.max_discount,
              merchantId: sbIns.merchant_id,
              active: sbIns.active,
              usageLimit: sbIns.usage_limit,
              usedCount: sbIns.used_count || 0,
              expiresAt: sbIns.expires_at,
              createdAt: sbIns.created_at
            }
          });
        }
      } catch {}
    }

    if (fallbackCoupons.some((c) => c.code === cleanCode)) {
      return res.status(409).json({ success: false, message: `Coupon code "${cleanCode}" already exists.` });
    }
    const createdMem = {
      id: fallbackCouponSeq++,
      code: cleanCode,
      description: String(description).slice(0, 300),
      discountType: type,
      discountValue: valueNum,
      minOrderAmount: minAmountNum,
      maxDiscount: maxDiscNum,
      merchantId,
      active: true,
      usageLimit: parsePositiveInt(usageLimit) || 500,
      usedCount: 0,
      expiresAt: expiresAt || null,
      createdAt: new Date().toISOString()
    };
    fallbackCoupons.unshift(createdMem);
    return res.status(201).json({ success: true, data: createdMem });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const toggleStudioCoupon = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid coupon ID.' });
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';

    const existingList = await fetchCouponsSafe();
    const target = existingList.find((c) => Number(c.id) === id);
    if (!target) return res.status(404).json({ success: false, message: 'Coupon not found.' });
    if (isMerchant && Number(target.merchantId) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Forbidden. You can only manage your own coupons.' });
    }

    const nextActive = req.body?.active !== undefined ? Boolean(req.body.active) : !target.active;

    try {
      const upd = await pool.query('UPDATE coupons SET active = $1 WHERE id = $2 RETURNING *', [nextActive, id]);
      if (upd.rows.length > 0) {
        return res.json({ success: true, data: { ...target, active: upd.rows[0].active } });
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && !isTestEnv()) {
      try {
        const { data: sbUpd, error: sbErr } = await supabase
          .from('coupons')
          .update({ active: nextActive })
          .eq('id', id)
          .select('*')
          .single();
        if (!sbErr && sbUpd) return res.json({ success: true, data: { ...target, active: sbUpd.active } });
      } catch {}
    }

    const idx = fallbackCoupons.findIndex((c) => Number(c.id) === id);
    if (idx !== -1) fallbackCoupons[idx].active = nextActive;
    return res.json({ success: true, data: { ...target, active: nextActive } });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteStudioCoupon = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid coupon ID.' });
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';

    const existingList = await fetchCouponsSafe();
    const target = existingList.find((c) => Number(c.id) === id);
    if (!target) return res.status(404).json({ success: false, message: 'Coupon not found.' });
    if (isMerchant && Number(target.merchantId) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Forbidden. You can only delete your own coupons.' });
    }

    try {
      await pool.query('DELETE FROM coupons WHERE id = $1', [id]);
      return res.json({ success: true, message: 'Coupon deleted.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && !isTestEnv()) {
      try {
        await supabase.from('coupons').delete().eq('id', id);
        return res.json({ success: true, message: 'Coupon deleted.' });
      } catch {}
    }

    fallbackCoupons = fallbackCoupons.filter((c) => Number(c.id) !== id);
    return res.json({ success: true, message: 'Coupon deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
