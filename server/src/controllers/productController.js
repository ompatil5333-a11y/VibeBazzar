import { pool } from '../config/db.js';
import {
  bannersData,
  testimonialsData,
  blogsData
} from '../data/initialData.js';
import {
  isDbConnectionError,
  formatProductRow,
  getMemoryProducts,
  setMemoryProducts,
  getMemoryCategories,
  parsePositiveInt,
  validateProductPayload,
  syncCategoryCounts
} from '../services/catalogService.js';

export const getAllProducts = async (req, res) => {
  try {
    const { category, search, filter, limit } = req.query;

    try {
      let query = 'SELECT * FROM products WHERE 1=1';
      const params = [];
      let pIdx = 1;

      if (category && category !== 'all') {
        query += ` AND LOWER(category) = LOWER($${pIdx++})`;
        params.push(String(category).trim());
      }

      if (search) {
        query += ` AND (LOWER(title) LIKE $${pIdx} OR LOWER(description) LIKE $${pIdx})`;
        params.push(`%${String(search).toLowerCase()}%`);
        pIdx++;
      }

      if (filter === 'trending') query += ' AND is_trending = true';
      if (filter === 'new') query += ' AND is_new = true';
      if (filter === 'top_rated') query += ' AND is_top_rated = true';
      if (filter === 'deal_of_day') query += ' AND is_deal_of_day = true';

      query += ' ORDER BY id ASC';

      if (limit) {
        const parsedLimit = parsePositiveInt(limit);
        if (parsedLimit) {
          query += ` LIMIT $${pIdx++}`;
          params.push(parsedLimit);
        }
      }

      const dbRes = await pool.query(query, params);
      const formatted = dbRes.rows.map(formatProductRow);

      return res.json({
        success: true,
        count: formatted.length,
        dataSource: 'supabase_postgresql',
        data: formatted
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('PostgreSQL query error, using seed fallback:', dbErr.message);
    }

    // In-memory fallback when DB is unreachable
    let results = [...getMemoryProducts()];
    if (category && category !== 'all') {
      results = results.filter((p) => p.category.toLowerCase() === String(category).toLowerCase());
    }
    if (search) {
      const term = String(search).toLowerCase();
      results = results.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          (p.description && p.description.toLowerCase().includes(term))
      );
    }
    if (filter === 'trending') results = results.filter((p) => p.isTrending);
    if (filter === 'new') results = results.filter((p) => p.isNew);
    if (filter === 'top_rated') results = results.filter((p) => p.isTopRated);
    if (filter === 'deal_of_day') results = results.filter((p) => p.isDealOfDay);
    if (limit) {
      const parsedLimit = parsePositiveInt(limit);
      if (parsedLimit) results = results.slice(0, parsedLimit);
    }

    return res.json({
      success: true,
      count: results.length,
      dataSource: 'in-memory',
      data: results
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getProductById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    try {
      const dbRes = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      return res.json({ success: true, data: formatProductRow(dbRes.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on getProductById:', dbErr.message);
    }

    const product = getMemoryProducts().find((p) => p.id === id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    return res.json({ success: true, data: product });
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

    const newProduct = {
      id: memoryProducts.length > 0 ? Math.max(...memoryProducts.map((p) => p.id)) + 1 : 1,
      title: sanitized.title,
      category: sanitized.category,
      badge: sanitized.badge || '',
      price: sanitized.price,
      costPrice: calculatedCost,
      originalPrice,
      rating: 5.0,
      ratingCount: 1,
      stock: sanitized.stock,
      sold: 0,
      imageDefault: sanitized.imageDefault,
      imageHover: sanitized.imageHover,
      isNew: sanitized.isNew,
      isTrending: sanitized.isTrending,
      isTopRated: sanitized.isTopRated,
      isDealOfDay: sanitized.isDealOfDay,
      description: sanitized.description || ''
    };

    try {
      const dbRes = await pool.query(
        `INSERT INTO products (
          title, category, badge, price, original_price, cost_price,
          stock, sold, image_default, image_hover, is_new, is_trending,
          is_top_rated, is_deal_of_day, description
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        RETURNING *`,
        [
          newProduct.title,
          newProduct.category,
          newProduct.badge,
          newProduct.price,
          newProduct.originalPrice,
          newProduct.costPrice,
          newProduct.stock,
          0,
          newProduct.imageDefault,
          newProduct.imageHover,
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
      console.warn('Could not insert product into Supabase, saving in memory:', dbErr.message);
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

// UPDATE Product (Admin Only)
export const updateProduct = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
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
      const fields = [];
      const values = [];
      let idx = 1;

      if (sanitized.title !== undefined) { fields.push(`title = $${idx++}`); values.push(sanitized.title); }
      if (sanitized.category !== undefined) { fields.push(`category = $${idx++}`); values.push(sanitized.category); }
      if (sanitized.badge !== undefined) { fields.push(`badge = $${idx++}`); values.push(sanitized.badge); }
      if (sanitized.price !== undefined) { fields.push(`price = $${idx++}`); values.push(sanitized.price); }
      if (sanitized.costPrice !== undefined) { fields.push(`cost_price = $${idx++}`); values.push(sanitized.costPrice); }
      if (sanitized.originalPrice !== undefined) { fields.push(`original_price = $${idx++}`); values.push(sanitized.originalPrice); }
      if (sanitized.stock !== undefined) { fields.push(`stock = $${idx++}`); values.push(sanitized.stock); }
      if (sanitized.imageDefault !== undefined) { fields.push(`image_default = $${idx++}`); values.push(sanitized.imageDefault); }
      if (sanitized.imageHover !== undefined) { fields.push(`image_hover = $${idx++}`); values.push(sanitized.imageHover); }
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

    memoryProducts[prodIdx] = {
      ...memoryProducts[prodIdx],
      ...sanitized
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

// DELETE Product (Admin Only)
export const deleteProduct = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    try {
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
      const dbRes = await pool.query(`
        SELECT c.id, c.name, c.slug, c.icon,
               COALESCE(COUNT(p.id), c.item_count)::int AS live_count
        FROM categories c
        LEFT JOIN products p ON LOWER(p.category) = LOWER(c.slug)
        GROUP BY c.id, c.name, c.slug, c.icon, c.item_count
        ORDER BY c.id ASC
      `);
      if (dbRes.rows.length > 0) {
        const cats = dbRes.rows.map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
          icon: r.icon,
          count: r.live_count
        }));
        return res.json({ success: true, count: cats.length, data: cats });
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
      count: memoryProducts.filter((p) => p.category.toLowerCase() === cat.slug.toLowerCase()).length || cat.count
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
