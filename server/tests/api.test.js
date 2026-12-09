import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';

let server;
let baseUrl;

// Ensure test environment has deterministic non-hardcoded test secrets/admin creds
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_phase1_suite_only';
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_TtQD9j8rwIQeBw';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'IGCs1p9qgaCs2YR7mX2UxLX5';
process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'phase1admin';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase1admin@vibebazzar.com';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase1SecureAdmin#99';

const computeRazorpaySig = (orderId, paymentId) =>
  crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

let customerAToken;
let customerAId;
let customerBToken;
let customerBId;
let adminToken;
let customerAOrderId;
let createdProductId;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('Vibe Bazzar Phase 1 Security, Auth, Integrity & Payment Suite', () => {

  test('0. Health Check returns safe status without leaking secrets or DB host', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.database.provider, 'Supabase PostgreSQL');
    assert.equal(data.database.host, undefined);
    assert.equal(data.paymentGateway.testKeyId, undefined);
    assert.equal(data.auth.ready, true);
  });

  test('1. Customer Registration & Login forces customer role and rejects privilege escalation', async () => {
    const uniqueId = Date.now();
    const resA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `custA_${uniqueId}`,
        email: `custA_${uniqueId}@vibebazzar.in`,
        password: 'password123',
        fullName: 'Customer A',
        role: 'admin' // Attempted privilege escalation must be ignored
      })
    });
    assert.equal(resA.status, 201);
    const dataA = await resA.json();
    assert.equal(dataA.user.role, 'customer');
    assert.ok(dataA.token);
    customerAToken = dataA.token;
    customerAId = dataA.user.id;

    // Customer login via email
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginId: `custA_${uniqueId}@vibebazzar.in`,
        password: 'password123'
      })
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.success, true);
    assert.equal(loginData.user.role, 'customer');

    // Register Customer B for ownership tests
    const resB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `custB_${uniqueId}`,
        email: `custB_${uniqueId}@vibebazzar.in`,
        password: 'password123',
        fullName: 'Customer B'
      })
    });
    assert.equal(resB.status, 201);
    const dataB = await resB.json();
    customerBToken = dataB.token;
    customerBId = dataB.user.id;

    // Protected /api/auth/me check
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.user.id, customerAId);
    assert.equal(meData.user.role, 'customer');
  });

  test('2. Admin Login verifies backend env/DB credentials and rejects wrong passwords', async () => {
    // Bad password
    const badRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginId: process.env.ADMIN_USERNAME,
        password: 'wrong_password'
      })
    });
    assert.equal(badRes.status, 401);

    // Hardcoded legacy credentials must be rejected unless explicitly configured
    if (process.env.ADMIN_PASSWORD !== 'admin123') {
      const legacyRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'admin123', password: 'admin123' })
      });
      assert.equal(legacyRes.status, 401);
    }

    // Valid admin credentials
    const okRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginId: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD
      })
    });
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.success, true);
    assert.equal(okData.user.role, 'admin');
    assert.ok(okData.token);
    adminToken = okData.token;
  });

  test('3. Unauthorized Admin Access is blocked (401 unauthenticated, 403 customer role, SQL disabled)', async () => {
    // Unauthenticated
    const unauthStats = await fetch(`${baseUrl}/api/admin/stats`);
    assert.equal(unauthStats.status, 401);

    const unauthCreateProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hack', category: 'shirt', price: 10 })
    });
    assert.equal(unauthCreateProd.status, 401);

    // Customer token attempting admin actions -> 403 Forbidden
    const custStats = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.equal(custStats.status, 403);

    const custCreateProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ title: 'Hack', category: 'shirt', price: 10 })
    });
    assert.equal(custCreateProd.status, 403);

    const custUpdateProd = await fetch(`${baseUrl}/api/products/1`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ price: 1 })
    });
    assert.equal(custUpdateProd.status, 403);

    const custDeleteProd = await fetch(`${baseUrl}/api/products/1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.equal(custDeleteProd.status, 403);

    // Raw SQL execution disabled by default
    const sqlRes = await fetch(`${baseUrl}/api/admin/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ query: 'SELECT * FROM users;' })
    });
    assert.equal(sqlRes.status, 403);

    // Valid Admin stats access -> 200
    const adminStats = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminStats.status, 200);
  });

  test('4. Product Creation (Admin only) validates input and persists product', async () => {
    // Invalid payload (negative price)
    const badRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ title: 'Bad Product', category: 'watches', price: -100 })
    });
    assert.equal(badRes.status, 400);

    // Valid creation
    const createRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        title: 'Phase 1 Security Smartwatch',
        category: 'watches',
        price: 2999.00,
        costPrice: 1799.00,
        stock: 20
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.success, true);
    assert.equal(created.data.stock, 20);
    createdProductId = created.data.id;
  });

  test('5. Product Updates (Admin only) handles stock=0 correctly and 404 on missing ID', async () => {
    const updateRes = await fetch(`${baseUrl}/api/products/${createdProductId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ stock: 0, price: 3199.00 })
    });
    assert.equal(updateRes.status, 200);
    const updated = await updateRes.json();
    assert.equal(updated.data.stock, 0);
    assert.equal(updated.data.price, 3199);

    // Restore stock for order tests
    const restoreRes = await fetch(`${baseUrl}/api/products/${createdProductId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ stock: 10 })
    });
    assert.equal(restoreRes.status, 200);

    const missingRes = await fetch(`${baseUrl}/api/products/9999999`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ stock: 5 })
    });
    assert.equal(missingRes.status, 404);
  });

  test('6. Cart sync & updateQuantity persistence validates stock', async () => {
    const syncRes = await fetch(`${baseUrl}/api/cart/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ items: [{ id: 1, quantity: 1 }] })
    });
    assert.equal(syncRes.status, 200);

    // Update quantity via PUT /api/cart/:productId
    const updRes = await fetch(`${baseUrl}/api/cart/1`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ quantity: 2 })
    });
    assert.equal(updRes.status, 200);
    const updData = await updRes.json();
    assert.equal(updData.quantity, 2);

    // Exceeding stock must fail
    const overRes = await fetch(`${baseUrl}/api/cart/1`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ quantity: 99999 })
    });
    assert.equal(overRes.status, 400);
  });

  test('7. Order Creation recalculates server total, enforces stock & ignores spoofed prices/paymentStatus', async () => {
    // Fetch real product price for ID 1
    const pRes = await fetch(`${baseUrl}/api/products/1`);
    const pData = await pRes.json();
    const realPrice = pData.data.price;

    // Attempt price tampering & fake paid status on COD + spoofed userId
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        userId: customerBId, // Attempted spoof -> must be overridden by JWT customerAId
        customerName: 'Customer A',
        customerEmail: 'custa@vibebazzar.in',
        customerPhone: '9876543210',
        shippingAddress: 'MG Road, Pune 411001',
        items: [{ id: 1, title: 'Hacked Title', price: 1, quantity: 2 }],
        totalAmount: 2, // Attempted price tampering
        paymentMethod: 'cash_on_delivery',
        paymentStatus: 'paid' // Attempted fake paid status
      })
    });

    assert.equal(orderRes.status, 201);
    const orderData = await orderRes.json();
    assert.equal(orderData.success, true);
    assert.equal(orderData.order.userId, customerAId);
    assert.equal(orderData.order.totalAmount, (realPrice * 2).toFixed(2));
    assert.equal(orderData.order.paymentStatus, 'pending');
    customerAOrderId = orderData.order.id;

    // Attempt exceeding stock on createdProductId (stock = 10)
    const stockFailRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        customerName: 'Customer A',
        customerEmail: 'custa@vibebazzar.in',
        shippingAddress: 'MG Road, Pune 411001',
        items: [{ id: createdProductId, quantity: 15 }],
        paymentMethod: 'cash_on_delivery'
      })
    });
    assert.equal(stockFailRes.status, 400);
  });

  test('8. Order Ownership protects GET /orders, GET /orders/:id, and PATCH /orders/:id/status', async () => {
    // Unauthenticated cannot list orders
    const unauthOrders = await fetch(`${baseUrl}/api/orders`);
    assert.equal(unauthOrders.status, 401);

    // Customer A sees own order
    const custAOrders = await fetch(`${baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${customerAToken}` }
    });
    assert.equal(custAOrders.status, 200);
    const custAData = await custAOrders.json();
    assert.ok(custAData.data.some((o) => o.id === customerAOrderId));

    // Customer B CANNOT see Customer A's order via query param or direct ID
    const custBQuery = await fetch(`${baseUrl}/api/orders?userId=${customerAId}`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.equal(custBQuery.status, 403);

    const custBDirect = await fetch(`${baseUrl}/api/orders/${customerAOrderId}`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.equal(custBDirect.status, 403);

    const custBList = await fetch(`${baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${customerBToken}` }
    });
    assert.equal(custBList.status, 200);
    const custBData = await custBList.json();
    assert.equal(custBData.data.some((o) => o.id === customerAOrderId), false);

    // Customer CANNOT modify order status
    const custPatch = await fetch(`${baseUrl}/api/orders/${customerAOrderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({ status: 'accepted' })
    });
    assert.equal(custPatch.status, 403);

    // Admin CAN view and update order status
    const adminOrders = await fetch(`${baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminOrders.status, 200);

    const adminPatch = await fetch(`${baseUrl}/api/orders/${customerAOrderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ status: 'accepted', adminNotes: 'Verified by Admin' })
    });
    assert.equal(adminPatch.status, 200);
    const patchData = await adminPatch.json();
    assert.equal(patchData.order.orderStatus, 'accepted');
  });

  test('9. Payment Verification rejects fake/tampered signatures & approves valid HMAC-SHA256', async () => {
    // 1. Create server-calculated Razorpay order for createdProductId (price 3199 * 1)
    const rzpOrderRes = await fetch(`${baseUrl}/api/payment/razorpay/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        items: [{ id: createdProductId, quantity: 1 }],
        currency: 'INR'
      })
    });
    assert.equal(rzpOrderRes.status, 200);
    const rzpOrder = await rzpOrderRes.json();
    assert.equal(rzpOrder.amount, 319900);
    assert.ok(rzpOrder.orderId);

    const payId = `pay_hmac_${Date.now()}`;

    // 2. Reject fake simulated signature
    const fakeVerify = await fetch(`${baseUrl}/api/payment/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: rzpOrder.orderId,
        razorpay_payment_id: payId,
        razorpay_signature: 'simulated_test_sig'
      })
    });
    assert.equal(fakeVerify.status, 400);

    // 3. Reject unverified UPI payment without Razorpay signature
    const fakeUpi = await fetch(`${baseUrl}/api/payment/upi/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upiId: 'testuser@okhdfcbank', amount: 3199 })
    });
    assert.equal(fakeUpi.status, 400);

    // 4. Reject creating online order without valid signature
    const unverifiedOrder = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        customerName: 'Customer A',
        customerEmail: 'custa@vibebazzar.in',
        shippingAddress: 'MG Road, Pune 411001',
        items: [{ id: createdProductId, quantity: 1 }],
        paymentMethod: 'razorpay',
        paymentStatus: 'paid'
      })
    });
    assert.equal(unverifiedOrder.status, 400);

    // 5. Verify with genuine HMAC-SHA256 signature
    const validSig = computeRazorpaySig(rzpOrder.orderId, payId);
    const okVerify = await fetch(`${baseUrl}/api/payment/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: rzpOrder.orderId,
        razorpay_payment_id: payId,
        razorpay_signature: validSig
      })
    });
    assert.equal(okVerify.status, 200);

    // 6. Place verified Razorpay order -> marks paid
    const paidOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        customerName: 'Customer A',
        customerEmail: 'custa@vibebazzar.in',
        shippingAddress: 'MG Road, Pune 411001',
        items: [{ id: createdProductId, quantity: 1 }],
        paymentMethod: 'razorpay',
        paymentVerification: {
          razorpay_order_id: rzpOrder.orderId,
          razorpay_payment_id: payId,
          razorpay_signature: validSig
        }
      })
    });
    assert.equal(paidOrderRes.status, 201);
    const paidOrder = await paidOrderRes.json();
    assert.equal(paidOrder.order.paymentStatus, 'paid');
    assert.equal(paidOrder.order.paymentId, payId);

    // 7. Prevent replay of already consumed payment ID
    const replayRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerAToken}`
      },
      body: JSON.stringify({
        customerName: 'Customer A',
        customerEmail: 'custa@vibebazzar.in',
        shippingAddress: 'MG Road, Pune 411001',
        items: [{ id: createdProductId, quantity: 1 }],
        paymentMethod: 'razorpay',
        paymentVerification: {
          razorpay_order_id: rzpOrder.orderId,
          razorpay_payment_id: payId,
          razorpay_signature: validSig
        }
      })
    });
    assert.equal(replayRes.status, 409);
  });

  test('10. Product Deletion (Admin only) & Invalid API Request Handling', async () => {
    // Delete created product
    const delRes = await fetch(`${baseUrl}/api/products/${createdProductId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delRes.status, 200);

    // Deleting again returns 404
    const delAgain = await fetch(`${baseUrl}/api/products/${createdProductId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delAgain.status, 404);

    // Unknown product slug returns 404 cleanly
    const unknownSlug = await fetch(`${baseUrl}/api/products/not-a-number`);
    assert.equal(unknownSlug.status, 404);

    // Non-existent product
    const notFound = await fetch(`${baseUrl}/api/products/9999999`);
    assert.equal(notFound.status, 404);

    // Invalid order status transition
    const badStatus = await fetch(`${baseUrl}/api/orders/${customerAOrderId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ status: 'hacked_status' })
    });
    assert.equal(badStatus.status, 400);

    // Invalid API route -> 404 JSON
    const badRoute = await fetch(`${baseUrl}/api/unknown-endpoint`);
    assert.equal(badRoute.status, 404);
  });

});
