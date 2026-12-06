import crypto from 'crypto';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import { getJwtSecret } from '../middlewares/authMiddleware.js';
import { isDbConnectionError } from './catalogService.js';

export const OTP_EXPIRY_SECONDS = 300; // 5 minutes
export const OTP_COOLDOWN_SECONDS = 45; // 45s resend cooldown
export const OTP_MAX_ATTEMPTS = 5;

const RATE_WINDOW_MS = 15 * 60 * 1000;
const rateBuckets = new Map();
const fallbackOtpStore = new Map(); // phone -> record when PostgreSQL is offline

let testTransport = null;

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

/**
 * Automated test transport hook (strictly restricted to test runtime).
 */
export const setOtpTransportForTests = (fn) => {
  if (!isTestRuntime()) {
    throw new Error('Test OTP transport may only be set during test execution.');
  }
  testTransport = typeof fn === 'function' ? fn : null;
};

export const resetOtpStateForTests = () => {
  if (!isTestRuntime()) return;
  rateBuckets.clear();
  fallbackOtpStore.clear();
};

/**
 * Validates and normalizes Indian +91 mobile numbers to canonical E.164 format (+91XXXXXXXXXX).
 */
export const validateAndNormalizeIndianMobile = (rawPhone) => {
  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') {
    return { valid: false, message: 'Mobile number is required.' };
  }
  const compact = String(rawPhone).replace(/[\s\-().]/g, '');
  const match = compact.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  if (!match) {
    return {
      valid: false,
      message: 'Please enter a valid 10-digit Indian mobile number starting with 6-9.'
    };
  }
  const national = match[1];
  const phone = `+91${national}`;
  const masked = `+91 ••••••${national.slice(-4)}`;
  return { valid: true, phone, national, masked };
};

const getOtpPepper = () => {
  if (process.env.OTP_PEPPER && process.env.OTP_PEPPER.trim()) {
    return process.env.OTP_PEPPER.trim();
  }
  return `vb_otp_pepper_${getJwtSecret()}`;
};

/**
 * Computes non-reversible HMAC-SHA256 hash of OTP bound to phone number.
 */
export const hashOtpCode = (phone, otp) => {
  return crypto
    .createHmac('sha256', getOtpPepper())
    .update(`${phone}:${otp}`)
    .digest('hex');
};

export const verifyOtpHashConstantTime = (phone, candidateOtp, expectedHash) => {
  if (!expectedHash || typeof candidateOtp !== 'string') return false;
  const candidateHash = hashOtpCode(phone, candidateOtp);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(String(expectedHash), 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
};

/**
 * Sliding-window in-memory rate limiter for OTP endpoints.
 */
export const checkOtpRateLimit = (bucketKey, maxHits, windowMs = RATE_WINDOW_MS) => {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxHits) {
    const oldest = timestamps[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfter };
  }

  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return { allowed: true, retryAfter: 0 };
};

/**
 * Determines active SMS OTP provider configuration.
 */
export const resolveOtpProvider = () => {
  if (isTestRuntime() && testTransport) {
    return { provider: 'test_transport', configured: true };
  }

  const explicit = (process.env.OTP_PROVIDER || '').trim().toLowerCase();

  if (explicit === 'twilio' || (!explicit && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN)) {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
    const fromNum = process.env.TWILIO_FROM_NUMBER?.trim();
    if (sid && token && verifySid) {
      return { provider: 'twilio_verify', configured: true, sid, token, verifySid };
    }
    if (sid && token && fromNum) {
      return { provider: 'twilio_sms', configured: true, sid, token, fromNum };
    }
    return {
      provider: 'twilio',
      configured: false,
      message: 'Twilio OTP selected, but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID or TWILIO_FROM_NUMBER are incomplete.'
    };
  }

  if (explicit === 'msg91' || (!explicit && process.env.MSG91_AUTH_KEY)) {
    const authKey = process.env.MSG91_AUTH_KEY?.trim();
    const templateId = process.env.MSG91_TEMPLATE_ID?.trim();
    if (authKey && templateId) {
      return { provider: 'msg91', configured: true, authKey, templateId };
    }
    return {
      provider: 'msg91',
      configured: false,
      message: 'MSG91 OTP selected, but MSG91_AUTH_KEY and MSG91_TEMPLATE_ID must both be configured.'
    };
  }

  if (
    explicit === 'supabase' ||
    String(process.env.SUPABASE_PHONE_AUTH_ENABLED || '').toLowerCase() === 'true'
  ) {
    const supabase = getSupabaseClient();
    if (supabase) {
      return { provider: 'supabase', configured: true, client: supabase };
    }
    return {
      provider: 'supabase',
      configured: false,
      message: 'Supabase Phone Auth selected, but SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured.'
    };
  }

  return {
    provider: 'unconfigured',
    configured: false,
    message:
      'Real SMS OTP provider is not yet configured. Set OTP_PROVIDER=supabase (with Supabase Phone Auth enabled), OTP_PROVIDER=twilio, or OTP_PROVIDER=msg91 in server environment variables.'
  };
};

