import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import { isAdminRole } from '../middlewares/authMiddleware.js';
import {
  isDbConnectionError,
  parsePositiveInt,
  fetchAuthoritativeProduct,
  getMemoryProducts
} from '../services/catalogService.js';
import {
  verifyRazorpaySignature,
  getIssuedRazorpayOrder,
  isPaymentConsumed,
  markPaymentConsumed,
  isValidUpiVpa
} from '../services/paymentService.js';

const VALID_ORDER_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'processing',
  'shipped',
  'delivered',
  'cancelled'
];

const VALID_PAYMENT_METHODS = ['cash_on_delivery', 'razorpay', 'upi'];

let fallbackOrders = [
  {
    id: 'ORD-1730000000000-842',
    userId: 1,
    customerName: 'Om Patil',
    customerEmail: 'ompatil@example.com',
    customerPhone: '+91 9876543210',
    shippingAddress: 'Flat 402, Apple Court, MG Road, Pune, Maharashtra 411001',
    items: [
      {
        id: 1,
        title: 'Vibe Elite Winter Bomber Leather Jacket',
        quantity: 1,
        price: 2499.00
      }
    ],
    totalAmount: '2499.00',
    paymentMethod: 'razorpay',
    paymentStatus: 'paid',
    paymentId: null,
    razorpayOrderId: null,
    orderStatus: 'accepted',
    adminNotes: 'Verified and packed for priority dispatch.',
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString()
  }
];

export const getFallbackOrders = () => fallbackOrders;

