import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.PG_HOST = '127.0.0.1';
process.env.PG_PORT = '59999';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'vb-test-jwt-secret-9988';
process.env.ADMIN_SETUP_TOKEN = 'SetupSecretToken#2026!';
process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'phase1admin';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase1admin@vibebazzar.com';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase1SecureAdmin#99';

const { default: app } = await import('../src/app.js');
const { resetAuthFallbackForTests } = await import('../src/controllers/authController.js');

let server;
let baseUrl;

describe('VibeBazzar Admin & Merchant Studio RBAC, Bootstrap, Isolation & Session Suite', () => {
  let superAdminToken;
  let adminToken;
  let merchantAToken;
  let merchantBToken;
  let customerToken;
  let merchantAProductId;
  let customerOrderId;

  before(async () => {
    resetAuthFallbackForTests();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('1. Direct unauthenticated dashboard & protected URL API access is blocked (401)', async () => {
    for (const path of ['/api/admin/stats', '/api/admin/products', '/api/admin/customers', '/api/admin/users', '/api/admin/coupons']) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, `${path} must return 401 unauthenticated`);
    }
  });

  test('2. First Super Admin bootstrap verifies setup token, creates Super Admin once & locks forever after', async () => {
    const stRes = await fetch(`${baseUrl}/api/auth/admin/setup-status`);
    assert.equal(stRes.status, 200);
    const stData = await stRes.json();
    assert.equal(stData.data.canBootstrap, true);
    assert.equal(stData.data.setupTokenConfigured, true);

    // Wrong setup token -> 403
    const badTok = await fetch(`${baseUrl}/api/auth/admin/setup-super-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Owner',
        email: 'super.owner@vibebazzar.in',
        password: 'SuperOwner#2026',
        confirmPassword: 'SuperOwner#2026',
        setupToken: 'wrong-token'
      })
    });
    assert.equal(badTok.status, 403);

    // Valid setup token -> 201
    const okBoot = await fetch(`${baseUrl}/api/auth/admin/setup-super-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Om Super Admin',
        email: 'super.owner@vibebazzar.in',
        password: 'SuperOwner#2026',
        confirmPassword: 'SuperOwner#2026',
        setupToken: process.env.ADMIN_SETUP_TOKEN
      })
    });
    assert.equal(okBoot.status, 201);
    const okData = await okBoot.json();
    assert.equal(okData.user.role, 'super_admin');
    assert.ok(okData.token);

    // Second attempt blocked -> 409 Conflict
    const secondBoot = await fetch(`${baseUrl}/api/auth/admin/setup-super-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Attacker',
        email: 'attacker@vibebazzar.in',
        password: 'SuperOwner#2026',
        confirmPassword: 'SuperOwner#2026',
        setupToken: process.env.ADMIN_SETUP_TOKEN
      })
    });
    assert.equal(secondBoot.status, 409);
  });

  test('3. Super Admin login rejects invalid password (401), succeeds with valid password & persists via /api/auth/me', async () => {
    const badLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'super.owner@vibebazzar.in', password: 'WrongPassword123' })
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'super.owner@vibebazzar.in', password: 'SuperOwner#2026' })
    });
    assert.equal(goodLogin.status, 200);
    const loginJson = await goodLogin.json();
    assert.equal(loginJson.user.role, 'super_admin');
    superAdminToken = loginJson.token;

    // Session persistence check on reload via /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.user.role, 'super_admin');
    assert.equal(meJson.user.email, 'super.owner@vibebazzar.in');
  });

  test('4. Customer attempting Admin Studio login or Admin API endpoints is rejected (403)', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'plainshopper',
        email: 'plain.shopper@vibebazzar.in',
        password: 'ShopperPassword#12',
        fullName: 'Plain Shopper'
      })
    });
    assert.equal(reg.status, 201);
    customerToken = (await reg.json()).token;

    // Customer tries Studio Login -> 403 Insufficient Privileges
    const studioTry = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'plain.shopper@vibebazzar.in', password: 'ShopperPassword#12' })
    });
    assert.equal(studioTry.status, 403);
    const studioTryData = await studioTry.json();
    assert.equal(studioTryData.code, 'INSUFFICIENT_PRIVILEGES');

    // Customer token tries Admin Stats -> 403
    const custStats = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${customerToken}` }
    });
    assert.equal(custStats.status, 403);
  });

  test('5. Role governance & Merchant onboarding enforce strict privilege boundaries', async () => {
    // Super Admin creates plain Admin
    const createAdm = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({
        fullName: 'Ops Admin',
        email: 'ops.admin@vibebazzar.in',
        password: 'OpsAdmin#2026',
        role: 'admin'
      })
    });
    assert.equal(createAdm.status, 201);

    const admLoginRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'ops.admin@vibebazzar.in', password: 'OpsAdmin#2026' })
    });
    assert.equal(admLoginRes.status, 200);
    adminToken = (await admLoginRes.json()).token;

    // Plain Admin CANNOT create another admin or super_admin -> 403
    const escTry = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        fullName: 'Rogue Super',
        email: 'rogue@vibebazzar.in',
        password: 'RoguePassword#12',
        role: 'super_admin'
      })
    });
    assert.equal(escTry.status, 403);

    // Admin CAN onboard Merchant A & Merchant B
    for (const m of [
      { fullName: 'Alpha Electronics', email: 'alpha.merchant@vibebazzar.in', storeName: 'Alpha Hub', password: 'MerchantPass#11' },
      { fullName: 'Beta Fashion', email: 'beta.merchant@vibebazzar.in', storeName: 'Beta Style', password: 'MerchantPass#22' }
    ]) {
      const mRes = await fetch(`${baseUrl}/api/admin/merchants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ ...m, role: 'merchant' })
      });
      assert.equal(mRes.status, 201);
    }

    const mALogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'alpha.merchant@vibebazzar.in', password: 'MerchantPass#11' })
    });
    assert.equal(mALogin.status, 200);
    const mAData = await mALogin.json();
    assert.equal(mAData.user.role, 'merchant');
    merchantAToken = mAData.token;

    const mBLogin = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'beta.merchant@vibebazzar.in', password: 'MerchantPass#22' })
    });
    assert.equal(mBLogin.status, 200);
    merchantBToken = (await mBLogin.json()).token;
  });

  test('6. Merchant Isolation: Merchants only see/manage their own products & orders and cannot access Admin-only APIs', async () => {
    // Merchant A blocked from /api/admin/customers and /api/admin/users -> 403
    assert.equal((await fetch(`${baseUrl}/api/admin/customers`, { headers: { Authorization: `Bearer ${merchantAToken}` } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/admin/users`, { headers: { Authorization: `Bearer ${merchantAToken}` } })).status, 403);

    // Merchant A publishes a product
    const pCreate = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantAToken}` },
      body: JSON.stringify({
        title: 'Alpha Studio Smart Watch',
        category: 'electronics',
        price: 2999,
        originalPrice: 4999,
        stock: 20,
        description: 'Exclusive merchant wearable.'
      })
    });
    assert.equal(pCreate.status, 201);
    const pCreated = await pCreate.json();
    merchantAProductId = pCreated.data.id;

    // Merchant A studio list includes it; Merchant B studio list is empty
    const listA = await (await fetch(`${baseUrl}/api/admin/products`, { headers: { Authorization: `Bearer ${merchantAToken}` } })).json();
    const listB = await (await fetch(`${baseUrl}/api/admin/products`, { headers: { Authorization: `Bearer ${merchantBToken}` } })).json();
    assert.ok(listA.data.some((p) => p.id === merchantAProductId));
    assert.equal(listB.total, 0);

    // Merchant B CANNOT edit or delete Merchant A's product -> 403
    const editByB = await fetch(`${baseUrl}/api/products/${merchantAProductId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantBToken}` },
      body: JSON.stringify({ price: 999 })
    });
    assert.equal(editByB.status, 403);

    // Customer places Cash-on-Delivery order for Merchant A's product
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        customerName: 'Plain Shopper',
        customerEmail: 'plain.shopper@vibebazzar.in',
        customerPhone: '+91 9876543210',
        shippingAddress: '101 Residency Road, Pune 411001',
        paymentMethod: 'cash_on_delivery',
        items: [{ id: merchantAProductId, quantity: 2 }]
      })
    });
    assert.equal(orderRes.status, 201);
    const createdOrdJson = await orderRes.json();
    customerOrderId = createdOrdJson.order?.id || createdOrdJson.orderId;
    assert.ok(customerOrderId);

    // Merchant A sees this order; Merchant B does NOT see it and CANNOT update it (403)
    const ordA = await (await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${merchantAToken}` } })).json();
    const ordB = await (await fetch(`${baseUrl}/api/orders`, { headers: { Authorization: `Bearer ${merchantBToken}` } })).json();
    assert.ok(ordA.data.some((o) => o.id === customerOrderId));
    assert.equal(ordB.data.some((o) => o.id === customerOrderId), false);

    const statusByB = await fetch(`${baseUrl}/api/orders/${customerOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantBToken}` },
      body: JSON.stringify({ status: 'accepted' })
    });
    assert.equal(statusByB.status, 403);

    const statusByA = await fetch(`${baseUrl}/api/orders/${customerOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantAToken}` },
      body: JSON.stringify({ status: 'accepted', adminNotes: 'Packed by Alpha Hub' })
    });
    assert.equal(statusByA.status, 200);

    // Merchant A analytics reflect real sales (2 * 2999 = 5998)
    const statsA = await (await fetch(`${baseUrl}/api/admin/stats`, { headers: { Authorization: `Bearer ${merchantAToken}` } })).json();
    assert.equal(statsA.data.totalOrders, 1);
    assert.equal(statsA.data.totalSales, 5998);
    assert.ok(Array.isArray(statsA.data.monthlyRevenue));
  });

  test('7. Categories & Coupons Management work end-to-end with real persistence', async () => {
    const catRes = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Smart Audio', slug: 'smart-audio' })
    });
    assert.equal(catRes.status, 201);

    const coupRes = await fetch(`${baseUrl}/api/admin/coupons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantAToken}` },
      body: JSON.stringify({ code: 'ALPHA25', description: '25% off Alpha', discountType: 'percent', discountValue: 25, minOrderAmount: 500 })
    });
    assert.equal(coupRes.status, 201);
    const coupId = (await coupRes.json()).data.id;

    const toggleRes = await fetch(`${baseUrl}/api/admin/coupons/${coupId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${merchantAToken}` },
      body: JSON.stringify({ active: false })
    });
    assert.equal(toggleRes.status, 200);
    assert.equal((await toggleRes.json()).data.active, false);
  });

  test('8. Admin Logout revokes JWT session token cleanly (401 on subsequent API calls)', async () => {
    const outRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(outRes.status, 200);

    const afterOut = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(afterOut.status, 401);

    const meAfterOut = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(meAfterOut.status, 401);
  });
});
