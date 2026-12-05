import { pool } from '../config/db.js';
import { productsData, categoriesData } from '../data/initialData.js';

// In-memory mutable cache used ONLY when PostgreSQL is unreachable
let memoryProducts = productsData.map((p) => ({
  ...p,
  costPrice: p.costPrice || parseFloat((p.price * 0.6).toFixed(2))
}));

let memoryCategories = categoriesData.map((c) => ({ ...c }));

/**
 * Determine whether a database error indicates a connectivity / infrastructure
 * failure (where in-memory fallback is appropriate) vs. a constraint/query error.
 */
export const isDbConnectionError = (err) => {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    ['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ECONNRESET', '57P01'].includes(code) ||
    msg.includes('getaddrinfo') ||
    msg.includes('connection terminated') ||
    msg.includes('timeout exceeded') ||
    msg.includes('connect')
  );
};

export const formatProductRow = (r) => ({
  id: r.id,
  title: r.title,
  category: r.category,
  badge: r.badge,
  price: parseFloat(r.price),
  costPrice: r.cost_price !== null && r.cost_price !== undefined
    ? parseFloat(r.cost_price)
    : parseFloat((parseFloat(r.price) * 0.6).toFixed(2)),
  originalPrice: r.original_price ? parseFloat(r.original_price) : null,
  rating: parseFloat(r.rating || 5),
  ratingCount: r.rating_count || 0,
  stock: r.stock !== undefined && r.stock !== null ? parseInt(r.stock, 10) : 50,
  sold: r.sold || 0,
  imageDefault: r.image_default,
  imageHover: r.image_hover || r.image_default,
  isNew: Boolean(r.is_new),
  isTrending: Boolean(r.is_trending),
  isTopRated: Boolean(r.is_top_rated),
  isDealOfDay: Boolean(r.is_deal_of_day),
  description: r.description || ''
});

export const getMemoryProducts = () => memoryProducts;

export const setMemoryProducts = (nextProducts) => {
  memoryProducts = nextProducts;
};

export const getMemoryCategories = () => memoryCategories;

export const parsePositiveInt = (val) => {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
};

const isSafeImagePathOrUrl = (val) => {
  if (typeof val !== 'string' || !val.trim()) return false;
  const trimmed = val.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * Validate and sanitize create/update product payloads.
 */
export const validateProductPayload = (body = {}, isUpdate = false) => {
  const errors = [];
  const sanitized = {};

  if (!isUpdate || body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length < 2 || body.title.trim().length > 255) {
      errors.push('Title must be a string between 2 and 255 characters.');
    } else {
      sanitized.title = body.title.trim();
    }
  }

  if (!isUpdate || body.category !== undefined) {
    if (typeof body.category !== 'string' || body.category.trim().length < 2 || body.category.trim().length > 100) {
      errors.push('Category must be a non-empty string up to 100 characters.');
    } else {
      sanitized.category = body.category.trim().toLowerCase();
    }
  }

  if (!isUpdate || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > 10000000) {
      errors.push('Price must be a valid positive number.');
    } else {
      sanitized.price = Number(price.toFixed(2));
    }
  }

  if (body.costPrice !== undefined && body.costPrice !== null && body.costPrice !== '') {
    const costPrice = Number(body.costPrice);
    if (!Number.isFinite(costPrice) || costPrice < 0 || costPrice > 10000000) {
      errors.push('Cost price must be a non-negative number.');
    } else {
      sanitized.costPrice = Number(costPrice.toFixed(2));
    }
  }

  if (body.originalPrice !== undefined && body.originalPrice !== null && body.originalPrice !== '') {
    const originalPrice = Number(body.originalPrice);
    if (!Number.isFinite(originalPrice) || originalPrice <= 0 || originalPrice > 10000000) {
      errors.push('Original price must be a positive number.');
    } else {
      sanitized.originalPrice = Number(originalPrice.toFixed(2));
    }
  }

  if (body.stock !== undefined && body.stock !== null && body.stock !== '') {
    const stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
      errors.push('Stock must be a non-negative integer.');
    } else {
      sanitized.stock = stock;
    }
  } else if (!isUpdate) {
    sanitized.stock = 50;
  }

  if (body.badge !== undefined) {
    if (body.badge === null || body.badge === '') {
      sanitized.badge = '';
    } else if (typeof body.badge !== 'string' || body.badge.trim().length > 50) {
      errors.push('Badge must be a string up to 50 characters.');
    } else {
      sanitized.badge = body.badge.trim();
    }
  }

  if (body.description !== undefined) {
    if (body.description === null) {
      sanitized.description = '';
    } else if (typeof body.description !== 'string' || body.description.length > 5000) {
      errors.push('Description must be a string up to 5000 characters.');
    } else {
      sanitized.description = body.description.trim();
    }
  }

  if (body.imageDefault !== undefined && body.imageDefault !== '') {
    if (!isSafeImagePathOrUrl(body.imageDefault)) {
      errors.push('imageDefault must be a valid HTTP(S) URL or relative /assets path.');
    } else {
      sanitized.imageDefault = body.imageDefault.trim();
    }
  } else if (!isUpdate) {
    sanitized.imageDefault = '/assets/images/products/1.jpg';
  }

  if (body.imageHover !== undefined && body.imageHover !== '') {
    if (!isSafeImagePathOrUrl(body.imageHover)) {
      errors.push('imageHover must be a valid HTTP(S) URL or relative /assets path.');
    } else {
      sanitized.imageHover = body.imageHover.trim();
    }
  } else if (!isUpdate) {
    sanitized.imageHover = sanitized.imageDefault || '/assets/images/products/2.jpg';
  }

  for (const flag of ['isNew', 'isTrending', 'isTopRated', 'isDealOfDay']) {
    if (body[flag] !== undefined) {
      sanitized[flag] = Boolean(body[flag]);
    } else if (!isUpdate) {
      sanitized[flag] = false;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized
  };
};

/**
 * Look up authoritative products from PostgreSQL (or memory cache ONLY if DB is unreachable).
 */
export const fetchAuthoritativeProduct = async (productId, dbClient = pool) => {
  const id = parsePositiveInt(productId);
  if (!id) return null;

  try {
    const res = await dbClient.query('SELECT * FROM products WHERE id = $1', [id]);
    if (res.rows.length > 0) {
      return formatProductRow(res.rows[0]);
    }
    return null;
  } catch (err) {
    if (isDbConnectionError(err)) {
      return memoryProducts.find((p) => p.id === id) || null;
    }
    throw err;
  }
};

/**
 * Synchronize `categories.item_count` with actual live counts in `products`.
 */
export const syncCategoryCounts = async (dbClient = pool) => {
  try {
    await dbClient.query(`
      UPDATE categories c
      SET item_count = COALESCE((
        SELECT COUNT(*)::int FROM products p WHERE LOWER(p.category) = LOWER(c.slug)
      ), 0)
    `);
  } catch (err) {
    if (!isDbConnectionError(err)) {
      console.warn('Category count sync notice:', err.message);
    }
  }

  // Also keep memoryCategories in sync
  memoryCategories = memoryCategories.map((cat) => ({
    ...cat,
    count: memoryProducts.filter((p) => p.category.toLowerCase() === cat.slug.toLowerCase()).length
  }));
};