export const getMerchantProductIdSet = async (merchantId) => {
  const numericMid = Number(merchantId);
  const idSet = new Set();
  if (!Number.isFinite(numericMid) || numericMid <= 0) return idSet;

  // Seed with memory products first
  for (const p of getMemoryProducts()) {
    if (Number(p.merchantId) === numericMid) idSet.add(Number(p.id));
  }

  try {
    const res = await pool.query(
      `SELECT id FROM products WHERE merchant_id = $1 OR (specifications->>'_merchantId')::int = $1`,
      [numericMid]
    );
    for (const r of res.rows) idSet.add(Number(r.id));
    return idSet;
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
  if (supabase && !isTestEnv) {
    try {
      const { data: sbProds } = await supabase.from('products').select('id, specifications');
      for (const p of sbProds || []) {
        if (Number(p.merchant_id) === numericMid || Number(p.specifications?._merchantId) === numericMid) {
          idSet.add(Number(p.id));
        }
      }
    } catch {
      // Ignore
    }
  }
  return idSet;
};

const orderContainsMerchantProduct = (items, merchantProdIds) =>
  Array.isArray(items) && items.some((it) => merchantProdIds.has(Number(it.id ?? it.product_id)));

const formatOrderRow = (o, items = []) => ({
  id: o.id,
  userId: o.user_id,
  customerName: o.customer_name,
  customerEmail: o.customer_email,
  customerPhone: o.customer_phone,
  shippingAddress: o.shipping_address,
  totalAmount: o.total_amount,
  paymentMethod: o.payment_method,
  paymentStatus: o.payment_status,
  paymentId: o.payment_id || null,
  razorpayOrderId: o.razorpay_order_id || null,
  orderStatus: o.order_status,
  adminNotes: o.admin_notes || '',
  createdAt: o.created_at,
  items
});

export const createOrder = async (req, res) => {
  try {
    const {
      customerName,
      customerEmail,
      customerPhone,
      shippingAddress,
      items,
      paymentMethod = 'razorpay',
      upiId
    } = req.body || {};

    // Never trust req.body.userId; derive strictly from verified JWT if authenticated
    const authenticatedUserId =
      req.user && Number(req.user.id) > 0 && Number(req.user.id) <= 2147483647
        ? parseInt(req.user.id, 10)
        : null;

    if (!customerName || typeof customerName !== 'string' || !customerName.trim()) {
      return res.status(400).json({ success: false, message: 'Customer name is required.' });
    }
    const cleanEmail = typeof customerEmail === 'string' ? customerEmail.trim() : '';
    const hasValidEmail = Boolean(cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));
    const cleanPhone = typeof customerPhone === 'string' ? customerPhone.trim() : '';
    const hasValidPhone = Boolean(cleanPhone && /^\+?[\d\s\-()]{10,16}$/.test(cleanPhone));

    if (cleanEmail && !hasValidEmail) {
      return res.status(400).json({ success: false, message: 'Please enter a valid customer email address.' });
    }
    if (!hasValidEmail && !hasValidPhone) {
      return res.status(400).json({ success: false, message: 'A valid customer email or mobile number is required.' });
    }
    if (!shippingAddress || typeof shippingAddress !== 'string' || shippingAddress.trim().length < 5) {
      return res.status(400).json({ success: false, message: 'A valid shipping address is required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one order item is required.' });
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: `Invalid payment method. Allowed: ${VALID_PAYMENT_METHODS.join(', ')}`
      });
    }

    // Aggregate quantities by productId and validate positive integer quantities
    const requestedMap = new Map();
    for (const rawItem of items) {
      const pid = parsePositiveInt(rawItem?.id ?? rawItem?.productId);
      const qty = parsePositiveInt(rawItem?.quantity ?? 1);
      if (!pid || !qty || qty > 100) {
        return res.status(400).json({
          success: false,
          message: 'Each order item must have a valid product ID and quantity between 1 and 100.'
        });
      }
      requestedMap.set(pid, (requestedMap.get(pid) || 0) + qty);
    }

    // Pre-resolve authoritative prices & stock to calculate exact total before payment verification
    const authoritativeItems = [];
    let serverTotalAmount = 0;

    for (const [pid, qty] of requestedMap.entries()) {
      const product = await fetchAuthoritativeProduct(pid);
      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Product #${pid} does not exist.`
        });
      }
      if ((product.stock ?? 0) < qty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for "${product.title}". Requested: ${qty}, Available: ${product.stock ?? 0}`
        });
      }
      const unitPrice = parseFloat(product.price);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      serverTotalAmount += lineTotal;
      authoritativeItems.push({
        id: product.id,
        title: product.title,
        quantity: qty,
        price: unitPrice,
        totalPrice: lineTotal
      });
    }
    serverTotalAmount = Number(serverTotalAmount.toFixed(2));

    // Strict payment verification (NEVER trust req.body.paymentStatus or frontend success flags)
    let verifiedPaymentStatus = 'pending';
    let verifiedPaymentId = null;
    let verifiedRazorpayOrderId = null;

    if (paymentMethod === 'cash_on_delivery') {
      verifiedPaymentStatus = 'pending';
    } else {
      const verification = req.body.paymentVerification || req.body;
      const razorpay_order_id = verification.razorpay_order_id;
      const razorpay_payment_id = verification.razorpay_payment_id;
      const razorpay_signature = verification.razorpay_signature;

      if (paymentMethod === 'upi' && upiId && !isValidUpiVpa(upiId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid UPI ID / VPA format.'
        });
      }

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({
          success: false,
          message: 'Payment signature verification attributes are required for online orders.'
        });
      }

      if (isPaymentConsumed(razorpay_payment_id)) {
        return res.status(409).json({
          success: false,
          message: 'Payment transaction has already been applied to an existing order.'
        });
      }

      const isSigValid = verifyRazorpaySignature({
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      });

      if (!isSigValid) {
        return res.status(400).json({
          success: false,
          message: 'Payment signature verification failed. Order rejected.'
        });
      }

      const issued = getIssuedRazorpayOrder(razorpay_order_id);
      const expectedPaise = Math.round(serverTotalAmount * 100);
      if (issued && issued.amountPaise !== expectedPaise) {
        return res.status(400).json({
          success: false,
          message: 'Payment amount mismatch against authoritative order total.'
        });
      }

      verifiedPaymentStatus = 'paid';
      verifiedPaymentId = razorpay_payment_id;
      verifiedRazorpayOrderId = razorpay_order_id;
    }

    const orderId = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newOrder = {
      id: orderId,
      userId: authenticatedUserId,
      customerName: customerName.trim(),
      customerEmail: cleanEmail ? cleanEmail.toLowerCase() : '',
      customerPhone: cleanPhone ? cleanPhone.slice(0, 50) : '',
      shippingAddress: shippingAddress.trim().slice(0, 1000),
      items: authoritativeItems.map(({ id, title, quantity, price }) => ({ id, title, quantity, price })),
      totalAmount: serverTotalAmount.toFixed(2),
      paymentMethod,
      paymentStatus: verifiedPaymentStatus,
      paymentId: verifiedPaymentId,
      razorpayOrderId: verifiedRazorpayOrderId,
      orderStatus: 'pending',
      adminNotes: '',
      createdAt: new Date().toISOString()
    };

    // Transactional write to PostgreSQL
    let client = null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      if (verifiedPaymentId) {
        const dupPay = await client.query('SELECT id FROM orders WHERE payment_id = $1', [verifiedPaymentId]);
        if (dupPay.rows.length > 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            success: false,
            message: 'Payment transaction has already been applied to an existing order.'
          });
        }
      }

      // Lock & re-verify stock inside transaction and recompute authoritative total
      let txTotal = 0;
      const lockedItems = [];

      for (const [pid, qty] of requestedMap.entries()) {
        const prodRes = await client.query(
          'SELECT id, title, price, stock FROM products WHERE id = $1 FOR UPDATE',
          [pid]
        );
        if (prodRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ success: false, message: `Product #${pid} not found.` });
        }
        const prod = prodRes.rows[0];
        const available = prod.stock !== null && prod.stock !== undefined ? parseInt(prod.stock, 10) : 0;
        if (available < qty) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Insufficient stock for "${prod.title}". Available: ${available}`
          });
        }

        const unitPrice = parseFloat(prod.price);
        const totalPrice = Number((unitPrice * qty).toFixed(2));
        txTotal += totalPrice;

        await client.query(
          'UPDATE products SET stock = stock - $1, sold = COALESCE(sold, 0) + $1 WHERE id = $2',
          [qty, pid]
        );

        lockedItems.push({
          id: prod.id,
          title: prod.title,
          quantity: qty,
          price: unitPrice,
          totalPrice
        });
      }

      newOrder.totalAmount = Number(txTotal.toFixed(2)).toFixed(2);
      newOrder.items = lockedItems.map(({ id, title, quantity, price }) => ({ id, title, quantity, price }));

      await client.query(
        `INSERT INTO orders (
          id, user_id, customer_name, customer_email, customer_phone, shipping_address,
          total_amount, payment_method, payment_status, payment_id, razorpay_order_id,
          order_status, admin_notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          newOrder.id,
          newOrder.userId,
          newOrder.customerName,
          newOrder.customerEmail,
          newOrder.customerPhone,
          newOrder.shippingAddress,
          newOrder.totalAmount,
          newOrder.paymentMethod,
          newOrder.paymentStatus,
          newOrder.paymentId,
          newOrder.razorpayOrderId,
          newOrder.orderStatus,
          ''
        ]
      );

      for (const item of lockedItems) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, product_title, quantity, unit_price, total_price)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [newOrder.id, item.id, item.title, item.quantity, item.price, item.totalPrice.toFixed(2)]
        );
      }

      if (newOrder.userId) {
        await client.query('DELETE FROM user_cart WHERE user_id = $1', [newOrder.userId]);
      }

      await client.query('COMMIT');
      if (verifiedPaymentId) markPaymentConsumed(verifiedPaymentId);

      // Keep memory cache aligned
      const memProducts = getMemoryProducts();
      for (const item of lockedItems) {
        const idx = memProducts.findIndex((p) => p.id === item.id);
        if (idx !== -1) {
          memProducts[idx].stock = Math.max(0, (memProducts[idx].stock || 0) - item.quantity);
          memProducts[idx].sold = (memProducts[idx].sold || 0) + item.quantity;
        }
      }

      return res.status(201).json({
        success: true,
        message: 'Order created successfully in Supabase PostgreSQL',
        order: newOrder
      });
    } catch (dbErr) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on createOrder, saving to in-memory fallback:', dbErr.message);
    } finally {
      if (client) client.release();
    }

    // Supabase HTTPS REST fallback when direct PG TCP port 5432 is unreachable (e.g. Vercel IPv4)
    const supabase = getSupabaseClient();
    const useSbRest = Boolean(supabase) && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT;
    if (useSbRest) {
      try {
        if (verifiedPaymentId) {
          const { data: dupPay } = await supabase
            .from('orders')
            .select('id')
            .eq('payment_id', verifiedPaymentId)
            .maybeSingle();
          if (dupPay) {
            return res.status(409).json({
              success: false,
              message: 'Payment transaction has already been applied to an existing order.'
            });
          }
        }

        const { error: ordErr } = await supabase.from('orders').insert({
          id: newOrder.id,
          user_id: newOrder.userId,
          customer_name: newOrder.customerName,
          customer_email: newOrder.customerEmail,
          customer_phone: newOrder.customerPhone,
          shipping_address: newOrder.shippingAddress,
          total_amount: Number(newOrder.totalAmount),
          payment_method: newOrder.paymentMethod,
          payment_status: newOrder.paymentStatus,
          payment_id: newOrder.paymentId,
          razorpay_order_id: newOrder.razorpayOrderId,
          order_status: newOrder.orderStatus,
          admin_notes: ''
        });

        if (!ordErr) {
          await supabase.from('order_items').insert(
            authoritativeItems.map((item) => ({
              order_id: newOrder.id,
              product_id: item.id,
              product_title: item.title,
              quantity: item.quantity,
              unit_price: item.price,
              total_price: item.totalPrice
            }))
          );
          if (newOrder.userId) {
            await supabase.from('user_cart').delete().eq('user_id', newOrder.userId);
          }
          if (verifiedPaymentId) markPaymentConsumed(verifiedPaymentId);
          return res.status(201).json({
            success: true,
            message: 'Order placed successfully!',
            order: newOrder
          });
        }
      } catch (sbOrderErr) {
        console.warn('Supabase REST createOrder notice:', sbOrderErr.message);
      }
    }

    // In-memory fallback when DB is unreachable (deducts stock in memory)
    const memProducts = getMemoryProducts();
    for (const item of authoritativeItems) {
      const idx = memProducts.findIndex((p) => p.id === item.id);
      if (idx !== -1) {
        if ((memProducts[idx].stock ?? 0) < item.quantity) {
          return res.status(400).json({
            success: false,
            message: `Insufficient stock for "${memProducts[idx].title}".`
          });
        }
        memProducts[idx].stock -= item.quantity;
        memProducts[idx].sold = (memProducts[idx].sold || 0) + item.quantity;
      }
    }

    if (verifiedPaymentId) markPaymentConsumed(verifiedPaymentId);
    fallbackOrders.unshift(newOrder);

    return res.status(201).json({
      success: true,
      message: 'Order created successfully',
      order: newOrder
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const fetchOrdersForUser = async (userId, specificOrderId = null) => {
  const numericUid = Number(userId);
  if (!numericUid || Number.isNaN(numericUid)) return [];

  try {
    let query = 'SELECT * FROM orders WHERE user_id = $1';
    const params = [numericUid];
    if (specificOrderId) {
      query += ' AND LOWER(id) = LOWER($2)';
      params.push(String(specificOrderId).trim());
    }
    query += ' ORDER BY created_at DESC LIMIT 10';
    const dbRes = await pool.query(query, params);
    return await Promise.all(
      dbRes.rows.map(async (o) => {
        const itemRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
        const items = itemRes.rows.map((i) => ({
          id: i.product_id,
          title: i.product_title,
          quantity: i.quantity,
          price: parseFloat(i.unit_price)
        }));
        return formatOrderRow(o, items);
      })
    );
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    try {
      let q = supabase.from('orders').select('*').eq('user_id', numericUid).order('created_at', { ascending: false }).limit(10);
      if (specificOrderId) {
        q = q.ilike('id', String(specificOrderId).trim());
      }
      const { data: sbOrders, error: sbErr } = await q;
      if (!sbErr && Array.isArray(sbOrders)) {
        const orderIds = sbOrders.map((o) => o.id);
        const itemsByOrder = new Map();
        if (orderIds.length > 0) {
          const { data: sbItems } = await supabase.from('order_items').select('*').in('order_id', orderIds);
          for (const row of sbItems || []) {
            const arr = itemsByOrder.get(row.order_id) || [];
            arr.push({
              id: row.product_id,
              title: row.product_title,
              quantity: row.quantity,
              price: parseFloat(row.unit_price)
            });
            itemsByOrder.set(row.order_id, arr);
          }
        }
        return sbOrders.map((o) => formatOrderRow(o, itemsByOrder.get(o.id) || []));
      }
    } catch {
      // Fall back cleanly
    }
  }

  return fallbackOrders
    .filter((o) => Number(o.userId) === numericUid && (!specificOrderId || String(o.id).toLowerCase() === String(specificOrderId).trim().toLowerCase()))
    .slice(0, 10);
};

export const getOrders = async (req, res) => {
  try {
    const isAdmin = isAdminRole(req.user.role);
    const isMerchant = (req.user.role || '').toLowerCase() === 'merchant';
    const requestedUserId = req.query.userId ? parseInt(req.query.userId, 10) : null;

    if (!isAdmin && !isMerchant && requestedUserId !== null && requestedUserId !== Number(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. You can only access your own orders.'
      });
    }

    const merchantProdIds = isMerchant ? await getMerchantProductIdSet(req.user.id) : null;
    const filterUserId = isAdmin ? requestedUserId : (isMerchant ? null : Number(req.user.id));

    try {
      let query = 'SELECT * FROM orders';
      const params = [];
      if (filterUserId !== null && !Number.isNaN(filterUserId)) {
        query += ' WHERE user_id = $1';
        params.push(filterUserId);
      }
      query += ' ORDER BY created_at DESC';

      const dbRes = await pool.query(query, params);
      const ordersWithItems = await Promise.all(
        dbRes.rows.map(async (o) => {
          const itemRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
          const items = itemRes.rows.map((i) => ({
            id: i.product_id,
            title: i.product_title,
            quantity: i.quantity,
            price: parseFloat(i.unit_price)
          }));
          return formatOrderRow(o, items);
        })
      );

      const finalPg = isMerchant
        ? ordersWithItems.filter((o) => orderContainsMerchantProduct(o.items, merchantProdIds))
        : ordersWithItems;

      return res.json({ success: true, count: finalPg.length, data: finalPg });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on getOrders:', dbErr.message);
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      try {
        let q = supabase.from('orders').select('*').order('created_at', { ascending: false });
        if (filterUserId !== null && !Number.isNaN(filterUserId)) {
          q = q.eq('user_id', filterUserId);
        }
        const { data: sbOrders, error: sbErr } = await q;
        if (!sbErr && Array.isArray(sbOrders)) {
          const orderIds = sbOrders.map((o) => o.id);
          let itemsByOrder = new Map();
          if (orderIds.length > 0) {
            const { data: sbItems } = await supabase
              .from('order_items')
              .select('*')
              .in('order_id', orderIds);
            for (const row of sbItems || []) {
              const arr = itemsByOrder.get(row.order_id) || [];
              arr.push({
                id: row.product_id,
                title: row.product_title,
                quantity: row.quantity,
                price: parseFloat(row.unit_price)
              });
              itemsByOrder.set(row.order_id, arr);
            }
          }
          const formatted = sbOrders.map((o) => formatOrderRow(o, itemsByOrder.get(o.id) || []));
          const finalSb = isMerchant
            ? formatted.filter((o) => orderContainsMerchantProduct(o.items, merchantProdIds))
            : formatted;
          return res.json({ success: true, count: finalSb.length, data: finalSb });
        }
      } catch (sbGetErr) {
        console.warn('Supabase REST getOrders notice:', sbGetErr.message);
      }
    }

    let results = [...fallbackOrders];
    if (isMerchant) {
      results = results.filter((o) => orderContainsMerchantProduct(o.items, merchantProdIds));
    } else if (filterUserId !== null && !Number.isNaN(filterUserId)) {
      results = results.filter((o) => Number(o.userId) === Number(filterUserId));
    }

    return res.json({ success: true, count: results.length, data: results });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const isAdmin = isAdminRole(req.user.role);
    const isMerchant = (req.user.role || '').toLowerCase() === 'merchant';
    const merchantProdIds = isMerchant ? await getMerchantProductIdSet(req.user.id) : null;

    try {
      const dbRes = await pool.query('SELECT * FROM orders WHERE id = $1', [id]);
      if (dbRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
      }
      const orderRow = dbRes.rows[0];
      const itemRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [id]);
      const items = itemRes.rows.map((i) => ({
        id: i.product_id,
        title: i.product_title,
        quantity: i.quantity,
        price: parseFloat(i.unit_price)
      }));

      const allowedMerchant = isMerchant && orderContainsMerchantProduct(items, merchantProdIds);
      if (!isAdmin && !allowedMerchant && Number(orderRow.user_id) !== Number(req.user.id)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden. You do not have permission to view this order.'
        });
      }

      return res.json({ success: true, order: formatOrderRow(orderRow, items) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      try {
        const { data: sbOrder, error: sbErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (!sbErr && sbOrder) {
          const { data: sbItems } = await supabase
            .from('order_items')
            .select('*')
            .eq('order_id', id);
          const items = (sbItems || []).map((i) => ({
            id: i.product_id,
            title: i.product_title,
            quantity: i.quantity,
            price: parseFloat(i.unit_price)
          }));
          const allowedMerchant = isMerchant && orderContainsMerchantProduct(items, merchantProdIds);
          if (!isAdmin && !allowedMerchant && Number(sbOrder.user_id) !== Number(req.user.id)) {
            return res.status(403).json({
              success: false,
              message: 'Forbidden. You do not have permission to view this order.'
            });
          }
          return res.json({ success: true, order: formatOrderRow(sbOrder, items) });
        }
      } catch (sbErr) {
        console.warn('Supabase REST getOrderById notice:', sbErr.message);
      }
    }

    const memOrder = fallbackOrders.find((o) => o.id === id);
    if (!memOrder) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const allowedMerchant = isMerchant && orderContainsMerchantProduct(memOrder.items, merchantProdIds);
    if (!isAdmin && !allowedMerchant && Number(memOrder.userId) !== Number(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. You do not have permission to view this order.'
      });
    }

    return res.json({ success: true, order: memOrder });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// UPDATE ORDER STATUS (Admin & Merchant scoped to own products; validates transitions and syncs stock/payment status)
export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body || {};
    const isMerchant = (req.user?.role || '').toLowerCase() === 'merchant';
    const merchantProdIds = isMerchant ? await getMerchantProductIdSet(req.user.id) : null;

    if (!status || !VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}`
      });
    }

    let client = null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const existingRes = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (existingRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: `Order #${id} not found.` });
      }

      if (isMerchant) {
        const ordItemsRes = await client.query('SELECT product_id FROM order_items WHERE order_id = $1', [id]);
        const ownsAny = ordItemsRes.rows.some((r) => merchantProdIds.has(Number(r.product_id)));
        if (!ownsAny) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            message: 'Forbidden. Merchants can only update fulfillment for orders containing their products.'
          });
        }
      }

      const currentOrder = existingRes.rows[0];
      const currentStatus = currentOrder.order_status;

      if (currentStatus === 'delivered' && status !== 'delivered') {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Delivered orders cannot be moved to another fulfillment status.'
        });
      }

      const isRestoringStock =
        (status === 'rejected' || status === 'cancelled') &&
        currentStatus !== 'rejected' &&
        currentStatus !== 'cancelled';

      if (isRestoringStock) {
        const itemsRes = await client.query('SELECT product_id, quantity FROM order_items WHERE order_id = $1', [id]);
        for (const it of itemsRes.rows) {
          if (it.product_id) {
            await client.query(
              'UPDATE products SET stock = stock + $1, sold = GREATEST(0, COALESCE(sold, 0) - $1) WHERE id = $2',
              [it.quantity, it.product_id]
            );
          }
        }
      }

      const nextPaymentStatus =
        currentOrder.payment_method === 'cash_on_delivery' && status === 'delivered'
          ? 'paid'
          : currentOrder.payment_status;

      const dbResult = await client.query(
        `UPDATE orders
         SET order_status = $1,
             admin_notes = COALESCE($2, admin_notes),
             payment_status = $3
         WHERE id = $4
         RETURNING *`,
        [status, adminNotes !== undefined ? String(adminNotes).slice(0, 1000) : null, nextPaymentStatus, id]
      );

      await client.query('COMMIT');
      const updated = formatOrderRow(dbResult.rows[0]);

      return res.json({
        success: true,
        message: `Order #${id} status updated to ${status}`,
        order: updated
      });
    } catch (dbErr) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      if (!isDbConnectionError(dbErr)) {
        throw dbErr;
      }
      console.warn('DB error on updateOrderStatus:', dbErr.message);
    } finally {
      if (client) client.release();
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      try {
        const { data: curSb } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
        if (curSb) {
          if (isMerchant) {
            const { data: curSbItems } = await supabase.from('order_items').select('product_id').eq('order_id', id);
            const ownsAny = (curSbItems || []).some((r) => merchantProdIds.has(Number(r.product_id)));
            if (!ownsAny) {
              return res.status(403).json({
                success: false,
                message: 'Forbidden. Merchants can only update fulfillment for orders containing their products.'
              });
            }
          }
          if (curSb.order_status === 'delivered' && status !== 'delivered') {
            return res.status(400).json({
              success: false,
              message: 'Delivered orders cannot be moved to another fulfillment status.'
            });
          }
          const nextPayStatus =
            curSb.payment_method === 'cash_on_delivery' && status === 'delivered'
              ? 'paid'
              : curSb.payment_status;
          const { data: updSb, error: updErr } = await supabase
            .from('orders')
            .update({
              order_status: status,
              admin_notes: adminNotes !== undefined ? String(adminNotes).slice(0, 1000) : curSb.admin_notes,
              payment_status: nextPayStatus
            })
            .eq('id', id)
            .select('*')
            .single();
          if (!updErr && updSb) {
            return res.json({
              success: true,
              message: `Order #${id} status updated to ${status}`,
              order: formatOrderRow(updSb)
            });
          }
        }
      } catch (sbUpdErr) {
        console.warn('Supabase REST updateOrderStatus notice:', sbUpdErr.message);
      }
    }

    const orderIdx = fallbackOrders.findIndex((o) => o.id === id);
    if (orderIdx === -1) {
      return res.status(404).json({ success: false, message: `Order #${id} not found.` });
    }

    const currentOrder = fallbackOrders[orderIdx];
    if (isMerchant && !orderContainsMerchantProduct(currentOrder.items, merchantProdIds)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden. Merchants can only update fulfillment for orders containing their products.'
      });
    }
    if (currentOrder.orderStatus === 'delivered' && status !== 'delivered') {
      return res.status(400).json({
        success: false,
        message: 'Delivered orders cannot be moved to another fulfillment status.'
      });
    }

    if (
      (status === 'rejected' || status === 'cancelled') &&
      currentOrder.orderStatus !== 'rejected' &&
      currentOrder.orderStatus !== 'cancelled'
    ) {
      const memProducts = getMemoryProducts();
      for (const it of currentOrder.items || []) {
        const pIdx = memProducts.findIndex((p) => p.id === it.id);
        if (pIdx !== -1) {
          memProducts[pIdx].stock += it.quantity;
          memProducts[pIdx].sold = Math.max(0, (memProducts[pIdx].sold || 0) - it.quantity);
        }
      }
    }

    currentOrder.orderStatus = status;
    if (currentOrder.paymentMethod === 'cash_on_delivery' && status === 'delivered') {
      currentOrder.paymentStatus = 'paid';
    }
    if (adminNotes !== undefined) {
      currentOrder.adminNotes = String(adminNotes).slice(0, 1000);
    }

    return res.json({
      success: true,
      message: `Order #${id} status updated to ${status}`,
      order: currentOrder
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
