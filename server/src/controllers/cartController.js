import { pool } from '../config/db.js';
import {
  isDbConnectionError,
  parsePositiveInt,
  fetchAuthoritativeProduct
} from '../services/catalogService.js';

let fallbackCarts = {};

export const getCart = async (req, res) => {
  try {
    const userId = req.user.id;

    try {
      const dbRes = await pool.query(
        `SELECT c.product_id, c.quantity, p.title, p.price, p.original_price, p.image_default, p.category, p.stock
         FROM user_cart c
         JOIN products p ON c.product_id = p.id
         WHERE c.user_id = $1
         ORDER BY c.updated_at DESC`,
        [userId]
      );

      const items = dbRes.rows.map((r) => ({
        id: r.product_id,
        title: r.title,
        price: parseFloat(r.price),
        originalPrice: r.original_price ? parseFloat(r.original_price) : null,
        imageDefault: r.image_default,
        category: r.category,
        stock: r.stock !== undefined ? parseInt(r.stock, 10) : 50,
        quantity: r.quantity
      }));

      return res.json({ success: true, count: items.length, data: items });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on getCart:', dbErr.message);
      const items = fallbackCarts[userId] || [];
      return res.json({ success: true, count: items.length, data: items });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const syncCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const { items = [] } = req.body || {};

    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Cart items must be an array.' });
    }

    const validatedItems = [];
    for (const item of items) {
      const pid = parsePositiveInt(item?.id);
      const qty = parsePositiveInt(item?.quantity ?? 1);
      if (!pid || !qty) continue;

      const product = await fetchAuthoritativeProduct(pid);
      if (!product) continue;

      const clampedQty = Math.min(qty, Math.max(0, product.stock ?? 50));
      if (clampedQty > 0) {
        validatedItems.push({ ...product, quantity: clampedQty });
      }
    }

    try {
      for (const item of validatedItems) {
        await pool.query(
          `INSERT INTO user_cart (user_id, product_id, quantity, updated_at)
           VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
           ON CONFLICT (user_id, product_id)
           DO UPDATE SET quantity = $3, updated_at = CURRENT_TIMESTAMP`,
          [userId, item.id, item.quantity]
        );
      }

      return res.json({
        success: true,
        message: 'Cart synchronized with Supabase PostgreSQL.'
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on syncCart:', dbErr.message);
      const existingList = Array.isArray(fallbackCarts[userId]) ? fallbackCarts[userId] : [];
      const mergedMap = new Map(existingList.map((item) => [item.id, { ...item }]));
      for (const item of validatedItems) {
        mergedMap.set(item.id, item);
      }
      fallbackCarts[userId] = Array.from(mergedMap.values());
      return res.json({ success: true, message: 'Cart synced to memory.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addToCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const productId = parsePositiveInt(req.body?.productId);
    const quantity = parsePositiveInt(req.body?.quantity ?? 1);

    if (!productId || !quantity) {
      return res.status(400).json({ success: false, message: 'Valid productId and positive integer quantity are required.' });
    }

    const product = await fetchAuthoritativeProduct(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    if ((product.stock ?? 0) < quantity) {
      return res.status(400).json({
        success: false,
        message: `Insufficient stock for "${product.title}". Available: ${product.stock ?? 0}`
      });
    }

    try {
      const existingRes = await pool.query(
        'SELECT quantity FROM user_cart WHERE user_id = $1 AND product_id = $2',
        [userId, productId]
      );
      const currentQty = existingRes.rows[0]?.quantity || 0;
      const nextQty = currentQty + quantity;

      if (nextQty > (product.stock ?? 0)) {
        return res.status(400).json({
          success: false,
          message: `Cannot exceed available stock (${product.stock}) for "${product.title}".`
        });
      }

      await pool.query(
        `INSERT INTO user_cart (user_id, product_id, quantity, updated_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, product_id)
         DO UPDATE SET quantity = $3, updated_at = CURRENT_TIMESTAMP`,
        [userId, productId, nextQty]
      );

      return res.json({ success: true, message: 'Product added to Supabase cart.', quantity: nextQty });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on addToCart:', dbErr.message);
      const current = fallbackCarts[userId] || [];
      const existing = current.find((i) => i.id === productId);
      const nextQty = (existing?.quantity || 0) + quantity;
      if (nextQty > (product.stock ?? 0)) {
        return res.status(400).json({
          success: false,
          message: `Cannot exceed available stock (${product.stock}) for "${product.title}".`
        });
      }
      if (existing) {
        existing.quantity = nextQty;
      } else {
        current.push({ ...product, quantity: nextQty });
      }
      fallbackCarts[userId] = current;
      return res.json({ success: true, message: 'Item saved.', quantity: nextQty });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateCartItemQuantity = async (req, res) => {
  try {
    const userId = req.user.id;
    const productId = parsePositiveInt(req.params.productId);
    const rawQty = Number(req.body?.quantity);

    if (!productId || !Number.isInteger(rawQty) || rawQty < 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid productId and non-negative integer quantity are required.'
      });
    }

    if (rawQty === 0) {
      return removeFromCart(req, res);
    }

    const product = await fetchAuthoritativeProduct(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    if (rawQty > (product.stock ?? 0)) {
      return res.status(400).json({
        success: false,
        message: `Requested quantity (${rawQty}) exceeds available stock (${product.stock ?? 0}).`
      });
    }

    try {
      await pool.query(
        `INSERT INTO user_cart (user_id, product_id, quantity, updated_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, product_id)
         DO UPDATE SET quantity = $3, updated_at = CURRENT_TIMESTAMP`,
        [userId, productId, rawQty]
      );

      return res.json({
        success: true,
        message: 'Cart item quantity updated.',
        productId,
        quantity: rawQty
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      const current = fallbackCarts[userId] || [];
      const existing = current.find((i) => i.id === productId);
      if (existing) {
        existing.quantity = rawQty;
      } else {
        current.push({ ...product, quantity: rawQty });
      }
      fallbackCarts[userId] = current;
      return res.json({
        success: true,
        message: 'Cart item quantity updated.',
        productId,
        quantity: rawQty
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const removeFromCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const productId = parsePositiveInt(req.params.productId);
    if (!productId) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }

    try {
      await pool.query(
        'DELETE FROM user_cart WHERE user_id = $1 AND product_id = $2',
        [userId, productId]
      );
      return res.json({ success: true, message: 'Item removed from Supabase cart.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      if (fallbackCarts[userId]) {
        fallbackCarts[userId] = fallbackCarts[userId].filter((i) => i.id !== productId);
      }
      return res.json({ success: true, message: 'Item removed.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const clearCart = async (req, res) => {
  try {
    const userId = req.user.id;
    try {
      await pool.query('DELETE FROM user_cart WHERE user_id = $1', [userId]);
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
    }
    delete fallbackCarts[userId];
    return res.json({ success: true, message: 'Cart cleared.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
