import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  isDbConnectionError,
  parsePositiveInt,
  fetchAuthoritativeProduct
} from '../services/catalogService.js';

let fallbackCarts = {};

const shouldUseSupabaseRest = () =>
  Boolean(getSupabaseClient()) &&
  process.env.NODE_ENV !== 'test' &&
  !process.env.NODE_TEST_CONTEXT;

const hydrateCartItem = async (productId, quantity, fallbackRow = null) => {
  const product = await fetchAuthoritativeProduct(productId);
  if (product) {
    return {
      ...product,
      quantity: Math.min(quantity, Math.max(1, product.stock ?? 50))
    };
  }
  if (!fallbackRow) return null;
  return {
    id: productId,
    title: fallbackRow.title,
    price: parseFloat(fallbackRow.price),
    originalPrice: fallbackRow.original_price ? parseFloat(fallbackRow.original_price) : null,
    imageDefault: fallbackRow.image_default,
    category: fallbackRow.category,
    stock: fallbackRow.stock !== undefined ? parseInt(fallbackRow.stock, 10) : 50,
    quantity
  };
};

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

      const items = (
        await Promise.all(dbRes.rows.map((r) => hydrateCartItem(r.product_id, r.quantity, r)))
      ).filter(Boolean);

      return res.json({ success: true, count: items.length, data: items });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      const { data: rows, error } = await supabase
        .from('user_cart')
        .select('product_id, quantity')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (!error && Array.isArray(rows)) {
        const items = (
          await Promise.all(rows.map((r) => hydrateCartItem(r.product_id, r.quantity)))
        ).filter(Boolean);
        return res.json({ success: true, count: items.length, data: items });
      }
    }

    const items = fallbackCarts[userId] || [];
    return res.json({ success: true, count: items.length, data: items });
  } catch (err) {
    console.warn('getCart notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to load shopping cart right now.' });
  }
};

