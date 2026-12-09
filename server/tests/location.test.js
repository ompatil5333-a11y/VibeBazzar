import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetAuthFallbackForTests } from '../src/controllers/authController.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_location_suite';

let server;
let baseUrl;
const testEmail = `loc.tester.${Date.now()}.${crypto.randomInt(100, 999)}@vibebazzar.in`;

before(async () => {
  resetAuthFallbackForTests();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  try {
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
  } catch {}
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('VibeBazzar Google Maps Location, PIN Validation & Multi-Address Suite', () => {
  let userToken = '';
  let homeAddrId = null;
  let officeAddrId = null;

  test('1. PIN code validation approves real Indian PINs and rejects invalid ones', async () => {
    for (const badPin of ['000000', '12345', 'abcdef']) {
      const r = await fetch(`${baseUrl}/api/location/check-pincode/${badPin}`);
      assert.equal(r.status, 400);
      const j = await r.json();
      assert.equal(j.serviceable, false);
    }

    const jlg = await fetch(`${baseUrl}/api/location/check-pincode/425001`);
    assert.equal(jlg.status, 200);
    const jlgData = await jlg.json();
    assert.equal(jlgData.serviceable, true);
    assert.equal(jlgData.expressEligible, true);
    assert.equal(jlgData.codAvailable, true);
    assert.ok(jlgData.estimatedDeliveryText.includes('Express'));

    const blr = await fetch(`${baseUrl}/api/location/check-pincode/560001`);
    assert.equal(blr.status, 200);
    const blrData = await blr.json();
    assert.equal(blrData.serviceable, true);
    assert.equal(blrData.expressEligible, true);
  });

  test('2. Geocoding endpoint fails safely without leaking server keys when unconfigured', async () => {
    const prevKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
    delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    try {
      const r = await fetch(`${baseUrl}/api/location/geocode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: 18.5204, lng: 73.8567 })
      });
      assert.equal(r.status, 503);
      const j = await r.json();
      assert.equal(j.code, 'SERVER_GEOCODE_UNCONFIGURED');
    } finally {
      if (prevKey) process.env.GOOGLE_MAPS_SERVER_API_KEY = prevKey;
    }
  });

  test('3. Logged-in user can save Home, Office & Other addresses with Google Maps coords and switch default', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `locuser_${Date.now()}`,
        email: testEmail,
        password: 'Password123',
        fullName: 'Aarav Kulkarni'
      })
    });
    assert.equal(reg.status, 201);
    userToken = (await reg.json()).token;

    // Save Home address with lat/lng/area/formattedAddress
    const addHome = await fetch(`${baseUrl}/api/auth/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        label: 'Home',
        fullName: 'Aarav Kulkarni',
        phone: '9823012345',
        addressLine1: '14, Shastri Nagar',
        area: 'Kothrud',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411038',
        formattedAddress: '14, Shastri Nagar, Kothrud, Pune, Maharashtra 411038',
        latitude: 18.5074,
        longitude: 73.8077
      })
    });
    assert.equal(addHome.status, 201);
    const homeData = (await addHome.json()).data;
    homeAddrId = homeData.id;
    assert.equal(homeData.label, 'Home');
    assert.equal(homeData.area, 'Kothrud');
    assert.equal(homeData.latitude, 18.5074);
    assert.equal(homeData.isDefault, true);

    // Save Office address
    const addOffice = await fetch(`${baseUrl}/api/auth/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        label: 'Office',
        fullName: 'Aarav Kulkarni',
        addressLine1: 'Tower B, EON IT Park',
        area: 'Kharadi',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411014',
        latitude: 18.5515,
        longitude: 73.9519,
        isDefault: false
      })
    });
    assert.equal(addOffice.status, 201);
    const officeData = (await addOffice.json()).data;
    officeAddrId = officeData.id;
    assert.equal(officeData.label, 'Office');

    // Save Other address with invalid PIN rejected
    const badAddr = await fetch(`${baseUrl}/api/auth/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        label: 'Other',
        addressLine1: 'Test',
        city: 'Pune',
        pincode: '000000'
      })
    });
    assert.equal(badAddr.status, 400);

    // Switch default to Office
    const defRes = await fetch(`${baseUrl}/api/auth/addresses/${officeAddrId}/default`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(defRes.status, 200);
    assert.equal((await defRes.json()).data.isDefault, true);

    const listRes = await fetch(`${baseUrl}/api/auth/addresses`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()).data;
    assert.equal(listData.length, 2);

    // Delete Home address cleanly
    const delRes = await fetch(`${baseUrl}/api/auth/addresses/${homeAddrId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    assert.equal(delRes.status, 200);
  });
});
