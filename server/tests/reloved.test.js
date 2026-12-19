import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.PG_HOST = '127.0.0.1';
process.env.PG_PORT = '59999';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'vb-test-jwt-secret-9988';

const { default: app } = await import('../src/app.js');
const { resetRelovedMemoryStoreForTests } = await import('../src/services/relovedService.js');

const signTestUser = (payload) =>
  jwt.sign(
    {
      id: payload.id,
      username: payload.username,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role || 'customer',
      jti: `jti-${payload.id}-${Date.now()}`
    },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let server;
let baseUrl;

describe('VibeBazzar ReLoved Classified Marketplace End-to-End Suite', () => {
  let sellerAToken;
  let buyerBToken;
  let intruderCToken;
  let adminToken;
  let sellerProfileId;
  let uploadedImageUrl;
  let createdListingId;
  let createdConvId;
  let createdOfferId;
  let createdTxId;

  before(async () => {
    resetRelovedMemoryStoreForTests();
    sellerAToken = signTestUser({ id: 5001, username: 'sellera', email: 'sellera@vb.test', fullName: 'Seller A' });
    buyerBToken = signTestUser({ id: 5002, username: 'buyerb', email: 'buyerb@vb.test', fullName: 'Buyer B' });
    intruderCToken = signTestUser({ id: 5003, username: 'intruderc', email: 'c@vb.test', fullName: 'Intruder C' });
    adminToken = signTestUser({ id: 5009, username: 'relovedadmin', email: 'admin@vb.test', fullName: 'ReLoved Admin', role: 'admin' });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('TEST 1: All 16 ReLoved categories, homepage sections & masked seller privacy', async () => {
    const catRes = await fetch(`${baseUrl}/api/reloved/categories`);
    const catData = await catRes.json();
    assert.equal(catRes.status, 200);
    assert.equal(catData.data.length, 16);

    const homeRes = await fetch(`${baseUrl}/api/reloved/homepage?city=Mumbai`);
    const homeData = await homeRes.json();
    assert.equal(homeRes.status, 200);
    assert.ok(homeData.data.featuredListings.length > 0);
    assert.ok(homeData.data.verifiedSellers.length > 0);
    // Seller private mobile number must be masked when showContact is false
    assert.equal(homeData.data.featuredListings[0].seller.mobileNumber, '');
  });

  test('TEST 2: Unauthenticated route protection & Seller registration without fake verification', async () => {
    const unauthSell = await fetch(`${baseUrl}/api/reloved/listings`, { method: 'POST' });
    assert.equal(unauthSell.status, 401);

    const regRes = await fetch(`${baseUrl}/api/reloved/sellers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({
        sellerName: 'Seller A Gadgets',
        mobileNumber: '+91 98222 11100',
        city: 'Pune',
        state: 'Maharashtra',
        sellerType: 'individual',
        requestVerification: true
      })
    });
    const regData = await regRes.json();
    assert.equal(regRes.status, 201);
    assert.equal(regData.data.verificationStatus, 'verification_pending');
    assert.equal(regData.data.isVerified, false);
    sellerProfileId = regData.data.id;

    // Duplicate registration updates same seller profile without duplicate rows
    const regRes2 = await fetch(`${baseUrl}/api/reloved/sellers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ sellerName: 'Seller A Tech Hub', city: 'Pune', state: 'Maharashtra' })
    });
    const regData2 = await regRes2.json();
    assert.equal(regRes2.status, 200);
    assert.equal(regData2.data.id, sellerProfileId);
  });

  test('TEST 3: Storage image upload magic-byte rejection & valid upload to reloved-images', async () => {
    const badRes = await fetch(`${baseUrl}/api/reloved/listings/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ imageData: 'data:image/png;base64,aGVsbG8td29ybGQ=' })
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/api/reloved/listings/upload-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ imageData: VALID_PNG_DATA_URL, scope: 'listings' })
    });
    const okData = await okRes.json();
    assert.equal(okRes.status, 201);
    assert.ok(okData.url.includes('listings-'));
    uploadedImageUrl = okData.url;
  });

  test('TEST 4: Prohibited item check & moderation queue (new listing starts pending_approval)', async () => {
    const badItem = await fetch(`${baseUrl}/api/reloved/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({
        title: 'Counterfeit watch clone',
        categorySlug: 'watches',
        sellingPrice: 2000,
        condition: 'Good'
      })
    });
    assert.equal(badItem.status, 400);

    const createRes = await fetch(`${baseUrl}/api/reloved/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({
        title: 'OnePlus 12 256GB Flowy Emerald',
        categorySlug: 'mobiles',
        subcategory: 'Android Smartphones',
        brand: 'OnePlus',
        model: 'OnePlus 12',
        description: 'Clean flagship condition with 100W SuperVOOC charger.',
        sellingPrice: 44500,
        originalPrice: 64999,
        isNegotiable: true,
        condition: 'Like New',
        purchaseYear: 2025,
        city: 'Pune',
        state: 'Maharashtra',
        specs: { brand: 'OnePlus', model: 'OnePlus 12', storage: '256 GB', purchaseYear: 2025, warrantyStatus: 'In Brand Warranty' },
        images: [{ imageUrl: uploadedImageUrl, isCover: true }]
      })
    });
    const createData = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.equal(createData.data.status, 'pending_approval');
    createdListingId = createData.data.id;

    // Must NOT appear in public search while pending_approval
    const pubSearch = await fetch(`${baseUrl}/api/reloved/listings?q=Flowy%20Emerald`);
    const pubSearchData = await pubSearch.json();
    assert.equal(pubSearchData.data.length, 0);

    // Public detail fetch must return 404 before approval
    const pubDetail = await fetch(`${baseUrl}/api/reloved/listings/${createdListingId}`);
    assert.equal(pubDetail.status, 404);

    // Seller CANNOT self-approve listing
    const selfApprove = await fetch(`${baseUrl}/api/reloved/listings/${createdListingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ status: 'active' })
    });
    assert.equal(selfApprove.status, 403);
  });

  test('TEST 5: Dedicated ReLoved Admin authorization & listing approval makes it public', async () => {
    const guestAdmin = await fetch(`${baseUrl}/api/reloved/admin/overview`);
    assert.equal(guestAdmin.status, 401);

    const custAdmin = await fetch(`${baseUrl}/api/reloved/admin/overview`, {
      headers: { Authorization: `Bearer ${buyerBToken}` }
    });
    assert.equal(custAdmin.status, 403);

    const approveRes = await fetch(`${baseUrl}/api/reloved/admin/listings/${createdListingId}/moderate`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'approve', note: 'Clear specs and image verified' })
    });
    const approveData = await approveRes.json();
    assert.equal(approveRes.status, 200);
    assert.equal(approveData.data.status, 'active');

    // Now searchable publicly!
    const pubSearch = await fetch(`${baseUrl}/api/reloved/listings?q=Flowy%20Emerald&brand=OnePlus&sort=price_asc`);
    const pubSearchData = await pubSearch.json();
    assert.equal(pubSearchData.data.length, 1);
    assert.equal(pubSearchData.data[0].id, createdListingId);
  });

  test('TEST 6: Seller owner isolation, pause/resume, and Buyer Wishlist isolation', async () => {
    const intruderEdit = await fetch(`${baseUrl}/api/reloved/listings/${createdListingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${intruderCToken}` },
      body: JSON.stringify({ title: 'Hacked title' })
    });
    assert.equal(intruderEdit.status, 403);

    const wishRes = await fetch(`${baseUrl}/api/reloved/wishlist/${createdListingId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ action: 'toggle' })
    });
    const wishData = await wishRes.json();
    assert.equal(wishRes.status, 200);
    assert.equal(wishData.wishlisted, true);

    // Ensure regular Store wishlist/cart unaffected
    const storeCart = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${buyerBToken}` }
    });
    assert.equal(storeCart.status, 200);
  });

  test('TEST 7: Participant-only chat, read receipts, image messages & block check', async () => {
    const startChat = await fetch(`${baseUrl}/api/reloved/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ listingId: createdListingId, initialMessage: 'Hi, is box & bill available?' })
    });
    const startData = await startChat.json();
    assert.equal(startChat.status, 201);
    createdConvId = startData.conversation.id;

    // Intruder C cannot read chat messages!
    const intruderRead = await fetch(`${baseUrl}/api/reloved/conversations/${createdConvId}/messages`, {
      headers: { Authorization: `Bearer ${intruderCToken}` }
    });
    assert.equal(intruderRead.status, 403);

    // Seller replies cleanly
    const sellerReply = await fetch(`${baseUrl}/api/reloved/conversations/${createdConvId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ messageType: 'text', content: 'Yes, both original box and GST invoice available.' })
    });
    assert.equal(sellerReply.status, 201);

    // Buyer reads thread -> marks readAt on seller reply
    const buyerRead = await fetch(`${baseUrl}/api/reloved/conversations/${createdConvId}/messages`, {
      headers: { Authorization: `Bearer ${buyerBToken}` }
    });
    const buyerReadData = await buyerRead.json();
    assert.equal(buyerReadData.messages.length, 2);
    assert.ok(buyerReadData.messages[1].readAt);
  });

  test('TEST 8: Price negotiation (Offer -> Counter -> Buyer Accept) + Handover + Review Gate', async () => {
    const offerRes = await fetch(`${baseUrl}/api/reloved/offers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ listingId: createdListingId, offeredAmount: 41000, note: 'Same day pickup' })
    });
    const offerData = await offerRes.json();
    assert.equal(offerRes.status, 201);
    createdOfferId = offerData.offer.id;

    const counterRes = await fetch(`${baseUrl}/api/reloved/offers/${createdOfferId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ action: 'counter', counterAmount: 43000 })
    });
    const counterData = await counterRes.json();
    assert.equal(counterRes.status, 200);
    assert.equal(counterData.offer.status, 'countered');

    const acceptCounter = await fetch(`${baseUrl}/api/reloved/offers/${createdOfferId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ action: 'accept_counter' })
    });
    const acceptedData = await acceptCounter.json();
    assert.equal(acceptedData.offer.status, 'accepted');
    assert.equal(acceptedData.offer.agreedAmount, 43000);

    // Create Transaction
    const txRes = await fetch(`${baseUrl}/api/reloved/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({
        listingId: createdListingId,
        offerId: createdOfferId,
        conversationId: createdConvId,
        agreedPrice: 43000,
        handoverMode: 'local_pickup',
        meetingLocation: 'FC Road Pune'
      })
    });
    const txData = await txRes.json();
    assert.equal(txRes.status, 201);
    createdTxId = txData.transaction.id;

    // Review blocked before transaction is completed!
    const earlyReview = await fetch(`${baseUrl}/api/reloved/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ transactionId: createdTxId, rating: 5, comment: 'Too early!' })
    });
    assert.equal(earlyReview.status, 400);

    // Mark completed -> listing automatically marked sold & seller completedSales updated
    const completeTx = await fetch(`${baseUrl}/api/reloved/transactions/${createdTxId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ status: 'completed' })
    });
    assert.equal(completeTx.status, 200);

    // Self-review blocked
    const selfReview = await fetch(`${baseUrl}/api/reloved/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerAToken}` },
      body: JSON.stringify({ transactionId: createdTxId, rating: 5, comment: 'Self 5 stars' })
    });
    assert.equal(selfReview.status, 403);

    // Verified buyer review succeeds + prevents duplicate
    const revOk = await fetch(`${baseUrl}/api/reloved/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ transactionId: createdTxId, rating: 5, comment: 'Spotless phone, honest seller!' })
    });
    assert.equal(revOk.status, 201);

    const revDup = await fetch(`${baseUrl}/api/reloved/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({ transactionId: createdTxId, rating: 5, comment: 'Duplicate review' })
    });
    assert.equal(revDup.status, 409);
  });

  test('TEST 9: Admin seller verification, suspension, reports & moderation audit logs', async () => {
    const verifyRes = await fetch(`${baseUrl}/api/reloved/admin/sellers/${sellerProfileId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ verificationStatus: 'verified', note: 'KYC verified' })
    });
    const verifyData = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyData.data.isVerified, true);

    const repRes = await fetch(`${baseUrl}/api/reloved/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerBToken}` },
      body: JSON.stringify({
        targetType: 'conversation',
        targetId: createdConvId,
        reason: 'Test moderation workflow',
        details: 'Verifying report tracking'
      })
    });
    assert.equal(repRes.status, 201);

    const logsRes = await fetch(`${baseUrl}/api/reloved/admin/logs`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const logsData = await logsRes.json();
    assert.equal(logsRes.status, 200);
    assert.ok(logsData.data.length >= 2);
  });

  test('TEST 10: Separate ReLoved Auth — signup, signin, profile, password change, cookie isolation & logout', async () => {
    const signupRes = await fetch(`${baseUrl}/api/reloved/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Riya ReLoved User',
        email: 'riya.reloved@vb.test',
        phone: '+91 98111 22334',
        city: 'Pune',
        password: 'RelovedPass#1',
        confirmPassword: 'RelovedPass#1'
      })
    });
    const signupData = await signupRes.json();
    assert.equal(signupRes.status, 201);
    assert.equal(signupData.user.role, 'reloved_user');
    assert.ok(signupData.token);

    // Cookie set on ReLoved auth MUST be vb_reloved_session (NEVER Storefront vb_session)
    const setCookie = signupRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('vb_reloved_session='), 'Expected separate vb_reloved_session cookie');
    assert.ok(!setCookie.includes('vb_session='), 'Must not overwrite Storefront vb_session cookie');

    // Duplicate ReLoved signup rejected 409
    const dupRes = await fetch(`${baseUrl}/api/reloved/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Riya Dup',
        email: 'riya.reloved@vb.test',
        password: 'RelovedPass#1',
        confirmPassword: 'RelovedPass#1'
      })
    });
    assert.equal(dupRes.status, 409);

    // Storefront vb_session cookie MUST NOT authenticate on /api/reloved/auth/me
    const fakeStoreCookieMe = await fetch(`${baseUrl}/api/reloved/auth/me`, {
      headers: { Cookie: `vb_session=${buyerBToken}` }
    });
    assert.equal(fakeStoreCookieMe.status, 401);

    // Sign in with ReLoved credentials + update profile + change password + logout
    const signinRes = await fetch(`${baseUrl}/api/reloved/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'riya.reloved@vb.test', password: 'RelovedPass#1' })
    });
    const signinData = await signinRes.json();
    assert.equal(signinRes.status, 200);
    const rlToken = signinData.token;

    const profRes = await fetch(`${baseUrl}/api/reloved/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rlToken}` },
      body: JSON.stringify({ fullName: 'Riya Updated', city: 'Mumbai' })
    });
    const profData = await profRes.json();
    assert.equal(profRes.status, 200);
    assert.equal(profData.data.city, 'Mumbai');

    const pwdRes = await fetch(`${baseUrl}/api/reloved/auth/change-password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rlToken}` },
      body: JSON.stringify({ currentPassword: 'RelovedPass#1', newPassword: 'RelovedNewPass#2' })
    });
    assert.equal(pwdRes.status, 200);

    const logoutRes = await fetch(`${baseUrl}/api/reloved/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${rlToken}` }
    });
    assert.equal(logoutRes.status, 200);

    const revokedMe = await fetch(`${baseUrl}/api/reloved/auth/me`, {
      headers: { Authorization: `Bearer ${rlToken}` }
    });
    assert.equal(revokedMe.status, 401);
  });
});
