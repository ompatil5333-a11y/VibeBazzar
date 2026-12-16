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

describe('VibeBazzar VibeAI Conversational & Shopping Assistant Suite', () => {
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

  it('2. Natural human conversations (Hello, How are you?, Hinglish, Jokes, Math, Confused) avoid forced product cards', async () => {
    const hello = await api('POST', '/api/assistant/chat', { message: 'Hello' });
    assert.equal(hello.status, 200);
    assert.equal(hello.body.intent, 'greeting');
    assert.equal(hello.body.products, undefined);

    const hru = await api('POST', '/api/assistant/chat', { message: 'How are you?' });
    assert.equal(hru.status, 200);
    assert.equal(hru.body.products, undefined);
    assert.match(hru.body.reply, /great|awesome|smoothly|doing/i);

    const hinglish = await api('POST', '/api/assistant/chat', { message: 'Kya haal hai?' });
    assert.equal(hinglish.status, 200);
    assert.equal(hinglish.body.language, 'hinglish');
    assert.equal(hinglish.body.products, undefined);
    assert.match(hinglish.body.reply, /badhiya|mast|aap/i);

    const joke = await api('POST', '/api/assistant/chat', { message: 'Tell me a joke' });
    assert.equal(joke.status, 200);
    assert.equal(joke.body.intent, 'general_chat');
    assert.equal(joke.body.products, undefined);

    const confused = await api('POST', '/api/assistant/chat', { message: 'I am confused' });
    assert.equal(confused.status, 200);
    assert.equal(confused.body.products, undefined);

    const math = await api('POST', '/api/assistant/chat', { message: 'what is 25 * 4' });
    assert.equal(math.status, 200);
    assert.match(math.body.reply, /100/);
  });

  it('3. Shopping Flow: "Mujhe phone chahiye" -> "Budget 15000" -> "Compare these products"', async () => {
    const turn1 = await api('POST', '/api/assistant/chat', {
      message: 'Mujhe phone chahiye'
    });
    assert.equal(turn1.status, 200);
    assert.equal(turn1.body.language, 'hinglish');
    assert.equal(turn1.body.intent, 'discovery');
    assert.equal(turn1.body.contextUpdate.inShoppingFlow, true);
    assert.ok(Array.isArray(turn1.body.products) && turn1.body.products.length > 0);

    const turn2 = await api('POST', '/api/assistant/chat', {
      message: 'Budget 15000',
      context: turn1.body.contextUpdate
    });
    assert.equal(turn2.status, 200);
    assert.equal(turn2.body.intent, 'discovery');
    assert.ok(Array.isArray(turn2.body.products) && turn2.body.products.length > 0);
    assert.ok(turn2.body.products.every((p) => p.price <= 15000));

    const turn3 = await api('POST', '/api/assistant/chat', {
      message: 'Compare these products',
      context: turn2.body.contextUpdate
    });
    assert.equal(turn3.status, 200);
    assert.equal(turn3.body.intent, 'compare');
    assert.ok(turn3.body.comparison?.products?.length >= 2);
    assert.ok(turn3.body.comparison?.rows?.length >= 5);
  });

  it('4. Smart Natural-Language Discovery finds real catalog items matching category & price bounds', async () => {
    const res = await api('POST', '/api/assistant/chat', {
      message: 'Best shoes under ₹2,000'
    });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.products) && res.body.products.length > 0);

    const catalogIds = new Set(getMemoryProducts().map((p) => p.id));
    for (const p of res.body.products) {
      assert.ok(catalogIds.has(p.id), 'Must return authentic catalog product ID');
      assert.ok(p.price <= 2000, `Expected price <= 2000, got ${p.price}`);
    }
  });

  it('5. Multilingual Devanagari Hindi query returns Hindi response & catalog products', async () => {
    const res = await api('POST', '/api/assistant/chat', {
      message: '₹2,000 के अंदर saste जूते दिखाओ'
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.language, 'hi');
    assert.ok(Array.isArray(res.body.products) && res.body.products.length > 0);
    assert.ok(res.body.products.every((p) => p.price <= 2000));
  });

  it('6. Cart & Wishlist actions require user confirmation before execution', async () => {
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

  it('7. Personalized Recommendations, Policy / PIN Q&A & Auth-Protected Order Tracking work', async () => {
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
      message: 'What is your return policy?'
    });
    assert.equal(policy.status, 200);
    assert.match(policy.body.reply, /7/i);

    const pin = await api('POST', '/api/assistant/chat', {
      message: 'Check delivery for 425001'
    });
    assert.equal(pin.status, 200);
    assert.match(pin.body.reply, /425001/);

    const guestRes = await api('POST', '/api/assistant/chat', {
      message: 'Where is my order?'
    });
    assert.equal(guestRes.status, 200);
    assert.equal(guestRes.body.requiresAuth, true);
    assert.equal(guestRes.body.orders, undefined);

    const email = `ai.conv.${Date.now()}.${crypto.randomInt(100, 999)}@example.com`;
    const reg = await api('POST', '/api/auth/register', {
      username: 'AI Conv Shopper',
      email,
      password: 'AiUserPass#2026'
    });
    assert.equal(reg.status, 201);
    const token = reg.body.token;

    const sampleProd = getMemoryProducts().find((p) => p.stock > 2);
    const orderCreate = await api(
      'POST',
      '/api/orders',
      {
        customerName: 'AI Conv Shopper',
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
    assert.equal(authedOrderRes.body.orders[0].id, createdOrderId);
  });

  it('8. Rate limiter blocks burst traffic (>25 req/min) cleanly with 429', async () => {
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
    assert.equal(hit429, true);
    resetAssistantRateLimiterForTest();
  });
});
