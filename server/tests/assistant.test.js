import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import app from '../src/app.js';
import { getMemoryProducts } from '../src/services/catalogService.js';
import { resetAssistantRateLimiterForTest } from '../src/controllers/assistantController.js';

let server;
let baseUrl = '';

async function api(method, path, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body: json };
}

describe('VibeBazzar AI Shopping Assistant Suite', () => {
  before(async () => {
    resetAssistantRateLimiterForTest();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    resetAssistantRateLimiterForTest();
    await new Promise((resolve) => server.close(resolve));
  });

  it('1. Status & input validation enforce non-empty bounded prompts without exposing secrets', async () => {
    const st = await api('GET', '/api/assistant/status');
    assert.equal(st.status, 200);
    assert.equal(st.body.success, true);
    assert.deepEqual(st.body.assistant.languages, ['en', 'hi']);
    assert.equal('apiKey' in st.body.assistant, false);

    const empty = await api('POST', '/api/assistant/chat', { message: '   ' });
    assert.equal(empty.status, 400);

    const tooLong = await api('POST', '/api/assistant/chat', { message: 'a'.repeat(505) });
    assert.equal(tooLong.status, 400);
  });

  it('2. Smart Natural-Language Discovery finds real catalog items matching category & price bounds', async () => {
    const res = await api('POST', '/api/assistant/chat', {
      message: 'Best shoes under ₹2,000'
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.products) && res.body.products.length > 0);

    const catalogIds = new Set(getMemoryProducts().map((p) => p.id));
    for (const p of res.body.products) {
      assert.ok(catalogIds.has(p.id), 'Must return authentic catalog product ID');
      assert.ok(p.price <= 2000, `Expected price <= 2000, got ${p.price}`);
    }
  });

  it('3. Multilingual Hindi / Hinglish query returns localized response & catalog products', async () => {
    const res = await api('POST', '/api/assistant/chat', {
      message: '₹2,000 के अंदर saste जूते दिखाओ'
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.language, 'hi');
    assert.ok(Array.isArray(res.body.products) && res.body.products.length > 0);
    assert.ok(res.body.products.every((p) => p.price <= 2000));
  });

  it('4. Comparison & Follow-up Context Awareness resolve multi-turn queries cleanly', async () => {
    const turn1 = await api('POST', '/api/assistant/chat', {
      message: 'Show electronics under ₹5,000'
    });
    assert.equal(turn1.status, 200);
    assert.ok(turn1.body.products.length >= 2);

    // Follow-up 1: cheaper alternatives preserving category context
    const turn2 = await api('POST', '/api/assistant/chat', {
      message: 'Show cheaper options',
      context: turn1.body.contextUpdate
    });
    assert.equal(turn2.status, 200);
    assert.ok(turn2.body.products.length >= 1);

    // Follow-up 2: compare items from context
    const turn3 = await api('POST', '/api/assistant/chat', {
      message: 'Compare these',
      context: turn1.body.contextUpdate
    });
    assert.equal(turn3.status, 200);
    assert.equal(turn3.body.intent, 'compare');
    assert.ok(turn3.body.comparison?.products?.length >= 2);
    assert.ok(turn3.body.comparison?.rows?.length >= 5);

    // Direct /compare endpoint check
    const directCmp = await api('POST', '/api/assistant/compare', {
      productIds: turn1.body.products.slice(0, 2).map((p) => p.id)
    });
    assert.equal(directCmp.status, 200);
    assert.equal(directCmp.body.count, 2);
  });

  it('5. Cart & Wishlist actions require user confirmation before execution', async () => {
    const turn1 = await api('POST', '/api/assistant/chat', {
      message: 'Show footwear under ₹3,000'
    });
    const addReq = await api('POST', '/api/assistant/chat', {
      message: 'Add the first one to cart',
      context: turn1.body.contextUpdate
    });
    assert.equal(addReq.status, 200);
    assert.ok(addReq.body.pendingAction);
    assert.equal(addReq.body.pendingAction.type, 'CART_ADD');
    assert.equal(addReq.body.executePendingAction, undefined);

    const confirmRes = await api('POST', '/api/assistant/chat', {
      message: 'yes confirm',
      context: addReq.body.contextUpdate
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.executePendingAction?.type, 'CART_ADD');
    assert.equal(confirmRes.body.clearPendingAction, true);

    const wishReq = await api('POST', '/api/assistant/chat', {
      message: 'Save the first one to wishlist',
      context: turn1.body.contextUpdate
    });
    assert.equal(wishReq.status, 200);
    assert.equal(wishReq.body.pendingAction?.type, 'WISHLIST_ADD');
  });

  it('6. Personalized Recommendations & Policy / PIN Delivery Q&A use real catalog & store facts', async () => {
    const rec = await api('POST', '/api/assistant/chat', {
      message: 'Recommend products for me',
      clientContext: {
        recentlyViewed: [{ id: 1, title: 'Sample', brand: 'Puma', category: 'Footwear' }],
        wishlist: [],
        cart: []
      }
    });
    assert.equal(rec.status, 200);
    assert.equal(rec.body.intent, 'personalized');
    assert.ok(rec.body.products.length > 0);

    const policy = await api('POST', '/api/assistant/chat', {
      message: 'What is your return and refund policy?'
    });
    assert.equal(policy.status, 200);
    assert.match(policy.body.reply, /7/i);

    const pin = await api('POST', '/api/assistant/chat', {
      message: 'Check delivery for 425001'
    });
    assert.equal(pin.status, 200);
    assert.match(pin.body.reply, /425001/);
  });

  it('7. Order Tracking rejects guests safely and returns real user orders when authenticated', async () => {
    const guestRes = await api('POST', '/api/assistant/chat', {
      message: 'Where is my order?'
    });
    assert.equal(guestRes.status, 200);
    assert.equal(guestRes.body.requiresAuth, true);
    assert.equal(guestRes.body.orders, undefined);

    const email = `ai.user.${Date.now()}.${crypto.randomInt(100, 999)}@example.com`;
    const reg = await api('POST', '/api/auth/register', {
      username: 'AI Test Shopper',
      email,
      password: 'AiUserPass#2026'
    });
    assert.equal(reg.status, 201);
    const token = reg.body.token;
    assert.ok(token);

    const sampleProd = getMemoryProducts().find((p) => p.stock > 2);
    const orderCreate = await api(
      'POST',
      '/api/orders',
      {
        customerName: 'AI Test Shopper',
        customerEmail: email,
        shippingAddress: '101 AI Plaza, Pune, Maharashtra 411001',
        paymentMethod: 'cash_on_delivery',
        items: [{ id: sampleProd.id, quantity: 1 }]
      },
      { Authorization: `Bearer ${token}` }
    );
    assert.equal(orderCreate.status, 201);
    const createdOrderId = orderCreate.body.order.id;

    const authedOrderRes = await api(
      'POST',
      '/api/assistant/chat',
      { message: `Track order ${createdOrderId}` },
      { Authorization: `Bearer ${token}` }
    );
    assert.equal(authedOrderRes.status, 200);
    assert.equal(authedOrderRes.body.intent, 'order_tracking');
    assert.ok(Array.isArray(authedOrderRes.body.orders));
    assert.equal(authedOrderRes.body.orders[0].id, createdOrderId);
  });

  it('8. Rate limiter protects /api/assistant/chat against excessive burst traffic (429)', async () => {
    resetAssistantRateLimiterForTest();
    let hit429 = false;
    for (let i = 0; i < 27; i++) {
      const r = await api('POST', '/api/assistant/chat', { message: 'hello' });
      if (r.status === 429) {
        hit429 = true;
        assert.equal(r.body.code, 'RATE_LIMIT_EXCEEDED');
        break;
      }
    }
    assert.equal(hit429, true, 'Expected rate limiter to block >25 requests/min');
    resetAssistantRateLimiterForTest();
  });
});
