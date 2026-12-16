import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../config/db.js';
import { productsData, categoriesData, reviewsData } from '../data/initialData.js';
import { seedCatalogData } from '../config/migrate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const CATEGORY_GROUPS = {
  'kids-wear': ['kids wear', 'kids-wear'],
  'kids wear': ['kids wear', 'kids-wear'],
  'home-kitchen': ['home & kitchen', 'home-kitchen'],
  'home & kitchen': ['home & kitchen', 'home-kitchen'],
  'toys-games': ['toys & games', 'toys-games'],
  'toys & games': ['toys & games', 'toys-games'],
  footwear: ['footwear'],
  electronics: ['electronics'],
  'womens-fashion': ["women's fashion", 'womens-fashion'],
  "women's fashion": ["women's fashion", 'womens-fashion'],
  'beauty-personal-care': ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  'beauty & personal care': ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  beauty: ['beauty & personal care', 'beauty-personal-care', 'beauty'],
  'grocery-gourmet': ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  'grocery & gourmet': ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  grocery: ['grocery & gourmet', 'grocery-gourmet', 'grocery'],
  'mens-fashion': ["men's fashion", 'mens-fashion'],
  "men's fashion": ["men's fashion", 'mens-fashion'],
  'bags-accessories': ['bags & accessories', 'bags-accessories', 'accessories'],
  'bags & accessories': ['bags & accessories', 'bags-accessories', 'accessories'],
  accessories: ['bags & accessories', 'bags-accessories', 'accessories'],
  'books-stationery': ['books & stationery', 'books-stationery'],
  'books & stationery': ['books & stationery', 'books-stationery'],
  'sports-fitness': ['sports & fitness', 'sports-fitness', 'sports'],
  'sports & fitness': ['sports & fitness', 'sports-fitness', 'sports'],
  sports: ['sports & fitness', 'sports-fitness', 'sports'],
  fashion: ["women's fashion", "men's fashion", 'kids wear', 'footwear', 'womens-fashion', 'mens-fashion', 'kids-wear', 'fashion'],
  'mens-clothing': ["men's fashion", 'mens-fashion'],
  'womens-clothing': ["women's fashion", 'womens-fashion'],
  mobiles: ['electronics'],
  appliances: ['home & kitchen', 'electronics', 'home-kitchen']
};

export const expandCategorySlugs = (slug) => {
  if (!slug || slug === 'all') return [];
  const clean = String(slug).trim().toLowerCase();
  if (CATEGORY_GROUPS[clean]) return CATEGORY_GROUPS[clean];
  return [clean, clean.replace(/-/g, ' ')];
};

export const matchesCategorySlug = (productCategory, targetSlug) => {
  if (!targetSlug || targetSlug === 'all') return true;
  const prodCat = String(productCategory || '').trim().toLowerCase();
  const allowed = expandCategorySlugs(targetSlug);
  return allowed.includes(prodCat);
};

// In-memory mutable cache used ONLY when PostgreSQL is unreachable
let memoryProducts = productsData.map((p) => ({
  ...p,
  costPrice: p.costPrice || parseFloat((p.price * 0.6).toFixed(2))
}));

let memoryCategories = categoriesData.map((c) => ({ ...c }));
let memoryReviews = reviewsData.map((r) => ({ ...r }));

let catalogReadyPromise = null;
let dbSeeded = false;

/**
 * Ensures live PostgreSQL has Phase 2 schema columns & 60+ demo products once per server process.
 */
export const ensureCatalogReady = async () => {
  if (dbSeeded) return;
  if (!catalogReadyPromise) {
    catalogReadyPromise = (async () => {
      try {
        const schemaPath = path.resolve(__dirname, '../../schema.sql');
        const sql = fs.readFileSync(schemaPath, 'utf8');
        await pool.query(sql);
        const countRes = await pool.query('SELECT COUNT(*) FROM products');
        const legacyRes = await pool.query(
          "SELECT COUNT(*) FROM products WHERE slug IS NULL OR slug = '' OR image_default LIKE '/assets/images/%' OR image_default LIKE 'https://loremflickr.com/%'"
        );
        const count = parseInt(countRes.rows[0].count, 10);
        const legacyCount = parseInt(legacyRes.rows[0].count, 10);
        if (count < productsData.length || legacyCount > 0) {
          await seedCatalogData(pool);
        }
        dbSeeded = true;
      } catch (err) {
        if (!isDbConnectionError(err)) {
          console.warn('Catalog readiness notice:', err.message);
        }
      } finally {
        catalogReadyPromise = null;
      }
    })();
  }
  await catalogReadyPromise;
};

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

