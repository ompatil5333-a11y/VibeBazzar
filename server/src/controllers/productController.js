import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  bannersData,
  testimonialsData,
  blogsData
} from '../data/initialData.js';
import {
  ensureCatalogReady,
  isDbConnectionError,
  formatProductRow,
  fetchAuthoritativeProduct,
  getMemoryProducts,
  setMemoryProducts,
  getMemoryCategories,
  getMemoryReviews,
  parsePositiveInt,
  expandCategorySlugs,
  matchesCategorySlug,
  applyCatalogFiltersAndSort,
  validateProductPayload,
  syncCategoryCounts
} from '../services/catalogService.js';

// GET /api/products — Database-backed Search, Filtering, Sorting, Facets & Pagination
export const getAllProducts = async (req, res) => {
  try {
    const query = req.query || {};
    const searchTerm = String(query.q || query.search || '').trim();
    const category = String(query.category || 'all').trim().toLowerCase();
    const subcategory = String(query.subcategory || '').trim();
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
    const page = parsePositiveInt(query.page) || 1;
    const requestedLimit = parsePositiveInt(query.limit);

    try {
      await ensureCatalogReady();

      // Build base SQL WHERE (category + search + filter) for facets + filtered listing
      let baseWhere = 'WHERE 1=1';
      const baseParams = [];
      let pIdx = 1;

      if (category && category !== 'all') {
        const slugs = expandCategorySlugs(category);
        baseWhere += ` AND LOWER(category) = ANY($${pIdx++}::text[])`;
        baseParams.push(slugs);
      }

      if (searchTerm) {
        const tokens = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
        for (const tok of tokens) {
          baseWhere += ` AND CONCAT_WS(' ', title, slug, brand, category, subcategory, description, keywords, sku) ILIKE $${pIdx++}`;
          baseParams.push(`%${tok}%`);
        }
      }

      if (filter === 'trending') baseWhere += ' AND is_trending = true';
      if (filter === 'new') baseWhere += ' AND is_new = true';
      if (filter === 'top_rated') baseWhere += ' AND is_top_rated = true';
      if (filter === 'deal_of_day') baseWhere += ' AND is_deal_of_day = true';
      if (filter === 'deals') baseWhere += ' AND (discount_percent > 0 OR original_price > price)';

      // Facets query on base matching products
      const facetSql = `
        SELECT
          brand,
          subcategory,
          MIN(price) AS min_price,
          MAX(price) AS max_price
        FROM products
        ${baseWhere}
        GROUP BY brand, subcategory
      `;
      const facetRes = await pool.query(facetSql, baseParams);
      const brandMap = new Map();
      const subMap = new Map();
      let minObs = Infinity;
      let maxObs = 0;

      // Also get accurate brand counts
      const brandCountRes = await pool.query(
        `SELECT brand, COUNT(*)::int AS cnt FROM products ${baseWhere} AND brand IS NOT NULL AND brand <> '' GROUP BY brand ORDER BY cnt DESC, brand ASC`,
        baseParams
      );
      for (const r of brandCountRes.rows) {
        brandMap.set(r.brand, r.cnt);
      }
      const subCountRes = await pool.query(
        `SELECT subcategory, COUNT(*)::int AS cnt FROM products ${baseWhere} AND subcategory IS NOT NULL AND subcategory <> '' GROUP BY subcategory ORDER BY cnt DESC`,
        baseParams
      );
      for (const r of subCountRes.rows) {
        subMap.set(r.subcategory, r.cnt);
      }
      for (const r of facetRes.rows) {
        const mn = parseFloat(r.min_price);
        const mx = parseFloat(r.max_price);
        if (Number.isFinite(mn) && mn < minObs) minObs = mn;
        if (Number.isFinite(mx) && mx > maxObs) maxObs = mx;
      }

      // Apply attribute filters in SQL
      let fullWhere = baseWhere;
      const fullParams = [...baseParams];
      let fIdx = pIdx;

      if (subcategory) {
        fullWhere += ` AND LOWER(subcategory) = LOWER($${fIdx++})`;
        fullParams.push(subcategory);
      }
      if (selectedBrands.length > 0) {
        fullWhere += ` AND LOWER(brand) = ANY($${fIdx++}::text[])`;
        fullParams.push(selectedBrands);
      }
      if (minPrice !== null && Number.isFinite(minPrice)) {
        fullWhere += ` AND price >= $${fIdx++}`;
        fullParams.push(minPrice);
      }
      if (maxPrice !== null && Number.isFinite(maxPrice)) {
        fullWhere += ` AND price <= $${fIdx++}`;
        fullParams.push(maxPrice);
      }
      if (minRating !== null && Number.isFinite(minRating)) {
        fullWhere += ` AND rating >= $${fIdx++}`;
        fullParams.push(minRating);
      }
      if (minDiscount !== null && Number.isFinite(minDiscount)) {
        fullWhere += ` AND discount_percent >= $${fIdx++}`;
        fullParams.push(minDiscount);
      }
      if (availability === 'in_stock') {
        fullWhere += ' AND stock > 0';
      }

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM products ${fullWhere}`, fullParams);
      const total = countRes.rows[0]?.total || 0;

      const limit = requestedLimit || (query.page ? 24 : Math.max(total, 24));
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * limit;

      let orderBy = 'ORDER BY sold DESC, rating DESC, id ASC';
      switch (sort) {
        case 'price_asc':
          orderBy = 'ORDER BY price ASC, id ASC';
          break;
        case 'price_desc':
          orderBy = 'ORDER BY price DESC, id ASC';
          break;
        case 'rating':
          orderBy = 'ORDER BY rating DESC, rating_count DESC, id ASC';
          break;
        case 'discount':
          orderBy = 'ORDER BY discount_percent DESC, id ASC';
          break;
        case 'popularity':
          orderBy = 'ORDER BY sold DESC, rating_count DESC, id ASC';
          break;
        case 'newest':
          orderBy = 'ORDER BY is_new DESC, id DESC';
          break;
        case 'relevance':
        default:
          if (searchTerm) {
            fullParams.push(`%${searchTerm}%`);
            const relIdx = fIdx++;
            orderBy = `ORDER BY (CASE WHEN title ILIKE $${relIdx} THEN 3 ELSE 0 END + CASE WHEN brand ILIKE $${relIdx} THEN 2 ELSE 0 END) DESC, sold DESC, rating DESC`;
          } else {
            orderBy = 'ORDER BY id ASC';
          }
          break;
      }

      fullParams.push(limit, offset);
      const rowsRes = await pool.query(
        `SELECT * FROM products ${fullWhere} ${orderBy} LIMIT $${fIdx++} OFFSET $${fIdx++}`,
        fullParams
      );
      const formatted = rowsRes.rows.map(formatProductRow);

      return res.json({
        success: true,
        count: formatted.length,
        total,
        page: safePage,
        limit,
        totalPages,
        facets: {
          brands: [...brandMap.entries()].map(([name, count]) => ({ name, count })),
          subcategories: [...subMap.entries()].map(([name, count]) => ({ name, count })),
          priceRange: {
            min: Number.isFinite(minObs) ? minObs : 0,
            max: maxObs
          }
        },
        dataSource: 'supabase_postgresql',
        data: formatted
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('PostgreSQL query error, using seed fallback:', dbErr.message);
    }

    // In-memory fallback with identical search, filtering, sorting, facets & pagination
    const result = applyCatalogFiltersAndSort(getMemoryProducts(), query);

    return res.json({
      success: true,
      count: result.data.length,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
      facets: result.facets,
      dataSource: 'in-memory',
      data: result.data
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/products/suggestions?q=... — Fast Live Search Autocomplete
export const getSearchSuggestions = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) {
      return res.json({
        success: true,
        products: [],
        categories: [],
        brands: []
      });
    }

    let sourceProducts = [];
    let sourceCategories = getMemoryCategories();

    try {
      await ensureCatalogReady();
      const tokens = q.split(/\s+/).filter(Boolean);
      let sql = 'SELECT * FROM products WHERE 1=1';
      const params = [];
      tokens.forEach((tok, idx) => {
        sql += ` AND CONCAT_WS(' ', title, slug, brand, category, subcategory, keywords, description) ILIKE $${idx + 1}`;
        params.push(`%${tok}%`);
      });
      sql += ' ORDER BY sold DESC, rating DESC LIMIT 20';
      const dbRes = await pool.query(sql, params);
      sourceProducts = dbRes.rows.map(formatProductRow);

      const catRes = await pool.query('SELECT * FROM categories ORDER BY id ASC');
      if (catRes.rows.length > 0) {
        sourceCategories = catRes.rows.map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
          icon: r.icon,
          count: r.item_count
        }));
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      sourceProducts = applyCatalogFiltersAndSort(getMemoryProducts(), { q, limit: 20 }).data;
    }

    const matchedCategories = sourceCategories
      .filter((c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q))
      .slice(0, 4);

    const matchedBrands = [...new Set(
      sourceProducts
        .map((p) => p.brand)
        .filter((b) => b && b.toLowerCase().includes(q))
    )].slice(0, 4);

    const suggestedProducts = sourceProducts.slice(0, 6).map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      brand: p.brand,
      category: p.category,
      price: p.price,
      originalPrice: p.originalPrice,
      discountPercent: p.discountPercent,
      imageDefault: p.imageDefault
    }));

    return res.json({
      success: true,
      query: q,
      products: suggestedProducts,
      categories: matchedCategories,
      brands: matchedBrands
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/products/:id — Full Product Details (by numeric ID or slug) + Reviews + Related Products
export const getProductById = async (req, res) => {
  try {
    const rawParam = String(req.params.id || '').trim();
    const id = parsePositiveInt(rawParam);
    const slugKey = !id && rawParam ? rawParam : '';
    if (!id && !slugKey) {
      return res.status(400).json({ success: false, message: 'Invalid product ID or slug.' });
    }

    try {
      await ensureCatalogReady();
      const dbRes = id
        ? await pool.query('SELECT * FROM products WHERE id = $1', [id])
        : await pool.query('SELECT * FROM products WHERE LOWER(slug) = LOWER($1) LIMIT 1', [slugKey]);
      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      const product = formatProductRow(dbRes.rows[0]);

      // Fetch reviews & related products
      let reviews = [];
      try {
        const revRes = await pool.query(
          'SELECT id, product_id, author_name, rating, title, comment, is_verified, created_at FROM product_reviews WHERE product_id = $1 ORDER BY created_at DESC',
          [product.id]
        );
        reviews = revRes.rows.map((r) => ({
          id: r.id,
          productId: r.product_id,
          authorName: r.author_name,
          rating: r.rating,
          title: r.title,
          comment: r.comment,
          isVerified: r.is_verified,
          createdAt: r.created_at
        }));
      } catch {}

      const slugs = expandCategorySlugs(product.category);
      const relRes = await pool.query(
        'SELECT * FROM products WHERE id <> $1 AND LOWER(category) = ANY($2::text[]) ORDER BY sold DESC, rating DESC LIMIT 4',
        [product.id, slugs]
      );
      const relatedProducts = relRes.rows.map(formatProductRow);

      return res.json({
        success: true,
        data: {
          ...product,
          reviews,
          relatedProducts
        }
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on getProductById:', dbErr.message);
    }

    const allMem = getMemoryProducts();
    const product = id
      ? allMem.find((p) => p.id === id)
      : allMem.find((p) => (p.slug || '').toLowerCase() === slugKey.toLowerCase());
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const reviews = getMemoryReviews().filter((r) => r.productId === product.id);
    const relatedProducts = allMem
      .filter((p) => p.id !== product.id && matchesCategorySlug(p.category, product.category))
      .slice(0, 4);

    return res.json({
      success: true,
      data: {
        ...product,
        reviews,
        relatedProducts
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/products/:id/reviews — Add Customer Review (Protected JWT)
export const addProductReview = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    const rating = Number(req.body?.rating);
    const title = String(req.body?.title || '').trim().slice(0, 200);
    const comment = String(req.body?.comment || '').trim().slice(0, 2000);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be an integer between 1 and 5.' });
    }
    if (comment.length < 3) {
      return res.status(400).json({ success: false, message: 'Review comment must be at least 3 characters.' });
    }

    const authorName = req.user.username || 'VibeBazzar Customer';
    const userId = Number(req.user.id) > 0 && Number(req.user.id) <= 2147483647 ? parseInt(req.user.id, 10) : null;

    try {
      await ensureCatalogReady();
      const prodCheck = await pool.query('SELECT id, rating, rating_count FROM products WHERE id = $1', [id]);
      if (prodCheck.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }

      let safeUserId = userId;
      if (safeUserId) {
        const userExists = await pool.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [safeUserId]);
        if (userExists.rows.length === 0) {
          safeUserId = null;
        }
      }

      const revInsert = await pool.query(
        `INSERT INTO product_reviews (product_id, user_id, author_name, rating, title, comment, is_verified)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         RETURNING id, product_id, author_name, rating, title, comment, is_verified, created_at`,
        [id, safeUserId, authorName, rating, title || 'Verified Buyer Review', comment]
      );

      // Update aggregate product rating
      const oldRating = parseFloat(prodCheck.rows[0].rating || 5);
      const oldCount = parseInt(prodCheck.rows[0].rating_count || 0, 10);
      const nextCount = oldCount + 1;
      const nextRating = Number((((oldRating * oldCount) + rating) / nextCount).toFixed(1));
      await pool.query('UPDATE products SET rating = $1, rating_count = $2 WHERE id = $3', [nextRating, nextCount, id]);

      const r = revInsert.rows[0];
      return res.status(201).json({
        success: true,
        message: 'Review submitted successfully!',
        review: {
          id: r.id,
          productId: r.product_id,
          authorName: r.author_name,
          rating: r.rating,
          title: r.title,
          comment: r.comment,
          isVerified: r.is_verified,
          createdAt: r.created_at
        }
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const memProds = getMemoryProducts();
    const prod = memProds.find((p) => p.id === id);
    if (!prod) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    const memReviews = getMemoryReviews();
    const newRev = {
      id: Date.now(),
      productId: id,
      authorName,
      rating,
      title: title || 'Verified Buyer Review',
      comment,
      isVerified: true,
      createdAt: new Date().toISOString()
    };
    memReviews.unshift(newRev);

    const oldCount = prod.ratingCount || 0;
    prod.ratingCount = oldCount + 1;
    prod.rating = Number((((prod.rating || 5) * oldCount + rating) / prod.ratingCount).toFixed(1));

    return res.status(201).json({
      success: true,
      message: 'Review submitted successfully!',
      review: newRev
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// CREATE Product (Admin Only)
export const createProduct = async (req, res) => {
  try {
    const { valid, errors, sanitized } = validateProductPayload(req.body, false);
    if (!valid) {
      return res.status(400).json({
        success: false,
        message: errors[0],
        errors
      });
    }

    const memoryProducts = getMemoryProducts();
    const calculatedCost = sanitized.costPrice !== undefined
      ? sanitized.costPrice
      : Number((sanitized.price * 0.6).toFixed(2));
    const originalPrice = sanitized.originalPrice !== undefined
      ? sanitized.originalPrice
      : sanitized.price;
    const discountPercent = originalPrice > sanitized.price
      ? Math.round(((originalPrice - sanitized.price) / originalPrice) * 100)
      : 0;
    const nextId = memoryProducts.length > 0 ? Math.max(...memoryProducts.map((p) => p.id)) + 1 : 1;

    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    const merchantId = isMerchant
      ? Number(req.user.id)
      : (parsePositiveInt(req.body?.merchantId) || null);
    const specsPayload = {
      ...(sanitized.specifications || {}),
      ...(merchantId ? { _merchantId: merchantId } : {})
    };

    const newProduct = {
      id: nextId,
      title: sanitized.title,
      slug: `${sanitized.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${nextId}`,
      brand: sanitized.brand || 'VibeBazzar',
      category: sanitized.category,
      subcategory: sanitized.subcategory || '',
      badge: sanitized.badge || (discountPercent > 0 ? `${discountPercent}% OFF` : ''),
      price: sanitized.price,
      costPrice: calculatedCost,
      originalPrice,
      discountPercent,
      rating: 5.0,
      ratingCount: 1,
      stock: sanitized.stock,
      sold: 0,
      sku: sanitized.sku || `VB-${String(nextId).padStart(4, '0')}`,
      availability: sanitized.stock > 0 ? (sanitized.stock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock',
      imageDefault: sanitized.imageDefault,
      imageHover: sanitized.imageHover,
      images: sanitized.images || [sanitized.imageDefault, sanitized.imageHover].filter(Boolean),
      specifications: specsPayload,
      merchantId,
      keywords: sanitized.keywords || `${sanitized.title} ${sanitized.brand || ''} ${sanitized.category}`.toLowerCase(),
      isNew: sanitized.isNew,
      isTrending: sanitized.isTrending,
      isTopRated: sanitized.isTopRated,
      isDealOfDay: sanitized.isDealOfDay,
      description: sanitized.description || ''
    };

    try {
      await ensureCatalogReady();
      const dbRes = await pool.query(
        `INSERT INTO products (
          title, slug, brand, category, subcategory, badge, price, original_price,
          discount_percent, cost_price, stock, sold, sku, availability,
          image_default, image_hover, images, specifications, keywords, merchant_id,
          is_new, is_trending, is_top_rated, is_deal_of_day, description
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13, $14,
          $15, $16, $17::jsonb, $18::jsonb, $19, $20,
          $21, $22, $23, $24, $25
        )
        RETURNING *`,
        [
          newProduct.title,
          newProduct.slug,
          newProduct.brand,
          newProduct.category,
          newProduct.subcategory,
          newProduct.badge,
          newProduct.price,
          newProduct.originalPrice,
          newProduct.discountPercent,
          newProduct.costPrice,
          newProduct.stock,
          0,
          newProduct.sku,
          newProduct.availability,
          newProduct.imageDefault,
          newProduct.imageHover,
          JSON.stringify(newProduct.images),
          JSON.stringify(specsPayload),
          newProduct.keywords,
          merchantId,
          newProduct.isNew,
          newProduct.isTrending,
          newProduct.isTopRated,
          newProduct.isDealOfDay,
          newProduct.description
        ]
      );

      const created = formatProductRow(dbRes.rows[0]);
      await syncCategoryCounts();
      setMemoryProducts([created, ...memoryProducts.filter((p) => p.id !== created.id)]);

      return res.status(201).json({
        success: true,
        message: 'Product created successfully',
        data: created
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('Could not insert product into PG, trying Supabase REST / memory:', dbErr.message);
    }

    const supabase = getSupabaseClient();
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    if (supabase && !isTestEnv) {
      try {
        const { data: sbIns, error: sbErr } = await supabase
          .from('products')
          .insert({
            id: newProduct.id,
            title: newProduct.title,
            brand: newProduct.brand,
            category: newProduct.category,
            subcategory: newProduct.subcategory,
            badge: newProduct.badge,
            price: newProduct.price,
            original_price: newProduct.originalPrice,
            discount_percent: newProduct.discountPercent,
            cost_price: newProduct.costPrice,
            stock: newProduct.stock,
            sold: 0,
            sku: newProduct.sku,
            availability: newProduct.availability,
            image_default: newProduct.imageDefault,
            image_hover: newProduct.imageHover,
            images: newProduct.images,
            specifications: specsPayload,
            keywords: newProduct.keywords,
            is_new: newProduct.isNew,
            is_trending: newProduct.isTrending,
            is_top_rated: newProduct.isTopRated,
            is_deal_of_day: newProduct.isDealOfDay,
            description: newProduct.description
          })
          .select('*')
          .single();
        if (!sbErr && sbIns) {
          const formatted = formatProductRow(sbIns);
          setMemoryProducts([formatted, ...memoryProducts.filter((p) => p.id !== formatted.id)]);
          await syncCategoryCounts();
          return res.status(201).json({
            success: true,
            message: 'Product created successfully',
            data: formatted
          });
        }
      } catch (sbCatch) {
        console.warn('Supabase REST product insert notice:', sbCatch.message);
      }
    }

    setMemoryProducts([newProduct, ...memoryProducts]);
    await syncCategoryCounts();

    return res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: newProduct
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// UPDATE Product (Admin & Merchant — Merchants scoped to own products)
export const updateProduct = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    if (isMerchant) {
      const existing = await fetchAuthoritativeProduct(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: `Product #${id} not found.` });
      }
      if (Number(existing.merchantId) !== Number(req.user.id)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden. Merchants can only edit their own products.'
        });
      }
    }

    const { valid, errors, sanitized } = validateProductPayload(req.body, true);
    if (!valid) {
      return res.status(400).json({
        success: false,
        message: errors[0],
        errors
      });
    }

    if (Object.keys(sanitized).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid update fields provided.' });
    }

    try {
      await ensureCatalogReady();
      const fields = [];
      const values = [];
      let idx = 1;

      if (sanitized.title !== undefined) { fields.push(`title = $${idx++}`); values.push(sanitized.title); }
      if (sanitized.brand !== undefined) { fields.push(`brand = $${idx++}`); values.push(sanitized.brand); }
      if (sanitized.category !== undefined) { fields.push(`category = $${idx++}`); values.push(sanitized.category); }
      if (sanitized.subcategory !== undefined) { fields.push(`subcategory = $${idx++}`); values.push(sanitized.subcategory); }
      if (sanitized.badge !== undefined) { fields.push(`badge = $${idx++}`); values.push(sanitized.badge); }
      if (sanitized.price !== undefined) { fields.push(`price = $${idx++}`); values.push(sanitized.price); }
      if (sanitized.costPrice !== undefined) { fields.push(`cost_price = $${idx++}`); values.push(sanitized.costPrice); }
      if (sanitized.originalPrice !== undefined) { fields.push(`original_price = $${idx++}`); values.push(sanitized.originalPrice); }
      if (sanitized.stock !== undefined) {
        fields.push(`stock = $${idx++}`); values.push(sanitized.stock);
        fields.push(`availability = $${idx++}`);
        values.push(sanitized.stock > 0 ? (sanitized.stock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock');
      }
      if (sanitized.imageDefault !== undefined) { fields.push(`image_default = $${idx++}`); values.push(sanitized.imageDefault); }
      if (sanitized.imageHover !== undefined) { fields.push(`image_hover = $${idx++}`); values.push(sanitized.imageHover); }
      if (sanitized.images !== undefined) { fields.push(`images = $${idx++}::jsonb`); values.push(JSON.stringify(sanitized.images)); }
      if (sanitized.specifications !== undefined) { fields.push(`specifications = $${idx++}::jsonb`); values.push(JSON.stringify(sanitized.specifications)); }
      if (sanitized.keywords !== undefined) { fields.push(`keywords = $${idx++}`); values.push(sanitized.keywords); }
      if (sanitized.isDealOfDay !== undefined) { fields.push(`is_deal_of_day = $${idx++}`); values.push(sanitized.isDealOfDay); }
      if (sanitized.isTrending !== undefined) { fields.push(`is_trending = $${idx++}`); values.push(sanitized.isTrending); }
      if (sanitized.isNew !== undefined) { fields.push(`is_new = $${idx++}`); values.push(sanitized.isNew); }
      if (sanitized.isTopRated !== undefined) { fields.push(`is_top_rated = $${idx++}`); values.push(sanitized.isTopRated); }
      if (sanitized.description !== undefined) { fields.push(`description = $${idx++}`); values.push(sanitized.description); }

      values.push(id);
      const q = `UPDATE products SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`;
      const dbRes = await pool.query(q, values);

      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: `Product #${id} not found.` });
      }

      const updated = formatProductRow(dbRes.rows[0]);
      await syncCategoryCounts();

      const memoryProducts = getMemoryProducts();
      const prodIdx = memoryProducts.findIndex((p) => p.id === id);
      if (prodIdx !== -1) {
        memoryProducts[prodIdx] = updated;
      }

      return res.json({
        success: true,
        message: 'Product updated successfully',
        data: updated
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB update failed, updating memory product:', dbErr.message);
    }

    const memoryProducts = getMemoryProducts();
    const prodIdx = memoryProducts.findIndex((p) => p.id === id);
    if (prodIdx === -1) {
      return res.status(404).json({ success: false, message: `Product #${id} not found.` });
    }

    const nextStock = sanitized.stock !== undefined ? sanitized.stock : memoryProducts[prodIdx].stock;
    memoryProducts[prodIdx] = {
      ...memoryProducts[prodIdx],
      ...sanitized,
      availability: nextStock > 0 ? (nextStock < 15 ? 'low_stock' : 'in_stock') : 'out_of_stock'
    };
    await syncCategoryCounts();

    return res.json({
      success: true,
      message: 'Product updated successfully',
      data: memoryProducts[prodIdx]
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE Product (Admin & Merchant — Merchants scoped to own products)
export const deleteProduct = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    if (isMerchant) {
      const existing = await fetchAuthoritativeProduct(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: `Product #${id} not found.` });
      }
      if (Number(existing.merchantId) !== Number(req.user.id)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden. Merchants can only delete their own products.'
        });
      }
    }

    try {
      await ensureCatalogReady();
      const dbRes = await pool.query('DELETE FROM products WHERE id = $1 RETURNING id', [id]);
      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: `Product #${id} not found.` });
      }
      await syncCategoryCounts();
      setMemoryProducts(getMemoryProducts().filter((p) => p.id !== id));

      return res.json({
        success: true,
        message: `Product #${id} deleted successfully`
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB delete failed:', dbErr.message);
    }

    const memoryProducts = getMemoryProducts();
    const exists = memoryProducts.some((p) => p.id === id);
    if (!exists) {
      return res.status(404).json({ success: false, message: `Product #${id} not found.` });
    }

    setMemoryProducts(memoryProducts.filter((p) => p.id !== id));
    await syncCategoryCounts();

    return res.json({
      success: true,
      message: `Product #${id} deleted successfully`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getCategories = async (req, res) => {
  try {
    try {
      await ensureCatalogReady();
      const prodRes = await pool.query('SELECT category FROM products');
      const catRes = await pool.query('SELECT id, name, slug, icon, item_count FROM categories ORDER BY id ASC');
      if (catRes.rows.length > 0) {
        const allProds = prodRes.rows;
        const canonicalOrder = getMemoryCategories().map((c) => c.slug);
        const bySlug = new Map(catRes.rows.map((r) => [String(r.slug || '').toLowerCase(), r]));
        const cats = canonicalOrder
          .map((slug) => bySlug.get(slug))
          .filter(Boolean)
          .map((r) => ({
            id: r.id,
            name: r.name,
            slug: r.slug,
            icon: r.icon,
            count: allProds.filter((p) => matchesCategorySlug(p.category, r.slug)).length || r.item_count
          }));
        if (cats.length > 0) {
          return res.json({ success: true, count: cats.length, data: cats });
        }
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on getCategories:', dbErr.message);
    }

    const memoryProducts = getMemoryProducts();
    const cats = getMemoryCategories().map((cat) => ({
      ...cat,
      count: memoryProducts.filter((p) => matchesCategorySlug(p.category, cat.slug)).length
    }));
    return res.json({ success: true, count: cats.length, data: cats });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getBanners = async (req, res) => {
  try {
    try {
      const dbRes = await pool.query('SELECT * FROM banners ORDER BY id ASC');
      if (dbRes.rows.length > 0) {
        return res.json({ success: true, data: dbRes.rows });
      }
    } catch {}

    return res.json({ success: true, data: bannersData });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getTestimonials = async (req, res) => {
  try {
    try {
      const dbRes = await pool.query('SELECT * FROM testimonials ORDER BY id ASC');
      if (dbRes.rows.length > 0) return res.json({ success: true, data: dbRes.rows });
    } catch {}

    return res.json({ success: true, data: testimonialsData });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getBlogs = async (req, res) => {
  try {
    try {
      const dbRes = await pool.query('SELECT * FROM blogs ORDER BY id ASC');
      if (dbRes.rows.length > 0) return res.json({ success: true, data: dbRes.rows });
    } catch {}

    return res.json({ success: true, data: blogsData });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
