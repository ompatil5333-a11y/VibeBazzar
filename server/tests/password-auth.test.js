import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import {
  setSupabaseAuthHandlersForTests,
  resetAuthRateLimitsForTests
} from '../src/services/supabaseAuthService.js';
import {
  setProfileStorageHandlersForTests,
  parseAndValidateProfileImageData,
  MAX_AVATAR_BYTES
} from '../src/services/profileStorageService.js';
import { resetAuthFallbackForTests } from '../src/controllers/authController.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_password_auth_suite';
process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'phase1admin';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase1admin@vibebazzar.com';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase1SecureAdmin#99';

let server;
let baseUrl;
const testEmail = `neha.patil.${Date.now()}.${crypto.randomInt(100, 999)}@example.com`;
const supabaseMockStore = new Map(); // email -> { id, fullName, password, confirmed }
const mockUploadedStorage = new Map(); // objectPath -> { mimeType, bytes }

before(async () => {
  setSupabaseAuthHandlersForTests({
    signUp: async ({ fullName, email, password }) => {
      if (supabaseMockStore.has(email)) {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_EMAIL',
          message: 'An account with this email address already exists. Please log in instead.'
        };
      }
      const id = crypto.randomUUID();
      const userObj = { id, email, password, fullName, confirmed: true };
      supabaseMockStore.set(email, userObj);
      return {
        ok: true,
        requiresEmailConfirmation: false,
        supabaseSession: { access_token: `sb_sess_${id}` },
        supabaseUser: {
          id,
          email,
          email_confirmed_at: new Date().toISOString(),
          user_metadata: { full_name: fullName }
        }
      };
    },
    signIn: async ({ email, password }) => {
      const record = supabaseMockStore.get(email);
      if (!record || record.password !== password) {
        return {
          ok: false,
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email address or password. Please check your credentials and try again.'
        };
      }
      if (record.confirmed === false) {
        return {
          ok: false,
          status: 403,
          code: 'EMAIL_NOT_CONFIRMED',
          message:
            'Your email address is not confirmed yet. Click the verification link sent to your inbox, or click "Resend Verification Email" below.'
        };
      }
      return {
        ok: true,
        supabaseSession: { access_token: `sb_sess_${record.id}` },
        supabaseUser: {
          id: record.id,
          email,
          email_confirmed_at: new Date().toISOString(),
          user_metadata: { full_name: record.fullName }
        }
      };
    },
    resendConfirmation: async ({ email }) => ({ ok: true, email }),
    forgotPassword: async ({ email }) => ({ ok: true, email }),
    getProviders: async () => ({ email: true, google: false }),
    changePassword: async ({ email, currentPassword, newPassword }) => {
      const record = supabaseMockStore.get(email);
      if (!record || record.password !== currentPassword) {
        return { ok: false, status: 401, code: 'INVALID_CURRENT_PASSWORD', message: 'Your current password is incorrect.' };
      }
      record.password = newPassword;
      return { ok: true, supabaseUser: { id: record.id, email } };
    },
    deleteUser: async ({ email }) => {
      if (email) supabaseMockStore.delete(email);
      return { ok: true };
    },
    resetPassword: async ({ accessToken, newPassword }) => {
      if (accessToken !== 'valid_recovery_token') {
        return { ok: false, status: 401, code: 'INVALID_LINK_SESSION', message: 'Recovery link expired.' };
      }
      const record = supabaseMockStore.get(testEmail);
      if (record) record.password = newPassword;
      return {
        ok: true,
        supabaseUser: { id: record?.id || crypto.randomUUID(), email: testEmail }
      };
    },
    verifyCallback: async ({ accessToken }) => {
      if (accessToken !== 'valid_signup_cb') {
        return { ok: false, status: 401, code: 'INVALID_LINK_SESSION', message: 'Verification link expired.' };
      }
      const record = supabaseMockStore.get(testEmail);
      return {
        ok: true,
        supabaseUser: {
          id: record?.id || crypto.randomUUID(),
          email: testEmail,
          user_metadata: { full_name: record?.fullName || 'Neha Patil' }
        }
      };
    }
  });

  resetAuthRateLimitsForTests();
  resetAuthFallbackForTests();
  mockUploadedStorage.clear();

  setProfileStorageHandlersForTests({
    upload: async ({ folder, objectPath, buffer, mimeType, previousUrl }) => {
      if (previousUrl && previousUrl.includes(`/profile-images/${folder}/`)) {
        const prevPath = previousUrl.split('/profile-images/')[1];
        mockUploadedStorage.delete(prevPath);
      }
      mockUploadedStorage.set(objectPath, { mimeType, bytes: buffer.length });
      return {
        ok: true,
        url: `https://mock-supabase.local/storage/v1/object/public/profile-images/${objectPath}`,
        objectPath
      };
    },
    remove: async ({ folder, currentUrl }) => {
      if (currentUrl && currentUrl.includes(`/profile-images/${folder}/`)) {
        const objPath = currentUrl.split('/profile-images/')[1];
        mockUploadedStorage.delete(objPath);
      }
      return { ok: true };
    }
  });

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  setSupabaseAuthHandlersForTests(null);
  setProfileStorageHandlersForTests(null);
  mockUploadedStorage.clear();
  try {
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
  } catch {}
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('VibeBazzar Supabase Email & Password Authentication Suite', () => {
  let activeToken = '';
  let createdUserId = null;

  test('1. Legacy OTP endpoints are completely disabled & signup validates inputs cleanly', async () => {
    const oldOtp1 = await fetch(`${baseUrl}/api/auth/email-otp/send`, { method: 'POST' });
    const oldOtp2 = await fetch(`${baseUrl}/api/auth/otp/send`, { method: 'POST' });
    assert.equal(oldOtp1.status, 404);
    assert.equal(oldOtp2.status, 404);

    const shortName = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'A', email: testEmail, password: 'Password123', confirmPassword: 'Password123' })
    });
    assert.equal(shortName.status, 400);

    const badEmail = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Neha Patil', email: 'not-email', password: 'Password123', confirmPassword: 'Password123' })
    });
    assert.equal(badEmail.status, 400);

    const mismatchPwd = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Neha Patil', email: testEmail, password: 'Password123', confirmPassword: 'OtherPassword' })
    });
    assert.equal(mismatchPwd.status, 400);

    const adminSignup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Admin Try', email: process.env.ADMIN_EMAIL, password: 'Password123', confirmPassword: 'Password123' })
    });
    assert.equal(adminSignup.status, 403);
  });

  test('2. Signup creates user profile & prevents duplicate registration cleanly', async () => {
    const res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Neha Patil',
        email: testEmail,
        password: 'VibePassword#2026',
        confirmPassword: 'VibePassword#2026'
      })
    });
    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.user.email, testEmail);
    assert.equal(json.user.fullName, 'Neha Patil');
    assert.equal(json.user.role, 'customer');
    assert.ok(json.token);
    activeToken = json.token;
    createdUserId = json.user.id;

    // Duplicate registration rejected
    const dup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Duplicate User',
        email: testEmail,
        password: 'VibePassword#2026',
        confirmPassword: 'VibePassword#2026'
      })
    });
    assert.equal(dup.status, 409);
  });

  test('3. Sign in rejects wrong password, honors Remember Me cookie persistence & authenticates valid users', async () => {
    const bad = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'WrongPassword!' })
    });
    assert.equal(bad.status, 401);

    // Remember Me = false -> session cookie without Max-Age/Expires
    const sessionLogin = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'VibePassword#2026', rememberMe: false })
    });
    assert.equal(sessionLogin.status, 200);
    const sCookie = sessionLogin.headers.get('set-cookie') || '';
    assert.ok(sCookie.includes('vb_session='));
    assert.equal(/max-age=/i.test(sCookie), false, 'Session cookie should omit Max-Age when Remember Me is unchecked');

    // Remember Me = true -> persistent 30d cookie
    const persistLogin = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'VibePassword#2026', rememberMe: true })
    });
    assert.equal(persistLogin.status, 200);
    const pJson = await persistLogin.json();
    assert.equal(pJson.user.id, createdUserId);
    const pCookie = persistLogin.headers.get('set-cookie') || '';
    assert.match(pCookie, /max-age=/i);
    activeToken = pJson.token;
  });

  test('4. Forgot password & Reset password flows work cleanly and reject mismatched/expired requests', async () => {
    const forgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail })
    });
    assert.equal(forgot.status, 200);

    const badReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'expired', password: 'NewPassword#99', confirmPassword: 'NewPassword#99' })
    });
    assert.equal(badReset.status, 401);

    const goodReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'valid_recovery_token', password: 'NewPassword#99', confirmPassword: 'NewPassword#99' })
    });
    assert.equal(goodReset.status, 200);

    const reloginNewPwd = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'NewPassword#99', rememberMe: true })
    });
    assert.equal(reloginNewPwd.status, 200);
    activeToken = (await reloginNewPwd.json()).token;
  });

  test('5. Protected routes, Confirmation callback, Logout revocation & Admin login compatibility work', async () => {
    assert.equal((await fetch(`${baseUrl}/api/auth/me`)).status, 401);
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${activeToken}` }
    });
    assert.equal(me.status, 200);

    const cb = await fetch(`${baseUrl}/api/auth/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'valid_signup_cb', type: 'signup' })
    });
    assert.equal(cb.status, 200);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeToken}` }
    });
    assert.equal(logoutRes.status, 200);

    assert.equal(
      (await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${activeToken}` } })).status,
      401
    );

    const adminRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD })
    });
    assert.equal(adminRes.status, 200);
    assert.equal((await adminRes.json()).user.role, 'admin');
  });

  test('6. Unconfirmed user returns 403 EMAIL_NOT_CONFIRMED and resend-confirmation succeeds', async () => {
    const unconfirmedEmail = 'unconfirmed.shopper@example.com';
    supabaseMockStore.set(unconfirmedEmail, {
      id: crypto.randomUUID(),
      email: unconfirmedEmail,
      password: 'VibePassword#2026',
      fullName: 'Unconfirmed Shopper',
      confirmed: false
    });

    const denied = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: unconfirmedEmail, password: 'VibePassword#2026' })
    });
    assert.equal(denied.status, 403);
    const deniedJson = await denied.json();
    assert.equal(deniedJson.code, 'EMAIL_NOT_CONFIRMED');

    const badResend = await fetch(`${baseUrl}/api/auth/resend-confirmation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' })
    });
    assert.equal(badResend.status, 400);

    const resendOk = await fetch(`${baseUrl}/api/auth/resend-confirmation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: unconfirmedEmail })
    });
    assert.equal(resendOk.status, 200);
    const resendJson = await resendOk.json();
    assert.equal(resendJson.success, true);
  });

  test('7. Account Dashboard: Providers, Preferences, Address Edit/Default, Wishlist Sync, Change Password & Delete Account', async () => {
    const provRes = await fetch(`${baseUrl}/api/auth/providers`);
    assert.equal(provRes.status, 200);
    const provJson = await provRes.json();
    assert.equal(provJson.providers.email, true);

    // Fresh sign in for session token
    const freshEmail = `acct_${Date.now()}@example.com`;
    const suRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Asha Deshmukh',
        email: freshEmail,
        password: 'InitialPass#123',
        confirmPassword: 'InitialPass#123'
      })
    });
    assert.equal(suRes.status, 201);
    const { token: tok } = await suRes.json();

    // Update profile & communication preferences
    const prefRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        fullName: 'Asha D.',
        phone: '9876543210',
        preferences: { orderUpdates: true, promoEmails: false, priceAlerts: true }
      })
    });
    assert.equal(prefRes.status, 200);
    const prefJson = await prefRes.json();
    assert.equal(prefJson.user.fullName, 'Asha D.');

    // Add, Edit & Set Default Address
    const addAddr = await fetch(`${baseUrl}/api/auth/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        label: 'Home',
        fullName: 'Asha D.',
        phone: '9876543210',
        addressLine1: '101 Ring Road',
        city: 'Jalgaon',
        state: 'Maharashtra',
        pincode: '425001',
        isDefault: true
      })
    });
    assert.equal(addAddr.status, 201);
    const addrId = (await addAddr.json()).data.id;

    const editAddr = await fetch(`${baseUrl}/api/auth/addresses/${addrId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        label: 'Office',
        fullName: 'Asha D.',
        phone: '9876543210',
        addressLine1: '202 Station Road',
        city: 'Jalgaon',
        state: 'Maharashtra',
        pincode: '425001'
      })
    });
    assert.equal(editAddr.status, 200);
    assert.equal((await editAddr.json()).data.label, 'Office');

    const defAddr = await fetch(`${baseUrl}/api/auth/addresses/${addrId}/default`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(defAddr.status, 200);
    assert.equal((await defAddr.json()).data.isDefault, true);

    // Sync & hydrate Wishlist
    const wlSync = await fetch(`${baseUrl}/api/auth/wishlist/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ items: [{ id: 1 }, { id: 2 }] })
    });
    assert.equal(wlSync.status, 200);
    assert.equal((await wlSync.json()).data.length, 2);

    const wlDel = await fetch(`${baseUrl}/api/auth/wishlist/1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(wlDel.status, 200);
    assert.equal((await (await fetch(`${baseUrl}/api/auth/wishlist`, {
      headers: { Authorization: `Bearer ${tok}` }
    })).json()).data.length, 1);

    // Change Password (reject wrong current, approve valid current)
    const badPwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ currentPassword: 'Wrong', newPassword: 'UpdatedPass#99', confirmPassword: 'UpdatedPass#99' })
    });
    assert.equal(badPwd.status, 401);

    const okPwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ currentPassword: 'InitialPass#123', newPassword: 'UpdatedPass#99', confirmPassword: 'UpdatedPass#99' })
    });
    assert.equal(okPwd.status, 200);

    // Delete Account requires exact DELETE confirmation
    const badDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ confirmText: 'no' })
    });
    assert.equal(badDel.status, 400);

    const okDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ confirmText: 'DELETE' })
    });
    assert.equal(okDel.status, 200);
  });

  test('11. Profile Photo upload validates MIME/size, uploads, replaces, preserves across profile edits, and removes cleanly', async () => {
    const email = `avatar.user.${Date.now()}@example.com`;
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Rohan Joshi',
        email,
        password: 'AvatarPass#123',
        confirmPassword: 'AvatarPass#123'
      })
    });
    assert.equal(signup.status, 201);
    const tok = (await signup.json()).token;

    // 1. Reject unsupported SVG / invalid magic bytes & oversize (> 5 MB)
    const badMime = await fetch(`${baseUrl}/api/auth/profile-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ imageData: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' })
    });
    assert.equal(badMime.status, 400);

    const fakePngHeader = Buffer.from('not_really_a_png_file', 'utf8').toString('base64');
    const badMagic = await fetch(`${baseUrl}/api/auth/profile-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ imageData: `data:image/png;base64,${fakePngHeader}` })
    });
    assert.equal(badMagic.status, 400);

    const hugeBuf = Buffer.alloc(MAX_AVATAR_BYTES + 128, 0);
    hugeBuf[0] = 0x89; hugeBuf[1] = 0x50; hugeBuf[2] = 0x4e; hugeBuf[3] = 0x47;
    const hugeCheck = parseAndValidateProfileImageData(`data:image/png;base64,${hugeBuf.toString('base64')}`);
    assert.equal(hugeCheck.valid, false);
    assert.match(hugeCheck.message, /5 MB/i);

    // 2. Upload valid 1x1 PNG
    const validPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const uploadRes = await fetch(`${baseUrl}/api/auth/profile-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ imageData: `data:image/png;base64,${validPngBase64}` })
    });
    assert.equal(uploadRes.status, 200);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.success, true);
    assert.match(uploadJson.profileImage, /\/profile-images\/.+\.png$/);
    assert.equal(mockUploadedStorage.size, 1);

    // 3. Updating Full Name without specifying profileImage preserves uploaded photo
    const renameRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ fullName: 'Rohan Kulkarni' })
    });
    assert.equal(renameRes.status, 200);
    const renameJson = await renameRes.json();
    assert.equal(renameJson.user.fullName, 'Rohan Kulkarni');
    assert.equal(renameJson.user.profileImage, uploadJson.profileImage);

    // 4. Replace photo with valid WEBP magic bytes (previous object removed from storage)
    const webpBuf = Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 ', 'latin1');
    const replaceRes = await fetch(`${baseUrl}/api/auth/profile-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ imageData: `data:image/webp;base64,${webpBuf.toString('base64')}` })
    });
    assert.equal(replaceRes.status, 200);
    const replaceJson = await replaceRes.json();
    assert.match(replaceJson.profileImage, /\/profile-images\/.+\.webp$/);
    assert.notEqual(replaceJson.profileImage, uploadJson.profileImage);
    assert.equal(mockUploadedStorage.size, 1);

    // 5. GET /api/auth/me returns persistent profile photo
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.profileImage, replaceJson.profileImage);

    // 6. Remove photo clears storage object & resets profileImage to ''
    const delRes = await fetch(`${baseUrl}/api/auth/profile-photo`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.profileImage, '');
    assert.equal(delJson.user.profileImage, '');
    assert.equal(mockUploadedStorage.size, 0);

    const meAfterDel = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(meAfterDel.status, 200);
    assert.equal((await meAfterDel.json()).user.profileImage, '');
  });
});
