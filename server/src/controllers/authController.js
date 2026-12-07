import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  getJwtSecret,
  SESSION_COOKIE_NAME,
  extractAuthToken,
  revokeTokenJti
} from '../middlewares/authMiddleware.js';
import { isDbConnectionError } from '../services/catalogService.js';
import {
  validateAndNormalizeEmail,
  checkOtpRateLimit,
  dispatchSupabaseEmailOtp,
  verifySupabaseEmailOtp,
  verifySupabaseLinkToken
} from '../services/otpService.js';

// In-memory fallback stores used ONLY when both PostgreSQL & Supabase REST are unreachable
let fallbackUsers = [];
let fallbackUserSeq = 1000;
let fallbackAddresses = {};
let fallbackAddrSeq = 5000;

export const resetAuthFallbackForTests = () => {
  if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) return;
  fallbackUsers = [];
  fallbackUserSeq = 1000;
  fallbackAddresses = {};
  fallbackAddrSeq = 5000;
};

const signAuthToken = (user) => {
  const role = (user.role || 'customer').toLowerCase();
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email || '',
      supabaseUid: user.supabaseUid || null,
      role,
      jti
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
};

const setSessionCookie = (res, token) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
};

const clearSessionCookie = (res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/'
  });
};

const formatUserPayload = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email || '',
  fullName: u.full_name ?? u.fullName ?? u.username,
  phone: u.phone || '',
  address: u.address || '',
  profileImage: u.profile_image ?? u.profileImage ?? u.avatar_url ?? '',
  emailVerified: Boolean(u.email_verified ?? u.emailVerified ?? true),
  supabaseUid: u.supabaseUid || u.supabase_uid || null,
  role: (u.role || 'customer').toLowerCase(),
  createdAt: u.created_at || u.createdAt || null,
  updatedAt: u.updated_at || u.updatedAt || null
});