export const formatProductRow = (r) => {
  const price = parseFloat(r.price);
  const originalPrice = r.original_price ? parseFloat(r.original_price) : null;
  const discountPercent =
    r.discount_percent && r.discount_percent > 0
      ? parseInt(r.discount_percent, 10)
      : originalPrice && originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : 0;
  const stock = r.stock !== undefined && r.stock !== null ? parseInt(r.stock, 10) : 50;
  const parsedImages = Array.isArray(r.images) && r.images.length > 0
    ? r.images
    : [r.image_default, r.image_hover].filter(Boolean);

  return {
    id: r.id,
    slug: r.slug || `product-${r.id}`,
    title: r.title,
    brand: r.brand || 'VibeBazzar',
    category: r.category,
    subcategory: r.subcategory || '',
    badge: r.badge || (discountPercent > 0 ? `${discountPercent}% OFF` : ''),
    price,
    costPrice:
      r.cost_price !== null && r.cost_price !== undefined
        ? parseFloat(r.cost_price)
        : parseFloat((price * 0.6).toFixed(2)),
    originalPrice,
    discountPercent,
    currency: r.currency || 'INR',
    rating: parseFloat(r.rating || 5),
    ratingCount: r.rating_count || 0,
    stock,
    sold: r.sold || 0,
    sku: r.sku || `VB-${String(r.id).padStart(4, '0')}`,
    availability: r.availability || (stock > 0 ? (stock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock'),
    imageDefault: r.image_default,
    imageHover: r.image_hover || r.image_default,
    images: parsedImages,
    specifications: r.specifications && typeof r.specifications === 'object' ? r.specifications : {},
    merchantId: r.merchant_id ?? r.specifications?._merchantId ?? null,
    keywords: r.keywords || '',
    isNew: Boolean(r.is_new),
    isTrending: Boolean(r.is_trending),
    isTopRated: Boolean(r.is_top_rated),
    isDealOfDay: Boolean(r.is_deal_of_day),
    description: r.description || ''
  };
};

export const getMemoryProducts = () => memoryProducts;
export const setMemoryProducts = (nextProducts) => { memoryProducts = nextProducts; };
export const getMemoryCategories = () => memoryCategories;
export const setMemoryCategories = (nextCategories) => { memoryCategories = nextCategories; };
export const getMemoryReviews = () => memoryReviews;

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
 * Shared catalog search, filter, sort, facet & pagination helper.
 */
export const applyCatalogFiltersAndSort = (items, query = {}) => {
  const searchTerm = String(query.q || query.search || '').trim().toLowerCase();
  const category = String(query.category || 'all').trim().toLowerCase();
  const subcategory = String(query.subcategory || '').trim().toLowerCase();
  const brandsParam = String(query.brand || '').trim();
  const selectedBrands = brandsParam
    ? brandsParam.split(',').map((b) => b.trim().toLowerCase()).filter(Boolean)
    : [];
  const minPrice = query.minPrice !== undefined && query.minPrice !== '' ? Number(query.minPrice) : null;
  const maxPrice = query.maxPrice !== undefined && query.maxPrice !== '' ? Number(query.maxPrice) : null;
  const minRating = query.minRating !== undefined && query.minRating !== '' ? Number(query.minRating) : null;
  const minDiscount = query.minDiscount !== undefined && query.minDiscount !== '' ? Number(query.minDiscount) : null;
  const availability = String(query.availability || '').trim().toLowerCase();
  const filter = String(query.filter || '').trim().toLowerCase();
  const sort = String(query.sort || 'relevance').trim().toLowerCase();

  const tokens = searchTerm ? searchTerm.split(/\s+/).filter(Boolean) : [];

  // 1. Base match (category + search + filter) BEFORE computing facets so brand facets reflect the current department/search
  const baseMatched = items
    .map((p) => {
      if (category && category !== 'all' && !matchesCategorySlug(p.category, category)) {
        return null;
      }
      if (filter === 'trending' && !p.isTrending) return null;
      if (filter === 'new' && !p.isNew) return null;
      if (filter === 'top_rated' && !p.isTopRated) return null;
      if (filter === 'deal_of_day' && !p.isDealOfDay) return null;
      if (filter === 'deals' && !(p.discountPercent > 0 || (p.originalPrice && p.originalPrice > p.price))) return null;

      let score = 0;
      if (tokens.length > 0) {
        const titleL = (p.title || '').toLowerCase();
        const brandL = (p.brand || '').toLowerCase();
        const catL = (p.category || '').toLowerCase();
        const subL = (p.subcategory || '').toLowerCase();
        const descL = (p.description || '').toLowerCase();
        const slugL = (p.slug || '').toLowerCase();
        const kwL = (p.keywords || '').toLowerCase();
        const haystack = `${titleL} ${brandL} ${catL} ${subL} ${descL} ${slugL} ${kwL}`;

        const allTokensMatch = tokens.every((t) => haystack.includes(t));
        if (!allTokensMatch) return null;

        if (titleL.includes(searchTerm)) score += 30;
        if (brandL === searchTerm) score += 25;
        else if (brandL.includes(searchTerm)) score += 15;
        for (const t of tokens) {
          if (titleL.includes(t)) score += 10;
          if (brandL.includes(t)) score += 8;
          if (catL.includes(t) || subL.includes(t)) score += 6;
          if (kwL.includes(t)) score += 4;
          if (descL.includes(t)) score += 2;
        }
      } else {
        score = (p.sold || 0) * 0.2 + (p.rating || 4) * 5;
      }

      return { ...p, _relevanceScore: score };
    })
    .filter(Boolean);

  // Compute facets from baseMatched
  const brandCounts = new Map();
  const subCounts = new Map();
  let minObserved = Infinity;
  let maxObserved = 0;

  for (const p of baseMatched) {
    if (p.brand) {
      brandCounts.set(p.brand, (brandCounts.get(p.brand) || 0) + 1);
    }
    if (p.subcategory) {
      subCounts.set(p.subcategory, (subCounts.get(p.subcategory) || 0) + 1);
    }
    if (p.price < minObserved) minObserved = p.price;
    if (p.price > maxObserved) maxObserved = p.price;
  }

  // 2. Apply attribute filters (brand, subcategory, price, rating, discount, availability)
  const filtered = baseMatched.filter((p) => {
    if (subcategory && (p.subcategory || '').toLowerCase() !== subcategory) return false;
    if (selectedBrands.length > 0 && !selectedBrands.includes((p.brand || '').toLowerCase())) return false;
    if (minPrice !== null && Number.isFinite(minPrice) && p.price < minPrice) return false;
    if (maxPrice !== null && Number.isFinite(maxPrice) && p.price > maxPrice) return false;
    if (minRating !== null && Number.isFinite(minRating) && (p.rating || 0) < minRating) return false;
    if (minDiscount !== null && Number.isFinite(minDiscount) && (p.discountPercent || 0) < minDiscount) return false;
    if (availability === 'in_stock' && (p.stock ?? 0) <= 0) return false;
    return true;
  });

  // 3. Apply sorting
  filtered.sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'rating':
        return (b.rating || 0) - (a.rating || 0) || (b.ratingCount || 0) - (a.ratingCount || 0);
      case 'discount':
        return (b.discountPercent || 0) - (a.discountPercent || 0);
      case 'popularity':
        return (b.sold || 0) - (a.sold || 0) || (b.ratingCount || 0) - (a.ratingCount || 0);
      case 'newest':
        return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || b.id - a.id;
      case 'relevance':
      default:
        return (b._relevanceScore || 0) - (a._relevanceScore || 0) || (b.sold || 0) - (a.sold || 0);
    }
  });

  // 4. Paginate
  const total = filtered.length;
  const page = parsePositiveInt(query.page) || 1;
  const limit = parsePositiveInt(query.limit) || (query.page ? 24 : Math.max(total, 24));
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const paged = filtered.slice(start, start + limit).map(({ _relevanceScore, ...rest }) => rest);

  return {
    data: paged,
    total,
    page: safePage,
    limit,
    totalPages,
    facets: {
      brands: [...brandCounts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      subcategories: [...subCounts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      priceRange: {
        min: Number.isFinite(minObserved) ? minObserved : 0,
        max: maxObserved
      }
    }
  };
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

  if (body.brand !== undefined) {
    if (typeof body.brand !== 'string' || !body.brand.trim()) {
      errors.push('Brand must be a non-empty string.');
    } else {
      sanitized.brand = body.brand.trim().slice(0, 100);
    }
  } else if (!isUpdate) {
    sanitized.brand = 'VibeBazzar';
  }

  if (!isUpdate || body.category !== undefined) {
    if (typeof body.category !== 'string' || body.category.trim().length < 2 || body.category.trim().length > 100) {
      errors.push('Category must be a non-empty string up to 100 characters.');
    } else {
      sanitized.category = body.category.trim().toLowerCase();
    }
  }

  if (body.subcategory !== undefined) {
    sanitized.subcategory = typeof body.subcategory === 'string' ? body.subcategory.trim().slice(0, 100) : '';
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
    sanitized.imageDefault = '/images/products/fashion/mens-winter-bomber-jacket.webp';
  }

  if (body.imageHover !== undefined && body.imageHover !== '') {
    if (!isSafeImagePathOrUrl(body.imageHover)) {
      errors.push('imageHover must be a valid HTTP(S) URL or relative /images or /assets path.');
    } else {
      sanitized.imageHover = body.imageHover.trim();
    }
  } else if (!isUpdate) {
    sanitized.imageHover = sanitized.imageDefault || '/images/products/fashion/mens-winter-bomber-jacket-alt.webp';
  }

  if (body.sku !== undefined && typeof body.sku === 'string') {
    sanitized.sku = body.sku.trim().slice(0, 100);
  }
  if (body.keywords !== undefined && typeof body.keywords === 'string') {
    sanitized.keywords = body.keywords.trim().slice(0, 1000);
  }
  if (Array.isArray(body.images)) {
    sanitized.images = body.images.filter(isSafeImagePathOrUrl);
  }
  if (body.specifications && typeof body.specifications === 'object' && !Array.isArray(body.specifications)) {
    sanitized.specifications = body.specifications;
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

export const fetchAuthoritativeProduct = async (productIdOrSlug, dbClient = pool) => {
  const id = parsePositiveInt(productIdOrSlug);
  const slugKey = !id && productIdOrSlug ? String(productIdOrSlug).trim() : '';
  if (!id && !slugKey) return null;

  try {
    await ensureCatalogReady();
    const res = id
      ? await dbClient.query('SELECT * FROM products WHERE id = $1', [id])
      : await dbClient.query('SELECT * FROM products WHERE LOWER(slug) = LOWER($1) LIMIT 1', [slugKey]);
    if (res.rows.length > 0) {
      return formatProductRow(res.rows[0]);
    }
    return null;
  } catch (err) {
    if (isDbConnectionError(err)) {
      if (id) {
        return memoryProducts.find((p) => p.id === id) || null;
      }
      const lowerSlug = slugKey.toLowerCase();
      return memoryProducts.find((p) => (p.slug || '').toLowerCase() === lowerSlug) || null;
    }
    throw err;
  }
};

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

  memoryCategories = memoryCategories.map((cat) => ({
    ...cat,
    count: memoryProducts.filter((p) => matchesCategorySlug(p.category, cat.slug)).length
  }));
};
