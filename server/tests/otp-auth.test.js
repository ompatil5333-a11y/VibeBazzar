import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import {
  setEmailOtpHandlersForTests,
  resetEmailOtpStateForTests
} from '../src/services/otpService.js';
import { resetAuthFallbackForTests } from '../src/controllers/authController.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_email_otp_suite';
process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'phase1admin';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase1admin@vibebazzar.com';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase1SecureAdmin#99';

let server;
let baseUrl;
const testEmail = `riya.otp.${Date.now()}.${crypto.randomInt(100, 999)}@example.com`;
const issuedEmailOtps = new Map(); // email -> { otp, expired, supabaseUid, fullName }

before(async () => {
  setEmailOtpHandlersForTests({
    send: async ({ email, mode, fullName, shouldCreateUser }) => {
      if (mode === 'login' && !shouldCreateUser && !issuedEmailOtps.has(email)) {
        return {
          ok: false,
          status: 404,
          code: 'ACCOUNT_NOT_FOUND',
          message: 'No account found with this email address. Please click "Create Account" to sign up.'
        };
      }
      const prev = issuedEmailOtps.get(email);
      const otp = String(crypto.randomInt(100000, 1000000));
      issuedEmailOtps.set(email, {
        otp,
        expired: false,
        supabaseUid: prev?.supabaseUid || crypto.randomUUID(),
        fullName: fullName || prev?.fullName || ''
      });
      return { ok: true };
    },
    verify: async ({ email, otp }) => {
      const record = issuedEmailOtps.get(email);
      if (!record) {
        return { ok: false, status: 401, code: 'OTP_INVALID', message: 'Invalid verification code.' };
      }
      if (record.expired) {
        return { ok: false, status: 401, code: 'OTP_EXPIRED', message: 'Your OTP code has expired.' };
      }
      if (record.otp !== otp) {
        return { ok: false, status: 401, code: 'OTP_INVALID', message: 'Invalid verification code.' };
      }
      return {
        ok: true,
        provider: 'supabase',
        supabaseUser: {
          id: record.supabaseUid,
          email,
          user_metadata: { full_name: record.fullName }
        }
      };
    },
    verifyLink: async ({ accessToken, tokenHash }) => {
      if (accessToken === 'valid_sb_access' || tokenHash === 'valid_sb_hash') {
        return {
          ok: true,
          supabaseUser: {
            id: crypto.randomUUID(),
            email: testEmail,
            user_metadata: { full_name: 'Riya Kulkarni' }
          }
        };
      }
      return {
        ok: false,
        status: 401,
        code: 'INVALID_LINK_TOKEN',
        message: 'Verification link has expired or is invalid.'
      };
    }
  });

  resetEmailOtpStateForTests();
  resetAuthFallbackForTests();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  setEmailOtpHandlersForTests(null);
  try {
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
  } catch {}
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('VibeBazzar Supabase Email OTP Authentication & Session Suite', () => {
  let userToken = '';
  let sessionCookie = '';
  let createdUserId = null;

  test('1. Rejects invalid emails, blocks admin email OTP, and refuses unknown login email cleanly', async () => {
    for (const badEmail of ['not-an-email', 'abc@', '@domain.com', '']) {
      const res = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: badEmail, mode: 'login' })
      });
      assert.equal(res.status, 400);
    }

    const adminOtp = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.ADMIN_EMAIL, mode: 'login' })
    });
    assert.equal(adminOtp.status, 403);

    const unknownLogin = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stranger@example.com', mode: 'login' })
    });
    assert.equal(unknownLogin.status, 404);
  });

  test('2. New User Email Signup validates Full Name, enforces 60s resend cooldown, rejects bad OTP & creates Supabase profile', async () => {
    const missingName = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, mode: 'signup', fullName: '' })
    });
    assert.equal(missingName.status, 400);

    const sendRes = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, mode: 'signup', fullName: 'Riya Kulkarni' })
    });
    assert.equal(sendRes.status, 200);
    const sendJson = await sendRes.json();
    assert.equal(sendJson.success, true);
    assert.equal(sendJson.resendCooldownSeconds, 60);
    assert.equal(sendJson.otp, undefined, 'Never leak OTP value in HTTP response');

    // Immediate resend inside 60s window blocked
    const resendBlocked = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, mode: 'signup', fullName: 'Riya Kulkarni' })
    });
    assert.equal(resendBlocked.status, 429);

    const expectedOtp = issuedEmailOtps.get(testEmail)?.otp;
    assert.ok(expectedOtp && /^\d{6}$/.test(expectedOtp));

    // Wrong OTP rejected
    const wrongOtp = expectedOtp === '000000' ? '111111' : '000000';
    const badVerify = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, otp: wrongOtp, mode: 'signup', fullName: 'Riya Kulkarni' })
    });
    assert.equal(badVerify.status, 401);

    // Valid OTP creates customer profile & sets HttpOnly cookie
    const okVerify = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        otp: expectedOtp,
        mode: 'signup',
        fullName: 'Riya Kulkarni',
        role: 'admin'
      })
    });
    assert.equal(okVerify.status, 201);
    const verifyData = await okVerify.json();
    assert.equal(verifyData.success, true);
    assert.equal(verifyData.user.email, testEmail);
    assert.equal(verifyData.user.fullName, 'Riya Kulkarni');
    assert.equal(verifyData.user.role, 'customer');
    assert.ok(verifyData.token);

    const cookieHdr = okVerify.headers.get('set-cookie') || '';
    assert.ok(cookieHdr.includes('vb_session='));
    assert.ok(cookieHdr.includes('HttpOnly'));
    sessionCookie = cookieHdr.split(';')[0];
    userToken = verifyData.token;
    createdUserId = verifyData.user.id;
  });

  test('3. Duplicate signup email rejected & existing user logs in with Email OTP without duplicates', async () => {
    resetEmailOtpStateForTests();

    const dupRes = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, mode: 'signup', fullName: 'Duplicate Attempt' })
    });
    assert.equal(dupRes.status, 409);

    const loginSend = await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, mode: 'login' })
    });
    assert.equal(loginSend.status, 200);
    const otp = issuedEmailOtps.get(testEmail).otp;

    const loginVerify = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, otp, mode: 'login' })
    });
    assert.equal(loginVerify.status, 200);
    const data = await loginVerify.json();
    assert.equal(data.user.id, createdUserId);
    assert.equal(data.isNewUser, false);
    userToken = data.token;
    sessionCookie = (loginVerify.headers.get('set-cookie') || '').split(';')[0];
  });

  test('4. Expired OTP & Max Incorrect Verification Attempts are blocked', async () => {
    resetEmailOtpStateForTests();
    const expEmail = 'expired.user@example.com';

    await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: expEmail, mode: 'signup', fullName: 'Exp User' })
    });
    const rec = issuedEmailOtps.get(expEmail);
    rec.expired = true;

    const expRes = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: expEmail, otp: rec.otp, mode: 'signup', fullName: 'Exp User' })
    });
    assert.equal(expRes.status, 401);
    assert.equal((await expRes.json()).code, 'OTP_EXPIRED');

    // Test 5 wrong attempts lockout
    resetEmailOtpStateForTests();
    const lockEmail = 'lock.user@example.com';
    await fetch(`${baseUrl}/api/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail, mode: 'signup', fullName: 'Lock User' })
    });
    const realOtp = issuedEmailOtps.get(lockEmail).otp;
    const wrong = realOtp === '999999' ? '888888' : '999999';
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: lockEmail, otp: wrong, mode: 'signup', fullName: 'Lock User' })
      });
      assert.equal(r.status, 401);
    }
    const locked = await fetch(`${baseUrl}/api/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail, otp: realOtp, mode: 'signup', fullName: 'Lock User' })
    });
    assert.equal(locked.status, 429);
  });

  test('5. Protected routes, Cookie session, Profile update, Saved Address, Logout & Admin compatibility work', async () => {
    assert.equal((await fetch(`${baseUrl}/api/auth/me`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/auth/addresses`)).status, 401);

    const meCookie = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: sessionCookie } });
    assert.equal(meCookie.status, 200);
    assert.equal((await meCookie.json()).user.id, createdUserId);

    const upd = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ fullName: 'Riya S. Kulkarni', phone: '+91 9823012345', role: 'admin' })
    });
    assert.equal(upd.status, 200);
    const updJson = await upd.json();
    assert.equal(updJson.user.fullName, 'Riya S. Kulkarni');
    assert.equal(updJson.user.role, 'customer');

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(logoutRes.status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${userToken}` } })).status, 401);

    const adminRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD })
    });
    assert.equal(adminRes.status, 200);
    assert.equal((await adminRes.json()).user.role, 'admin');
  });

  test('6. Confirmation / Magic Link callback endpoint signs in verified user cleanly and rejects bad tokens', async () => {
    const missing = await fetch(`${baseUrl}/api/auth/email-otp/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(missing.status, 400);

    const invalid = await fetch(`${baseUrl}/api/auth/email-otp/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'bad_token' })
    });
    assert.equal(invalid.status, 401);

    const valid = await fetch(`${baseUrl}/api/auth/email-otp/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'valid_sb_access', type: 'signup' })
    });
    assert.equal(valid.status, 200);
    const validJson = await valid.json();
    assert.equal(validJson.success, true);
    assert.equal(validJson.user.email, testEmail);
    assert.ok(validJson.token);
    assert.ok(valid.headers.get('set-cookie')?.includes('vb_session='));
  });
});