export const syncCart = async (req, res) => {
  try {
    const userId = req.user.id;
    const { items = [], mergeGuest = true } = req.body || {};

    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Cart items must be an array.' });
    }

    const validatedMap = new Map();
    for (const item of items) {
      const pid = parsePositiveInt(item?.id ?? item?.productId);
      const qty = parsePositiveInt(item?.quantity ?? 1);
      if (!pid || !qty) continue;

      const product = await fetchAuthoritativeProduct(pid);
      if (!product) continue;

      const maxStock = Math.max(0, product.stock ?? 50);
      const existingQty = validatedMap.get(pid)?.quantity || 0;
      const clampedQty = Math.min(existingQty + qty, maxStock);
      if (clampedQty > 0) {
        validatedMap.set(pid, { ...product, quantity: clampedQty });
      }
    }

    const validatedItems = Array.from(validatedMap.values());

    try {
      let existingRows = [];
      if (mergeGuest) {
        const curRes = await pool.query('SELECT product_id, quantity FROM user_cart WHERE user_id = $1', [userId]);
        existingRows = curRes.rows || [];
      }
      const existingQtyMap = new Map(existingRows.map((r) => [Number(r.product_id), Number(r.quantity)]));

      for (const item of validatedItems) {
        const prevQty = existingQtyMap.get(item.id) || 0;
        const maxStock = Math.max(0, item.stock ?? 50);
        const targetQty = mergeGuest ? Math.min(Math.max(item.quantity, prevQty + item.quantity), maxStock) : item.quantity;
        await pool.query(
          `INSERT INTO user_cart (user_id, product_id, quantity, updated_at)
           VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
           ON CONFLICT (user_id, product_id)
           DO UPDATE SET quantity = $3, updated_at = CURRENT_TIMESTAMP`,
          [userId, item.id, targetQty]
        );
      }

      const finalRes = await pool.query(
        'SELECT product_id, quantity FROM user_cart WHERE user_id = $1 ORDER BY updated_at DESC',
        [userId]
      );
      const hydrated = (
        await Promise.all(finalRes.rows.map((r) => hydrateCartItem(r.product_id, r.quantity)))
      ).filter(Boolean);

      return res.json({
        success: true,
        message: 'Cart synchronized with Supabase PostgreSQL.',
        data: hydrated
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      const { data: existingSb } = mergeGuest
        ? await supabase.from('user_cart').select('product_id, quantity').eq('user_id', userId)
        : { data: [] };
      const existingQtyMap = new Map((existingSb || []).map((r) => [Number(r.product_id), Number(r.quantity)]));

      for (const item of validatedItems) {
        const prevQty = existingQtyMap.get(item.id) || 0;
        const maxStock = Math.max(0, item.stock ?? 50);
        const targetQty = mergeGuest ? Math.min(prevQty + item.quantity, maxStock) : item.quantity;
        await supabase
          .from('user_cart')
          .upsert(
            {
              user_id: userId,
              product_id: item.id,
              quantity: targetQty,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id,product_id' }
          );
      }

      const { data: finalRows, error: finalErr } = await supabase
        .from('user_cart')
        .select('product_id, quantity')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (!finalErr && Array.isArray(finalRows)) {
        const hydrated = (
          await Promise.all(finalRows.map((r) => hydrateCartItem(r.product_id, r.quantity)))
        ).filter(Boolean);
        return res.json({
          success: true,
          message: 'Cart synchronized cleanly.',
          data: hydrated
        });
      }
    }

    const existingList = Array.isArray(fallbackCarts[userId]) ? fallbackCarts[userId] : [];
    const mergedMap = new Map(existingList.map((item) => [item.id, { ...item }]));
    for (const item of validatedItems) {
      const prev = mergedMap.get(item.id);
      const maxStock = Math.max(0, item.stock ?? 50);
      const qty = mergeGuest && prev ? Math.min(prev.quantity + item.quantity, maxStock) : item.quantity;
      mergedMap.set(item.id, { ...item, quantity: qty });
    }
    fallbackCarts[userId] = Array.from(mergedMap.values());
    return res.json({ success: true, message: 'Cart synced to memory.', data: fallbackCarts[userId] });
  } catch (err) {
    console.warn('syncCart notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to synchronize cart right now.' });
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
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      const { data: existingSb } = await supabase
        .from('user_cart')
        .select('quantity')
        .eq('user_id', userId)
        .eq('product_id', productId)
        .maybeSingle();

      const nextQty = (existingSb?.quantity || 0) + quantity;
      if (nextQty > (product.stock ?? 0)) {
        return res.status(400).json({
          success: false,
          message: `Cannot exceed available stock (${product.stock}) for "${product.title}".`
        });
      }

      const { error } = await supabase
        .from('user_cart')
        .upsert(
          {
            user_id: userId,
            product_id: productId,
            quantity: nextQty,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'user_id,product_id' }
        );
      if (!error) {
        return res.json({ success: true, message: 'Product added to cart.', quantity: nextQty });
      }
    }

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
  } catch (err) {
    console.warn('addToCart notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to update cart right now.' });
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
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      const { error } = await supabase
        .from('user_cart')
        .upsert(
          {
            user_id: userId,
            product_id: productId,
            quantity: rawQty,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'user_id,product_id' }
        );
      if (!error) {
        return res.json({
          success: true,
          message: 'Cart item quantity updated.',
          productId,
          quantity: rawQty
        });
      }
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
  } catch (err) {
    console.warn('updateCartItemQuantity notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to update cart quantity.' });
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
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      const { error } = await supabase
        .from('user_cart')
        .delete()
        .eq('user_id', userId)
        .eq('product_id', productId);
      if (!error) {
        return res.json({ success: true, message: 'Item removed from cart.' });
      }
    }

    if (fallbackCarts[userId]) {
      fallbackCarts[userId] = fallbackCarts[userId].filter((i) => i.id !== productId);
    }
    return res.json({ success: true, message: 'Item removed.' });
  } catch (err) {
    console.warn('removeFromCart notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to remove cart item.' });
  }
};

export const clearCart = async (req, res) => {
  try {
    const userId = req.user.id;
    try {
      await pool.query('DELETE FROM user_cart WHERE user_id = $1', [userId]);
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (shouldUseSupabaseRest() && userId > 0) {
      try {
        await supabase.from('user_cart').delete().eq('user_id', userId);
      } catch {
        // Ignore non-fatal REST notice
      }
    }

    delete fallbackCarts[userId];
    return res.json({ success: true, message: 'Cart cleared.' });
  } catch (err) {
    console.warn('clearCart notice:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to clear cart.' });
  }
};
