import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import {
  setOtpTransportForTests,
  resetOtpStateForTests,
  hashOtpCode
} from '../src/services/otpService.js';
import { resetAuthFallbackForTests } from '../src/controllers/authController.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_otp_suite';
process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'phase1admin';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase1SecureAdmin#99';

let server;
let baseUrl;
let lastCapturedOtp = null;

before(async () => {
  setOtpTransportForTests(({ phone, otp, purpose }) => {
    lastCapturedOtp = { phone, otp, purpose };
  });
  resetOtpStateForTests();
  resetAuthFallbackForTests();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  setOtpTransportForTests(null);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('VibeBazzar Mobile Number OTP Authentication & Security Suite', () => {
  const testMobileRaw = '9876543210';
  const testMobileE164 = '+919876543210';
  let userToken = '';
  let sessionCookie = '';
  let createdUserId = null;

  test('1. Rejects invalid Indian mobile numbers and enforces role-free hashing (no plain OTP returned)', async () => {
    for (const badPhone of ['12345', '5012345678', 'abcdef', '987654321099']) {
      const res = await fetch(`${baseUrl}/api/auth/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: badPhone, mode: 'login' })
      });
      assert.equal(res.status, 400);
    }

    // Verify OTP hash function never equals raw OTP
    assert.notEqual(hashOtpCode(testMobileE164, '654321'), '654321');
    assert.equal(hashOtpCode(testMobileE164, '654321').length, 64);
  });

  test('2. New User Signup sends OTP, rejects wrong OTP, enforces Resend Cooldown, then creates verified customer', async () => {
    lastCapturedOtp = null;
    const sendRes = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: testMobileRaw,
        mode: 'signup',
        fullName: 'Aarav Kulkarni'
      })
    });
    assert.equal(sendRes.status, 200);
    const sendData = await sendRes.json();
    assert.equal(sendData.success, true);
    assert.equal(sendData.phone, testMobileE164);
    assert.equal(sendData.otp, undefined, 'OTP value must NEVER be exposed in API response');
    assert.ok(lastCapturedOtp?.otp && /^\d{6}$/.test(lastCapturedOtp.otp));

    // Resend within cooldown window must return 429
    const cooldownRes = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: testMobileRaw, mode: 'signup', fullName: 'Aarav Kulkarni' })
    });
    assert.equal(cooldownRes.status, 429);
    const cooldownData = await cooldownRes.json();
    assert.ok(cooldownData.retryAfter > 0);

    // Wrong OTP rejected with remaining attempt counter
    const wrongOtp = lastCapturedOtp.otp === '000000' ? '111111' : '000000';
    const badVerify = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: testMobileRaw,
        otp: wrongOtp,
        mode: 'signup',
        fullName: 'Aarav Kulkarni'
      })
    });
    assert.equal(badVerify.status, 401);

    // Correct OTP creates customer & sets HttpOnly cookie
    const goodVerify = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: testMobileRaw,
        otp: lastCapturedOtp.otp,
        mode: 'signup',
        fullName: 'Aarav Kulkarni',
        role: 'admin' // Privilege escalation attempt must be ignored
      })
    });
    assert.equal(goodVerify.status, 201);
    const verifyData = await goodVerify.json();
    assert.equal(verifyData.success, true);
    assert.equal(verifyData.user.role, 'customer');
    assert.equal(verifyData.user.phone, testMobileE164);
    assert.equal(verifyData.user.mobileVerified, true);
    assert.equal(verifyData.user.fullName, 'Aarav Kulkarni');
    assert.ok(verifyData.token);

    const setCookieHeader = goodVerify.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('vb_session='));
    assert.ok(setCookieHeader.includes('HttpOnly'));
    sessionCookie = setCookieHeader.split(';')[0];
    userToken = verifyData.token;
    createdUserId = verifyData.user.id;
  });

  test('3. Duplicate mobile number rejected on signup & existing user logs in without creating duplicates', async () => {
    resetOtpStateForTests();

    const dupSignup = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: testMobileRaw,
        mode: 'signup',
        fullName: 'Another Name'
      })
    });
    assert.equal(dupSignup.status, 409);

    // Existing customer logs in smoothly via login mode
    lastCapturedOtp = null;
    const loginSend = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: `+91 ${testMobileRaw}`, mode: 'login' })
    });
    assert.equal(loginSend.status, 200);
    const loginSendJson = await loginSend.json();
    assert.equal(loginSendJson.accountExists, true);

    const loginVerify = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: testMobileRaw, otp: lastCapturedOtp.otp, mode: 'login' })
    });
    assert.equal(loginVerify.status, 200);
    const loginData = await loginVerify.json();
    assert.equal(loginData.user.id, createdUserId);
    assert.equal(loginData.isNewUser, false);
    userToken = loginData.token;
    sessionCookie = (loginVerify.headers.get('set-cookie') || '').split(';')[0];
  });

  test('4. Expired OTP & Max Incorrect Verification Attempts are blocked', async () => {
    resetOtpStateForTests();
    const expMobile = '9765432109';
    lastCapturedOtp = null;

    // Issue short-lived 1-second test OTP and let it expire
    const sendExp = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: expMobile, mode: 'login', testExpiresInSeconds: 0.05 })
    });
    assert.equal(sendExp.status, 200);
    await new Promise((r) => setTimeout(r, 80));

    const expiredVerify = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: expMobile, otp: lastCapturedOtp.otp, mode: 'login' })
    });
    assert.equal(expiredVerify.status, 401);
    const expData = await expiredVerify.json();
    assert.equal(expData.code, 'OTP_EXPIRED');

    // Reset and test 5 failed attempts lockout
    resetOtpStateForTests();
    const lockMobile = '9654321098';
    const sendLock = await fetch(`${baseUrl}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: lockMobile, mode: 'login' })
    });
    assert.equal(sendLock.status, 200);
    const badOtp = lastCapturedOtp.otp === '999999' ? '888888' : '999999';
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: lockMobile, otp: badOtp, mode: 'login' })
      });
      assert.equal(r.status, 401);
    }
    // 6th attempt even with real OTP must be blocked with 429
    const lockedRes = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: lockMobile, otp: lastCapturedOtp.otp, mode: 'login' })
    });
    assert.equal(lockedRes.status, 429);
  });

  test('5. Protected routes require auth, Cookie session persists, Profile & Saved Addresses CRUD + Cart sync work', async () => {
    const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthMe.status, 401);
    const unauthAddr = await fetch(`${baseUrl}/api/auth/addresses`);
    assert.equal(unauthAddr.status, 401);

    // Cookie authentication without Bearer header works cleanly
    const cookieMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(cookieMe.status, 200);
    const meJson = await cookieMe.json();
    assert.equal(meJson.user.id, createdUserId);

    // Profile update cannot escalate role
    const updRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`
      },
      body: JSON.stringify({
        fullName: 'Aarav S. Kulkarni',
        email: 'aarav.kulkarni@example.com',
        role: 'admin'
      })
    });
    assert.equal(updRes.status, 200);
    const updJson = await updRes.json();
    assert.equal(updJson.user.fullName, 'Aarav S. Kulkarni');
    assert.equal(updJson.user.email, 'aarav.kulkarni@example.com');
    assert.equal(updJson.user.role, 'customer');

    // Add & list saved address
    const addrRes = await fetch(`${baseUrl}/api/auth/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`
      },
      body: JSON.stringify({
        label: 'Home',
        fullName: 'Aarav S. Kulkarni',
        phone: testMobileRaw,
        addressLine1: '14 Ganesh Colony, Ring Road',
        city: 'Jalgaon',
        state: 'Maharashtra',
        pincode: '425001',
        isDefault: true
      })
    });
    assert.equal(addrRes.status, 201);
    const addrJson = await addrRes.json();
    assert.equal(addrJson.data.city, 'Jalgaon');

    // Sync guest cart seamlessly
    const syncRes = await fetch(`${baseUrl}/api/cart/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`
      },
      body: JSON.stringify({ items: [{ id: 16, quantity: 2 }] })
    });
    assert.equal(syncRes.status, 200);
    const getCartRes = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(getCartRes.status, 200);
    const cartJson = await getCartRes.json();
    assert.equal(cartJson.data.length, 1);
    assert.equal(cartJson.data[0].quantity, 2);
  });

  test('6. Logout revokes active JWT session & Admin login remains fully functional & separate', async () => {
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(logoutRes.status, 200);

    // Revoked token must fail verification
    const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(postLogoutMe.status, 401);

    // Admin login remains intact
    const adminRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginId: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD
      })
    });
    assert.equal(adminRes.status, 200);
    const adminData = await adminRes.json();
    assert.equal(adminData.user.role, 'admin');
  });
});