const getLatestOtpRecord = async (phone) => {
  try {
    const res = await pool.query(
      `SELECT * FROM otp_verifications
       WHERE phone = $1 AND verified_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [phone]
    );
    return res.rows[0] || null;
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    const mem = fallbackOtpStore.get(phone);
    return mem && !mem.verified_at ? mem : null;
  }
};

const saveOtpRecord = async ({ phone, otpHash, purpose, provider, expiresAt, cooldownUntil, resendCount }) => {
  try {
    await pool.query(
      `INSERT INTO otp_verifications (phone, otp_hash, purpose, provider, attempts, max_attempts, resend_count, expires_at, cooldown_until)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)`,
      [phone, otpHash, purpose, provider, OTP_MAX_ATTEMPTS, resendCount, expiresAt, cooldownUntil]
    );
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    fallbackOtpStore.set(phone, {
      id: Date.now(),
      phone,
      otp_hash: otpHash,
      purpose,
      provider,
      attempts: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      resend_count: resendCount,
      expires_at: expiresAt,
      cooldown_until: cooldownUntil,
      verified_at: null
    });
  }
};

const incrementOtpAttempts = async (record) => {
  const nextAttempts = (record.attempts || 0) + 1;
  try {
    await pool.query(
      'UPDATE otp_verifications SET attempts = $1 WHERE id = $2',
      [nextAttempts, record.id]
    );
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    const mem = fallbackOtpStore.get(record.phone);
    if (mem && mem.id === record.id) mem.attempts = nextAttempts;
  }
  return nextAttempts;
};

const markOtpVerified = async (record) => {
  try {
    await pool.query(
      'UPDATE otp_verifications SET verified_at = CURRENT_TIMESTAMP WHERE id = $1',
      [record.id]
    );
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    const mem = fallbackOtpStore.get(record.phone);
    if (mem && mem.id === record.id) mem.verified_at = new Date();
  }
};

/**
 * Generates & dispatches a real OTP via configured provider (never hardcoded).
 */
export const dispatchMobileOtp = async ({ phone, purpose = 'login', testOptions = {} }) => {
  const latest = await getLatestOtpRecord(phone);
  const now = new Date();

  if (latest && latest.cooldown_until && new Date(latest.cooldown_until) > now) {
    const waitSecs = Math.max(1, Math.ceil((new Date(latest.cooldown_until).getTime() - now.getTime()) / 1000));
    return {
      ok: false,
      status: 429,
      retryAfter: waitSecs,
      message: `Please wait ${waitSecs} seconds before requesting another OTP.`
    };
  }

  const resolved = resolveOtpProvider();
  if (!resolved.configured) {
    return {
      ok: false,
      status: 503,
      code: 'OTP_PROVIDER_UNCONFIGURED',
      message: resolved.message
    };
  }

  const expirySec = Number(testOptions.expiresInSeconds) > 0 ? Number(testOptions.expiresInSeconds) : OTP_EXPIRY_SECONDS;
  const expiresAt = new Date(now.getTime() + expirySec * 1000);
  const cooldownUntil = new Date(now.getTime() + OTP_COOLDOWN_SECONDS * 1000);
  const resendCount = latest ? (latest.resend_count || 0) + 1 : 1;

  // 1. Supabase Auth Phone OTP
  if (resolved.provider === 'supabase') {
    const { error } = await resolved.client.auth.signInWithOtp({ phone });
    if (error) {
      return {
        ok: false,
        status: error.status || 400,
        message: `Supabase SMS OTP error: ${error.message}`
      };
    }
    await saveOtpRecord({
      phone,
      otpHash: 'SUPABASE_MANAGED',
      purpose,
      provider: 'supabase',
      expiresAt,
      cooldownUntil,
      resendCount
    });
    return {
      ok: true,
      provider: 'supabase',
      expiresInSeconds: expirySec,
      resendCooldownSeconds: OTP_COOLDOWN_SECONDS
    };
  }

  // 2. Twilio Verify API (Twilio generates & validates code via Verify service)
  if (resolved.provider === 'twilio_verify') {
    const authHeader = `Basic ${Buffer.from(`${resolved.sid}:${resolved.token}`).toString('base64')}`;
    const body = new URLSearchParams({ To: phone, Channel: 'sms' });
    const twRes = await fetch(
      `https://verify.twilio.com/v2/Services/${resolved.verifySid}/Verifications`,
      {
        method: 'POST',
        headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      }
    );
    const twData = await twRes.json().catch(() => ({}));
    if (!twRes.ok) {
      return {
        ok: false,
        status: twRes.status >= 400 && twRes.status < 500 ? 400 : 502,
        message: twData.message || 'Failed to dispatch SMS via Twilio Verify.'
      };
    }
    await saveOtpRecord({
      phone,
      otpHash: 'TWILIO_VERIFY_MANAGED',
      purpose,
      provider: 'twilio_verify',
      expiresAt,
      cooldownUntil,
      resendCount
    });
    return {
      ok: true,
      provider: 'twilio_verify',
      expiresInSeconds: expirySec,
      resendCooldownSeconds: OTP_COOLDOWN_SECONDS
    };
  }

  // 3. CSPRNG 6-digit OTP + HMAC-SHA256 Hash for Twilio Programmable SMS / MSG91 / Test Carrier
  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtpCode(phone, otp);

  if (resolved.provider === 'twilio_sms') {
    const authHeader = `Basic ${Buffer.from(`${resolved.sid}:${resolved.token}`).toString('base64')}`;
    const body = new URLSearchParams({
      To: phone,
      From: resolved.fromNum,
      Body: `Your VibeBazzar verification code is ${otp}. Valid for 5 minutes. Do not share this OTP with anyone.`
    });
    const twRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${resolved.sid}/Messages.json`,
      {
        method: 'POST',
        headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      }
    );
    const twData = await twRes.json().catch(() => ({}));
    if (!twRes.ok) {
      return {
        ok: false,
        status: 502,
        message: twData.message || 'Failed to send SMS via Twilio.'
      };
    }
  } else if (resolved.provider === 'msg91') {
    const national = phone.replace(/^\+/, '');
    const msgRes = await fetch(
      `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(resolved.templateId)}&mobile=${encodeURIComponent(national)}&otp=${encodeURIComponent(otp)}`,
      {
        method: 'POST',
        headers: { authkey: resolved.authKey, 'Content-Type': 'application/json' }
      }
    );
    const msgData = await msgRes.json().catch(() => ({}));
    if (!msgRes.ok || msgData.type === 'error') {
      return {
        ok: false,
        status: 502,
        message: msgData.message || 'Failed to send OTP SMS via MSG91.'
      };
    }
  } else if (resolved.provider === 'test_transport' && testTransport) {
    await testTransport({ phone, otp, purpose, expiresAt });
  }

  await saveOtpRecord({
    phone,
    otpHash,
    purpose,
    provider: resolved.provider,
    expiresAt,
    cooldownUntil,
    resendCount
  });

  return {
    ok: true,
    provider: resolved.provider,
    expiresInSeconds: expirySec,
    resendCooldownSeconds: OTP_COOLDOWN_SECONDS
  };
};

/**
 * Verifies submitted 6-digit OTP against provider or hashed DB record with attempt limit & expiry enforcement.
 */
export const verifyMobileOtpCode = async ({ phone, otp }) => {
  const cleanOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, message: 'Please enter a valid 6-digit numeric OTP.' };
  }

  const latest = await getLatestOtpRecord(phone);
  if (!latest) {
    return {
      ok: false,
      status: 400,
      message: 'No active OTP found for this number. Please request a new OTP.'
    };
  }

  if (new Date(latest.expires_at) <= new Date()) {
    return {
      ok: false,
      status: 401,
      code: 'OTP_EXPIRED',
      message: 'This OTP has expired. Please request a new OTP.'
    };
  }

  const maxAttempts = latest.max_attempts || OTP_MAX_ATTEMPTS;
  if ((latest.attempts || 0) >= maxAttempts) {
    return {
      ok: false,
      status: 429,
      code: 'OTP_MAX_ATTEMPTS',
      message: 'Maximum OTP verification attempts reached. Please wait for cooldown and request a new OTP.'
    };
  }

  // Provider-managed verification (Supabase / Twilio Verify)
  if (latest.provider === 'supabase') {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, status: 503, message: 'Supabase Auth client unavailable.' };
    }
    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token: cleanOtp,
      type: 'sms'
    });
    if (error || !data?.user) {
      const nextAttempts = await incrementOtpAttempts(latest);
      const remaining = Math.max(0, maxAttempts - nextAttempts);
      return {
        ok: false,
        status: 401,
        message: remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
          : 'Maximum OTP verification attempts exceeded. Please request a new OTP.'
      };
    }
    await markOtpVerified(latest);
    return { ok: true, provider: 'supabase' };
  }

  if (latest.provider === 'twilio_verify') {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    const verifySid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
    const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
    const body = new URLSearchParams({ To: phone, Code: cleanOtp });
    const twRes = await fetch(
      `https://verify.twilio.com/v2/Services/${verifySid}/VerificationCheck`,
      {
        method: 'POST',
        headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      }
    );
    const twData = await twRes.json().catch(() => ({}));
    if (!twRes.ok || twData.status !== 'approved') {
      const nextAttempts = await incrementOtpAttempts(latest);
      const remaining = Math.max(0, maxAttempts - nextAttempts);
      return {
        ok: false,
        status: 401,
        message: remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
          : 'Maximum OTP verification attempts exceeded. Please request a new OTP.'
      };
    }
    await markOtpVerified(latest);
    return { ok: true, provider: 'twilio_verify' };
  }

  // Custom hashed OTP verification (Twilio SMS / MSG91 / Test transport)
  const matches = verifyOtpHashConstantTime(phone, cleanOtp, latest.otp_hash);
  if (!matches) {
    const nextAttempts = await incrementOtpAttempts(latest);
    const remaining = Math.max(0, maxAttempts - nextAttempts);
    return {
      ok: false,
      status: 401,
      code: 'OTP_INVALID',
      message: remaining > 0
        ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
        : 'Maximum OTP verification attempts exceeded. Please request a new OTP.'
    };
  }

  await markOtpVerified(latest);
  return { ok: true, provider: latest.provider };
};