const getClientIp = (req) => {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

const isAdminEmail = (email) => {
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(envAdminEmail && email && email.toLowerCase() === envAdminEmail);
};

const verifyEnvAdminCredentials = async (loginId, password) => {
  const envUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPasswordHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const envPassword = process.env.ADMIN_PASSWORD;

  if ((!envUsername && !envEmail) || (!envPasswordHash && !envPassword)) {
    return null;
  }

  const cleanId = loginId.trim().toLowerCase();
  const identifierMatches =
    (envUsername && cleanId === envUsername) ||
    (envEmail && cleanId === envEmail);

  if (!identifierMatches) return null;

  let passwordMatches = false;
  if (envPasswordHash) {
    passwordMatches = await bcrypt.compare(password, envPasswordHash);
  } else if (envPassword) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(envPassword, 'utf8');
    passwordMatches = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (!passwordMatches) return null;

  return {
    id: 0,
    username: envUsername || 'admin',
    email: envEmail || 'admin@vibebazzar.com',
    fullName: 'Vibe Bazzar Admin',
    phone: '',
    address: '',
    role: 'admin'
  };
};

/**
 * Helper: Look up user in PostgreSQL -> Supabase HTTPS REST (`public.users`) -> memory fallback.
 * Note: Supabase REST queries strictly select standard columns to avoid schema cache mismatches.
 */
const lookupUserByEmail = async (cleanEmail) => {
  try {
    const dbRes = await pool.query(
      'SELECT id, username, email, full_name, phone, address, created_at FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [cleanEmail]
    );
    return { source: 'pg', user: dbRes.rows[0] || null };
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    const { data, error } = await supabase
      .from('users')
      .select('id, username, email, full_name, phone, address, created_at')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();
    if (!error) {
      return { source: 'supabase_rest', user: data || null };
    }
  }

  const mem = fallbackUsers.find((u) => u.email && u.email.toLowerCase() === cleanEmail) || null;
  return { source: 'memory', user: mem };
};

/**
 * Automatically creates or updates customer user row in Supabase PostgreSQL (`public.users` + optional `public.profiles`)
 * after real Supabase Email OTP verification succeeds.
 */
const syncVerifiedCustomerProfile = async ({ email, fullName, supabaseUser }) => {
  const cleanEmail = email.trim().toLowerCase();
  const resolvedName =
    (fullName && fullName.trim().length >= 2 ? fullName.trim() : '') ||
    (supabaseUser?.user_metadata?.full_name ? String(supabaseUser.user_metadata.full_name).trim() : '') ||
    cleanEmail.split('@')[0];

  const supabaseUid = supabaseUser?.id || null;
  let userRow = null;
  let isNewUser = false;

  // 1. Try direct PostgreSQL pool first
  let pgAvailable = true;
  try {
    const existingRes = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [cleanEmail]
    );

    if (existingRes.rows.length > 0) {
      const existing = existingRes.rows[0];
      if ((existing.role || '').toLowerCase() === 'admin') {
        return { blockedAdmin: true };
      }
      const nextName =
        resolvedName && (!existing.full_name || existing.full_name === existing.username)
          ? resolvedName
          : existing.full_name;
      const updRes = await pool.query(
        'UPDATE users SET full_name = $1 WHERE id = $2 RETURNING id, username, email, full_name, phone, address, created_at',
        [nextName, existing.id]
      );
      userRow = updRes.rows[0];
    } else {
      isNewUser = true;
      const baseUsername = cleanEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'shopper';
      const uniqueUsername = `${baseUsername}_${crypto.randomBytes(2).toString('hex')}`;
      const randomPassHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 6);
      const insRes = await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, phone, address)
         VALUES ($1, $2, $3, $4, '', '')
         RETURNING id, username, email, full_name, phone, address, created_at`,
        [uniqueUsername, cleanEmail, randomPassHash, resolvedName]
      );
      userRow = insRes.rows[0];
    }
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    pgAvailable = false;
  }

  // 2. If PG TCP port 5432 is unreachable, use live Supabase HTTPS REST (`supabase.from('users')`)
  const supabase = getSupabaseClient();
  if (!pgAvailable && supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    const { data: existingSb } = await supabase
      .from('users')
      .select('id, username, email, full_name, phone, address, created_at')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (existingSb) {
      const nextName =
        resolvedName && (!existingSb.full_name || existingSb.full_name === existingSb.username)
          ? resolvedName
          : existingSb.full_name;
      const { data: updSb } = await supabase
        .from('users')
        .update({ full_name: nextName })
        .eq('id', existingSb.id)
        .select('id, username, email, full_name, phone, address, created_at')
        .single();
      userRow = updSb || existingSb;
    } else {
      isNewUser = true;
      const baseUsername = cleanEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'shopper';
      const uniqueUsername = `${baseUsername}_${crypto.randomBytes(2).toString('hex')}`;
      const randomPassHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 6);
      const { data: insSb, error: insErr } = await supabase
        .from('users')
        .insert({
          username: uniqueUsername,
          email: cleanEmail,
          password_hash: randomPassHash,
          full_name: resolvedName,
          phone: '',
          address: ''
        })
        .select('id, username, email, full_name, phone, address, created_at')
        .single();
      if (!insErr && insSb) {
        userRow = insSb;
      }
    }
  }

  // 3. Also maintain `public.profiles` row when table exists & sync metadata in Supabase Auth
  if (supabase && supabaseUid && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    const syncedFullName = userRow?.full_name || resolvedName;
    try {
      await supabase
        .from('profiles')
        .upsert(
          {
            id: supabaseUid,
            user_id: userRow?.id || null,
            full_name: syncedFullName,
            email: cleanEmail,
            email_verified: true,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'id' }
        );
    } catch {
      // Optional `profiles` table sync silently skipped if schema.sql not yet executed
    }

    if (
      syncedFullName &&
      String(supabaseUser?.user_metadata?.full_name || '').trim() !== syncedFullName
    ) {
      try {
        await supabase.auth.admin.updateUserById(supabaseUid, {
          user_metadata: {
            ...(supabaseUser?.user_metadata || {}),
            full_name: syncedFullName
          }
        });
      } catch {
        // Ignore admin metadata sync error on restricted environments
      }
    }
  }

  // 4. Offline memory fallback ONLY if neither PG nor Supabase REST saved the row
  if (!userRow) {
    let mem = fallbackUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (mem) {
      if ((mem.role || '').toLowerCase() === 'admin') {
        return { blockedAdmin: true };
      }
      if (resolvedName && (!mem.fullName || mem.fullName === mem.username)) {
        mem.fullName = resolvedName;
      }
      mem.updatedAt = new Date().toISOString();
      userRow = mem;
    } else {
      isNewUser = true;
      const baseUsername = cleanEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 30) || 'shopper';
      const id = fallbackUserSeq++;
      mem = {
        id,
        username: `${baseUsername}_${id}`,
        email: cleanEmail,
        passwordHash: null,
        fullName: resolvedName,
        phone: '',
        address: '',
        profileImage: '',
        emailVerified: true,
        supabaseUid,
        role: 'customer',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      fallbackUsers.push(mem);
      userRow = mem;
    }
  }

  const formatted = formatUserPayload({
    ...userRow,
    supabaseUid,
    avatar_url: supabaseUser?.user_metadata?.avatar_url || userRow.profile_image || '',
    email_verified: true,
    role: 'customer'
  });

  return { user: formatted, isNewUser };
};

// =========================================================================
// SUPABASE EMAIL OTP AUTHENTICATION ENDPOINTS
// =========================================================================

// POST /api/auth/email-otp/send
export const sendEmailOtp = async (req, res) => {
  try {
    const { email: rawEmail, mode = 'login', fullName = '' } = req.body || {};
    const authFlow = mode === 'signup' ? 'signup' : 'login';

    const ip = getClientIp(req);
    const ipLimit = checkOtpRateLimit(`email_otp_ip:${ip}`, 15);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many OTP requests. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }

    const cleanEmail = emailCheck.email;

    if (isAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Staff/Admin accounts must sign in through the Admin Studio portal.'
      });
    }

    if (authFlow === 'signup' && (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your Full Name (at least 2 characters).'
      });
    }

    const existingLookup = await lookupUserByEmail(cleanEmail);
    if (existingLookup.user && (existingLookup.user.role || '').toLowerCase() === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer OTP.'
      });
    }

    if (authFlow === 'signup' && existingLookup.user) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_EMAIL',
        message: 'An account with this email already exists. Please use Login instead.'
      });
    }

    const reqProto = String(req.headers?.['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const reqHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
    const originHeader = String(req.headers?.origin || '').trim();
    const derivedOrigin = originHeader || (reqHost ? `${reqProto}://${reqHost}` : '');
    const emailRedirectTo =
      derivedOrigin && /^https?:\/\//i.test(derivedOrigin)
        ? `${derivedOrigin.replace(/\/+$/, '')}/login`
        : '';

    const result = await dispatchSupabaseEmailOtp({
      email: cleanEmail,
      mode: authFlow,
      fullName:
        typeof fullName === 'string' && fullName.trim()
          ? fullName.trim().slice(0, 120)
          : String(existingLookup.user?.full_name || '').trim().slice(0, 120),
      allowCreateExistingUser: Boolean(existingLookup.user),
      emailRedirectTo
    });

    if (!result.ok) {
      return res.status(result.status || 400).json({
        success: false,
        code: result.code,
        retryAfter: result.retryAfter,
        retryAfterSeconds: result.retryAfter,
        message: result.message,
        error: result.message
      });
    }

    return res.json({
      success: true,
      message: `Verification OTP sent to ${emailCheck.maskedEmail}`,
      email: cleanEmail,
      maskedEmail: emailCheck.maskedEmail,
      provider: result.provider,
      resendCooldownSeconds: result.resendCooldownSeconds
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/email-otp/verify
export const verifyEmailOtp = async (req, res) => {
  try {
    const { email: rawEmail, otp, mode = 'login', fullName = '' } = req.body || {};

    const ip = getClientIp(req);
    const ipLimit = checkOtpRateLimit(`email_verify_ip:${ip}`, 25);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many verification attempts. Wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }

    const cleanEmail = emailCheck.email;
    if (isAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer OTP.'
      });
    }

    const verifyRes = await verifySupabaseEmailOtp({ email: cleanEmail, otp });
    if (!verifyRes.ok) {
      return res.status(verifyRes.status || 401).json({
        success: false,
        code: verifyRes.code,
        message: verifyRes.message,
        error: verifyRes.message
      });
    }

    const syncRes = await syncVerifiedCustomerProfile({
      email: cleanEmail,
      fullName: typeof fullName === 'string' ? fullName.trim().slice(0, 255) : '',
      supabaseUser: verifyRes.supabaseUser
    });

    if (syncRes.blockedAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer OTP.'
      });
    }

    const userPayload = syncRes.user;
    const token = signAuthToken(userPayload);
    setSessionCookie(res, token);

    return res.status(syncRes.isNewUser && mode === 'signup' ? 201 : 200).json({
      success: true,
      isNewUser: syncRes.isNewUser,
      message: syncRes.isNewUser
        ? 'Account created and email verified with Supabase!'
        : 'Welcome back to VibeBazzar!',
      token,
      user: userPayload
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/email-otp/callback (Handles Supabase Confirmation / Magic Link redirects)
export const completeEmailLinkAuth = async (req, res) => {
  try {
    const { accessToken = '', tokenHash = '', type = 'email' } = req.body || {};
    const linkRes = await verifySupabaseLinkToken({ accessToken, tokenHash, type });
    if (!linkRes.ok) {
      return res.status(linkRes.status || 401).json({
        success: false,
        code: linkRes.code,
        message: linkRes.message,
        error: linkRes.message
      });
    }

    const cleanEmail = String(linkRes.supabaseUser?.email || '').trim().toLowerCase();
    if (!cleanEmail || isAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer email link.'
      });
    }

    const syncRes = await syncVerifiedCustomerProfile({
      email: cleanEmail,
      fullName: String(linkRes.supabaseUser?.user_metadata?.full_name || '').trim(),
      supabaseUser: linkRes.supabaseUser
    });

    if (syncRes.blockedAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer email link.'
      });
    }

    const userPayload = syncRes.user;
    const token = signAuthToken(userPayload);
    setSessionCookie(res, token);

    return res.status(200).json({
      success: true,
      isNewUser: syncRes.isNewUser,
      message: syncRes.isNewUser
        ? 'Account confirmed and signed in with Supabase!'
        : 'Welcome back to VibeBazzar!',
      token,
      user: userPayload
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/logout
export const logoutSession = async (req, res) => {
  try {
    const token = extractAuthToken(req);
    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtSecret());
        if (decoded?.jti) {
          await revokeTokenJti(decoded.jti, decoded.exp);
        }
      } catch {
        // Invalid/expired token still clears session cleanly
      }
    }
    clearSessionCookie(res);
    return res.json({ success: true, message: 'Logged out securely.' });
  } catch (err) {
    clearSessionCookie(res);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// =========================================================================
// LEGACY EMAIL/PASSWORD REGISTER + LOGIN & ADMIN LOGIN (PRESERVED)
// =========================================================================

export const register = async (req, res) => {
  try {
    const { username, email, password, fullName, phone, address } = req.body || {};

    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password is required and must be between 6 and 128 characters long.'
      });
    }

    if (!email && !username) {
      return res.status(400).json({
        success: false,
        message: 'Either email or username is required to register.'
      });
    }

    if (email && (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (username && (typeof username !== 'string' || username.trim().length < 2 || username.trim().length > 60)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be between 2 and 60 characters.'
      });
    }

    const cleanEmail = email ? email.trim().toLowerCase() : `${username.trim().toLowerCase()}@vibebazzar.user`;
    const cleanUsername = username ? username.trim().toLowerCase() : cleanEmail.split('@')[0];
    const cleanFullName = typeof fullName === 'string' && fullName.trim() ? fullName.trim().slice(0, 255) : cleanUsername;
    const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 50) : '';
    const cleanAddress = typeof address === 'string' ? address.trim().slice(0, 1000) : '';

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const checkRes = await pool.query(
        'SELECT id, email, username FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2)',
        [cleanEmail, cleanUsername]
      );

      if (checkRes.rows.length > 0) {
        const existing = checkRes.rows[0];
        const isEmailMatch = existing.email && existing.email.toLowerCase() === cleanEmail.toLowerCase();
        return res.status(409).json({
          success: false,
          message: isEmailMatch
            ? 'An account with this email already exists. Please log in.'
            : 'This username is already taken. Please choose another username.'
        });
      }

      const insertRes = await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, phone, address, role)
         VALUES ($1, $2, $3, $4, $5, $6, 'customer')
         RETURNING id, username, email, full_name, phone, address, role, created_at`,
        [cleanUsername, cleanEmail, passwordHash, cleanFullName, cleanPhone, cleanAddress]
      );

      const newUser = formatUserPayload(insertRes.rows[0]);
      const token = signAuthToken(newUser);
      setSessionCookie(res, token);

      return res.status(201).json({
        success: true,
        message: 'Account created successfully in Supabase PostgreSQL!',
        token,
        user: newUser
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;

      console.warn('DB error on register, using memory fallback:', dbErr.message);

      const existingMem = fallbackUsers.find(
        (u) => (u.email && u.email.toLowerCase() === cleanEmail) || u.username.toLowerCase() === cleanUsername
      );
      if (existingMem) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email or username already exists.'
        });
      }

      const id = fallbackUserSeq++;
      const fallbackUser = {
        id,
        username: cleanUsername,
        email: cleanEmail,
        passwordHash,
        fullName: cleanFullName,
        phone: cleanPhone,
        address: cleanAddress,
        role: 'customer',
        createdAt: new Date().toISOString()
      };
      fallbackUsers.push(fallbackUser);

      const safeUser = formatUserPayload(fallbackUser);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.status(201).json({
        success: true,
        message: 'Account created successfully!',
        token,
        user: safeUser
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const login = async (req, res) => {
  try {
    const { loginId, password } = req.body || {};

    if (!loginId || typeof loginId !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Please provide your email or username and password.'
      });
    }

    const cleanLoginId = loginId.trim().toLowerCase();

    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $1',
        [cleanLoginId]
      );

      if (dbRes.rows.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials. No user found with this email or username.'
        });
      }

      const user = dbRes.rows[0];
      const isPasswordValid = user.password_hash ? await bcrypt.compare(password, user.password_hash) : false;

      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password. Please try again.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.json({
        success: true,
        message: 'Welcome back to Vibe Bazzar!',
        token,
        user: safeUser
      });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;

      console.warn('DB error on login, checking fallback users:', dbErr.message);

      const user = fallbackUsers.find(
        (u) => (u.email && u.email.toLowerCase() === cleanLoginId) || u.username.toLowerCase() === cleanLoginId
      );

      if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({
          success: false,
          message: 'Invalid email/username or password.'
        });
      }

      const safeUser = formatUserPayload(user);
      const token = signAuthToken(safeUser);
      setSessionCookie(res, token);

      return res.json({
        success: true,
        message: 'Logged in successfully!',
        token,
        user: safeUser
      });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const adminLogin = async (req, res) => {
  try {
    const { loginId, username, password } = req.body || {};
    const identifier = (loginId || username || '').trim();

    if (!identifier || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Admin username/email and password are required.'
      });
    }

    const cleanId = identifier.trim().toLowerCase();

    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE (LOWER(email) = $1 OR LOWER(username) = $1) AND LOWER(role) = \'admin\'',
        [cleanId]
      );

      if (dbRes.rows.length > 0) {
        const adminRow = dbRes.rows[0];
        const valid = adminRow.password_hash ? await bcrypt.compare(password, adminRow.password_hash) : false;
        if (valid) {
          const safeAdmin = formatUserPayload(adminRow);
          const token = signAuthToken(safeAdmin);
          return res.json({
            success: true,
            message: 'Admin authentication verified.',
            token,
            user: safeAdmin
          });
        }
        return res.status(401).json({
          success: false,
          message: 'Invalid admin username or password.'
        });
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      console.warn('DB unreachable on adminLogin, checking environment-configured admin credentials.');
    }

    const envAdmin = await verifyEnvAdminCredentials(cleanId, password);
    if (envAdmin) {
      const token = signAuthToken(envAdmin);
      return res.json({
        success: true,
        message: 'Admin authentication verified.',
        token,
        user: envAdmin
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Invalid admin credentials or insufficient privileges.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// =========================================================================
// PROTECTED CUSTOMER PROFILE & ADDRESS BOOK
// =========================================================================

export const getMe = async (req, res) => {
  try {
    const userId = req.user.id;

    if (userId === 0 && req.user.role === 'admin') {
      return res.json({
        success: true,
        user: {
          id: 0,
          username: req.user.username,
          email: req.user.email,
          fullName: 'Vibe Bazzar Admin',
          role: 'admin'
        }
      });
    }

    try {
      const dbRes = await pool.query(
        'SELECT id, username, email, full_name, phone, address, created_at FROM users WHERE id = $1',
        [userId]
      );

      if (dbRes.rows.length > 0) {
        return res.json({
          success: true,
          user: formatUserPayload({ ...dbRes.rows[0], role: req.user.role, supabaseUid: req.user.supabaseUid })
        });
      }
      return res.status(404).json({ success: false, message: 'User not found.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, email, full_name, phone, address, created_at')
        .eq('id', userId)
        .maybeSingle();
      if (!error && data) {
        return res.json({
          success: true,
          user: formatUserPayload({ ...data, role: req.user.role, supabaseUid: req.user.supabaseUid })
        });
      }
    }

    const memUser = fallbackUsers.find((u) => u.id === userId);
    return res.json({
      success: true,
      user: memUser ? formatUserPayload(memUser) : formatUserPayload(req.user)
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fullName, phone, address, profileImage } = req.body || {};

    const cleanFullName =
      fullName !== undefined && String(fullName).trim()
        ? String(fullName).trim().slice(0, 255)
        : null;
    const cleanPhone = phone !== undefined ? String(phone).trim().slice(0, 50) : null;
    const cleanAddress = address !== undefined ? String(address).trim().slice(0, 1000) : null;
    const cleanProfileImage =
      profileImage !== undefined ? String(profileImage).trim().slice(0, 500) : null;

    if (
      cleanProfileImage &&
      !cleanProfileImage.startsWith('/') &&
      !cleanProfileImage.startsWith('https://') &&
      !cleanProfileImage.startsWith('http://')
    ) {
      return res.status(400).json({ success: false, message: 'Invalid profile image URL.' });
    }

    const supabase = getSupabaseClient();
    const syncSupabaseMeta = async (updatedUser) => {
      if (!supabase || !req.user.supabaseUid || process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) return;
      try {
        await supabase.auth.admin.updateUserById(req.user.supabaseUid, {
          user_metadata: {
            full_name: updatedUser.fullName,
            avatar_url: cleanProfileImage ?? updatedUser.profileImage
          }
        });
        await supabase
          .from('profiles')
          .upsert(
            {
              id: req.user.supabaseUid,
              user_id: userId,
              full_name: updatedUser.fullName,
              email: updatedUser.email,
              phone: updatedUser.phone || '',
              avatar_url: cleanProfileImage ?? updatedUser.profileImage ?? '',
              updated_at: new Date().toISOString()
            },
            { onConflict: 'id' }
          );
      } catch {
        // Non-blocking sync
      }
    };

    try {
      const updateRes = await pool.query(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             phone = COALESCE($2, phone),
             address = COALESCE($3, address)
         WHERE id = $4
         RETURNING id, username, email, full_name, phone, address, created_at`,
        [cleanFullName, cleanPhone, cleanAddress, userId]
      );

      if (updateRes.rows.length > 0) {
        const formatted = formatUserPayload({
          ...updateRes.rows[0],
          profileImage: cleanProfileImage ?? '',
          role: req.user.role,
          supabaseUid: req.user.supabaseUid
        });
        await syncSupabaseMeta(formatted);
        return res.json({ success: true, message: 'Profile updated successfully!', user: formatted });
      }
      return res.status(404).json({ success: false, message: 'User not found.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const patch = {};
      if (cleanFullName !== null) patch.full_name = cleanFullName;
      if (cleanPhone !== null) patch.phone = cleanPhone;
      if (cleanAddress !== null) patch.address = cleanAddress;
      const { data, error } = await supabase
        .from('users')
        .update(patch)
        .eq('id', userId)
        .select('id, username, email, full_name, phone, address, created_at')
        .maybeSingle();
      if (!error && data) {
        const formatted = formatUserPayload({
          ...data,
          profileImage: cleanProfileImage ?? '',
          role: req.user.role,
          supabaseUid: req.user.supabaseUid
        });
        await syncSupabaseMeta(formatted);
        return res.json({ success: true, message: 'Profile updated in Supabase!', user: formatted });
      }
    }

    const idx = fallbackUsers.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      if (cleanFullName !== null) fallbackUsers[idx].fullName = cleanFullName;
      if (cleanPhone !== null) fallbackUsers[idx].phone = cleanPhone;
      if (cleanAddress !== null) fallbackUsers[idx].address = cleanAddress;
      if (cleanProfileImage !== null) fallbackUsers[idx].profileImage = cleanProfileImage;
      fallbackUsers[idx].updatedAt = new Date().toISOString();
      return res.json({
        success: true,
        message: 'Profile updated!',
        user: formatUserPayload(fallbackUsers[idx])
      });
    }

    return res.status(404).json({ success: false, message: 'User not found.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

const formatAddressRow = (a) => ({
  id: a.id,
  userId: a.user_id ?? a.userId,
  label: a.label || 'Home',
  fullName: a.full_name ?? a.fullName,
  phone: a.phone || '',
  addressLine1: a.address_line1 ?? a.addressLine1,
  addressLine2: a.address_line2 ?? a.addressLine2 ?? '',
  city: a.city,
  state: a.state || 'Maharashtra',
  pincode: a.pincode,
  isDefault: Boolean(a.is_default ?? a.isDefault),
  createdAt: a.created_at || a.createdAt || null
});

export const getAddresses = async (req, res) => {
  try {
    const userId = req.user.id;
    try {
      const dbRes = await pool.query(
        'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
        [userId]
      );
      return res.json({ success: true, data: dbRes.rows.map(formatAddressRow) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      const list = (fallbackAddresses[userId] || []).slice().sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      return res.json({ success: true, data: list.map(formatAddressRow) });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const { label = 'Home', fullName, phone = '', addressLine1, addressLine2 = '', city, state = 'Maharashtra', pincode, isDefault = false } = req.body || {};

    if (!fullName || !String(fullName).trim() || !addressLine1 || !String(addressLine1).trim() || !city || !String(city).trim() || !pincode || !/^\d{6}$/.test(String(pincode).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Full name, street address, city, and valid 6-digit PIN code are required.'
      });
    }

    const cleanPhone = String(phone).trim().slice(0, 20);
    const cleanLabel = String(label).trim().slice(0, 40) || 'Home';
    const cleanName = String(fullName).trim().slice(0, 255);
    const cleanL1 = String(addressLine1).trim().slice(0, 500);
    const cleanL2 = String(addressLine2).trim().slice(0, 500);
    const cleanCity = String(city).trim().slice(0, 100);
    const cleanState = String(state).trim().slice(0, 100);
    const cleanPin = String(pincode).trim();

    try {
      if (isDefault) {
        await pool.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [userId]);
      }
      const existingCount = await pool.query('SELECT COUNT(*) FROM user_addresses WHERE user_id = $1', [userId]);
      const makeDefault = Boolean(isDefault) || parseInt(existingCount.rows[0].count, 10) === 0;

      const ins = await pool.query(
        `INSERT INTO user_addresses (user_id, label, full_name, phone, address_line1, address_line2, city, state, pincode, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [userId, cleanLabel, cleanName, cleanPhone, cleanL1, cleanL2, cleanCity, cleanState, cleanPin, makeDefault]
      );
      return res.status(201).json({ success: true, data: formatAddressRow(ins.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      if (!fallbackAddresses[userId]) fallbackAddresses[userId] = [];
      const makeDefault = Boolean(isDefault) || fallbackAddresses[userId].length === 0;
      if (makeDefault) {
        fallbackAddresses[userId].forEach((a) => { a.isDefault = false; });
      }
      const row = {
        id: fallbackAddrSeq++,
        userId,
        label: cleanLabel,
        fullName: cleanName,
        phone: cleanPhone,
        addressLine1: cleanL1,
        addressLine2: cleanL2,
        city: cleanCity,
        state: cleanState,
        pincode: cleanPin,
        isDefault: makeDefault,
        createdAt: new Date().toISOString()
      };
      fallbackAddresses[userId].unshift(row);
      return res.status(201).json({ success: true, data: formatAddressRow(row) });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const addrId = parseInt(req.params.id, 10);
    if (!Number.isInteger(addrId) || addrId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid address ID.' });
    }

    try {
      const del = await pool.query(
        'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING id',
        [addrId, userId]
      );
      if (del.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      return res.json({ success: true, message: 'Address removed.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      const list = fallbackAddresses[userId] || [];
      const before = list.length;
      fallbackAddresses[userId] = list.filter((a) => a.id !== addrId);
      if (fallbackAddresses[userId].length === before) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      return res.json({ success: true, message: 'Address removed.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