/**
 * Ensures new user/otp/address columns & tables exist on serverless cold start.
 */
let authSchemaSynced = false;
export const ensureAuthSchemaReady = async () => {
  if (authSchemaSynced) return;
  try {
    await pool.query(`
      ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
      ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_verified BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique ON users (phone) WHERE phone IS NOT NULL AND phone <> '';
      CREATE TABLE IF NOT EXISTS otp_verifications (
        id SERIAL PRIMARY KEY,
        phone VARCHAR(20) NOT NULL,
        otp_hash VARCHAR(128) NOT NULL,
        purpose VARCHAR(24) NOT NULL DEFAULT 'login',
        provider VARCHAR(32) NOT NULL DEFAULT 'custom',
        attempts INT DEFAULT 0,
        max_attempts INT DEFAULT 5,
        resend_count INT DEFAULT 1,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        cooldown_until TIMESTAMP WITH TIME ZONE NOT NULL,
        verified_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_otp_verifications_phone_created ON otp_verifications (phone, created_at DESC);
      CREATE TABLE IF NOT EXISTS user_addresses (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label VARCHAR(50) DEFAULT 'Home',
        full_name VARCHAR(255) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        address_line1 VARCHAR(500) NOT NULL,
        address_line2 VARCHAR(500) DEFAULT '',
        city VARCHAR(100) NOT NULL,
        state VARCHAR(100) DEFAULT 'Maharashtra',
        pincode VARCHAR(10) NOT NULL,
        is_default BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS revoked_tokens (
        jti VARCHAR(128) PRIMARY KEY,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        revoked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    authSchemaSynced = true;
  } catch (err) {
    if (!isDbConnectionError(err)) {
      console.warn('Auth schema notice:', err.message);
    }
  }
};
