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
  validatePasswordStrength,
  checkAuthRateLimit,
  supabaseSignUpWithEmail,
  supabaseSignInWithPassword,
  supabaseRequestPasswordReset,
  supabaseResendConfirmationEmail,
  supabaseVerifySessionCallback,
  supabaseCompletePasswordReset
} from '../services/supabaseAuthService.js';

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

const signAuthToken = (user, rememberMe = true) => {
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
    { expiresIn: rememberMe ? '30d' : '1d' }
  );
};

const setSessionCookie = (res, token, rememberMe = true) => {
  const isProd = process.env.NODE_ENV === 'production';
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/'
  };
  if (rememberMe) {
    cookieOpts.maxAge = 30 * 24 * 60 * 60 * 1000;
  }
  res.cookie(SESSION_COOKIE_NAME, token, cookieOpts);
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
 * after Supabase Email & Password authentication or confirmation succeeds.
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

const deriveRequestOrigin = (req) => {
  const reqProto = String(req.headers?.['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const reqHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const originHeader = String(req.headers?.origin || '').trim();
  const derived = originHeader || (reqHost ? `${reqProto}://${reqHost}` : '');
  return derived && /^https?:\/\//i.test(derived) ? `${derived.replace(/\/+$/, '')}/` : '';
};

// =========================================================================
// SUPABASE EMAIL + PASSWORD AUTHENTICATION ENDPOINTS
// =========================================================================

// POST /api/auth/signup
export const signUpCustomer = async (req, res) => {
  try {
    const { fullName = '', email: rawEmail, password = '', confirmPassword } = req.body || {};

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`signup_ip:${ip}`, 15);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many signup attempts. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
    if (cleanName.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your Full Name (at least 2 characters).'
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
        message: 'Staff/Admin accounts cannot be registered via customer signup.'
      });
    }

    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({ success: false, message: pwdCheck.message });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Password and Confirm Password do not match.'
      });
    }

    const existingLookup = await lookupUserByEmail(cleanEmail);
    if (existingLookup.user) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_EMAIL',
        message: 'An account with this email address already exists. Please log in instead.'
      });
    }

    const emailRedirectTo = deriveRequestOrigin(req);
    const signupRes = await supabaseSignUpWithEmail({
      fullName: cleanName.slice(0, 120),
      email: cleanEmail,
      password,
      emailRedirectTo
    });

    if (!signupRes.ok) {
      return res.status(signupRes.status || 400).json({
        success: false,
        code: signupRes.code,
        retryAfter: signupRes.retryAfter,
        message: signupRes.message
      });
    }

    if (signupRes.requiresEmailConfirmation) {
      return res.status(201).json({
        success: true,
        requiresEmailConfirmation: true,
        message: `Account created for ${cleanEmail}! Because 'Confirm email' is enabled in your Supabase Auth settings, click the verification link in your inbox (or disable Confirm email in Supabase Dashboard -> Authentication -> Providers -> Email) before logging in.`,
        user: {
          email: cleanEmail,
          fullName: cleanName.slice(0, 255),
          emailVerified: false,
          role: 'customer'
        }
      });
    }

    const syncRes = await syncVerifiedCustomerProfile({
      email: cleanEmail,
      fullName: cleanName.slice(0, 255),
      supabaseUser: signupRes.supabaseUser
    });

    if (syncRes.blockedAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer portal.'
      });
    }

    const userPayload = {
      ...syncRes.user,
      emailVerified: true
    };

    const token = signAuthToken(userPayload, true);
    setSessionCookie(res, token, true);

    return res.status(201).json({
      success: true,
      requiresEmailConfirmation: false,
      message: 'Account created successfully! Welcome to VibeBazzar.',
      token,
      user: userPayload
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/signin
export const signInCustomer = async (req, res) => {
  try {
    const { email: rawEmail, password = '', rememberMe = true } = req.body || {};

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`signin_ip:${ip}`, 25);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many login attempts. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }
    const cleanEmail = emailCheck.email;

    if (!password || typeof password !== 'string') {
      return res.status(400).json({ success: false, message: 'Password is required.' });
    }

    if (isAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Staff/Admin accounts must sign in through the Admin Studio portal.'
      });
    }

    const authRes = await supabaseSignInWithPassword({ email: cleanEmail, password });
    if (!authRes.ok) {
      return res.status(authRes.status || 401).json({
        success: false,
        code: authRes.code,
        retryAfter: authRes.retryAfter,
        message: authRes.message
      });
    }

    const syncRes = await syncVerifiedCustomerProfile({
      email: cleanEmail,
      fullName: String(authRes.supabaseUser?.user_metadata?.full_name || '').trim(),
      supabaseUser: authRes.supabaseUser
    });

    if (syncRes.blockedAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer login.'
      });
    }

    const persistSession = Boolean(rememberMe);
    const userPayload = syncRes.user;
    const token = signAuthToken(userPayload, persistSession);
    setSessionCookie(res, token, persistSession);

    return res.status(200).json({
      success: true,
      rememberMe: persistSession,
      message: 'Logged in successfully! Welcome back to VibeBazzar.',
      token,
      user: userPayload
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/resend-confirmation
export const resendConfirmation = async (req, res) => {
  try {
    const { email: rawEmail } = req.body || {};

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`resend_ip:${ip}`, 8);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many verification requests. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }
    const cleanEmail = emailCheck.email;

    const emailLimit = checkAuthRateLimit(`resend_email:${cleanEmail}`, 4, 5 * 60 * 1000);
    if (!emailLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: emailLimit.retryAfter,
        message: `Verification email already sent recently. Please wait ${emailLimit.retryAfter} seconds before trying again.`
      });
    }

    const emailRedirectTo = deriveRequestOrigin(req);
    const resendRes = await supabaseResendConfirmationEmail({
      email: cleanEmail,
      emailRedirectTo
    });

    if (!resendRes.ok) {
      return res.status(resendRes.status || 400).json({
        success: false,
        code: resendRes.code,
        retryAfter: resendRes.retryAfter,
        message: resendRes.message
      });
    }

    return res.status(200).json({
      success: true,
      message: `Verification link sent to ${cleanEmail}. Please check your inbox and spam folder.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/forgot-password
export const forgotPassword = async (req, res) => {
  try {
    const { email: rawEmail } = req.body || {};

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`forgot_ip:${ip}`, 10);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many password reset requests. Please wait ${ipLimit.retryAfter} seconds.`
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
        message: 'Admin passwords are managed separately via server credentials.'
      });
    }

    const redirectTo = deriveRequestOrigin(req);
    const resetRes = await supabaseRequestPasswordReset({ email: cleanEmail, redirectTo });
    if (!resetRes.ok) {
      return res.status(resetRes.status || 400).json({
        success: false,
        code: resetRes.code,
        retryAfter: resetRes.retryAfter,
        message: resetRes.message
      });
    }

    return res.status(200).json({
      success: true,
      message: `Password reset instructions have been sent to ${cleanEmail} if an account exists.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/reset-password
export const resetPassword = async (req, res) => {
  try {
    const { accessToken = '', code = '', password = '', confirmPassword } = req.body || {};

    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({ success: false, message: pwdCheck.message });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match.' });
    }

    const updateRes = await supabaseCompletePasswordReset({
      accessToken,
      code,
      newPassword: password
    });

    if (!updateRes.ok) {
      return res.status(updateRes.status || 401).json({
        success: false,
        code: updateRes.code,
        message: updateRes.message
      });
    }

    // Keep public.users password_hash in sync if DB is reachable
    const cleanEmail = String(updateRes.supabaseUser?.email || '').trim().toLowerCase();
    if (cleanEmail) {
      try {
        const nextHash = await bcrypt.hash(password, 10);
        await pool.query('UPDATE users SET password_hash = $1 WHERE LOWER(email) = $2', [nextHash, cleanEmail]);
      } catch {
        // Ignore if PG unreachable
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset successfully. Please log in with your new password.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/callback (Handles email confirmation links cleanly)
export const completeSessionCallback = async (req, res) => {
  try {
    const { accessToken = '', code = '', type = 'signup' } = req.body || {};
    const cbRes = await supabaseVerifySessionCallback({ accessToken, code, type });
    if (!cbRes.ok) {
      return res.status(cbRes.status || 401).json({
        success: false,
        code: cbRes.code,
        message: cbRes.message
      });
    }

    const cleanEmail = String(cbRes.supabaseUser?.email || '').trim().toLowerCase();
    if (!cleanEmail || isAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer email links.'
      });
    }

    const syncRes = await syncVerifiedCustomerProfile({
      email: cleanEmail,
      fullName: String(cbRes.supabaseUser?.user_metadata?.full_name || '').trim(),
      supabaseUser: cbRes.supabaseUser
    });

    if (syncRes.blockedAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin accounts cannot authenticate via customer email links.'
      });
    }

    const userPayload = syncRes.user;
    const token = signAuthToken(userPayload, true);
    setSessionCookie(res, token, true);

    return res.status(200).json({
      success: true,
      isNewUser: syncRes.isNewUser,
      message: 'Email confirmed and signed in cleanly!',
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

const normalizeAddressLabel = (rawLabel) => {
  const clean = String(rawLabel || 'Home').trim().toLowerCase();
  if (clean === 'office' || clean === 'work') return 'Office';
  if (clean === 'other') return 'Other';
  return 'Home';
};

const formatAddressRow = (a) => ({
  id: a.id,
  userId: a.user_id ?? a.userId,
  label: a.label || 'Home',
  fullName: a.full_name ?? a.fullName,
  phone: a.phone || '',
  addressLine1: a.address_line1 ?? a.addressLine1,
  addressLine2: a.address_line2 ?? a.addressLine2 ?? '',
  area: a.area || '',
  city: a.city,
  state: a.state || 'Maharashtra',
  pincode: a.pincode,
  formattedAddress: a.formatted_address ?? a.formattedAddress ?? '',
  latitude: a.latitude !== undefined && a.latitude !== null ? Number(a.latitude) : null,
  longitude: a.longitude !== undefined && a.longitude !== null ? Number(a.longitude) : null,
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
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const { data, error } = await supabase
        .from('user_addresses')
        .select('*')
        .eq('user_id', userId)
        .order('is_default', { ascending: false })
        .order('id', { ascending: false });
      if (!error && Array.isArray(data)) {
        return res.json({ success: true, data: data.map(formatAddressRow) });
      }
    }

    const list = (fallbackAddresses[userId] || []).slice().sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    return res.json({ success: true, data: list.map(formatAddressRow) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const addAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      label = 'Home',
      fullName = '',
      phone = '',
      addressLine1 = '',
      addressLine2 = '',
      area = '',
      city = '',
      state = 'Maharashtra',
      pincode = '',
      formattedAddress = '',
      latitude = null,
      longitude = null,
      isDefault = false
    } = req.body || {};

    const resolvedName = String(fullName || req.user.fullName || req.user.username || 'VibeBazzar Customer').trim();
    const resolvedLine1 = String(addressLine1 || formattedAddress || '').trim();
    const cleanCity = String(city || '').trim();
    const cleanPin = String(pincode || '').trim();

    if (!resolvedName || !resolvedLine1 || !cleanCity || !/^[1-9][0-9]{5}$/.test(cleanPin)) {
      return res.status(400).json({
        success: false,
        message: 'Complete address, city, and valid 6-digit PIN code are required.'
      });
    }

    const cleanPhone = String(phone).trim().slice(0, 20);
    const cleanLabel = normalizeAddressLabel(label);
    const cleanName = resolvedName.slice(0, 255);
    const cleanL1 = resolvedLine1.slice(0, 500);
    const cleanL2 = String(addressLine2).trim().slice(0, 500);
    const cleanArea = String(area).trim().slice(0, 255);
    const cleanState = String(state || 'Maharashtra').trim().slice(0, 100);
    const cleanFormatted = String(formattedAddress || `${cleanL1}, ${cleanCity}, ${cleanState} - ${cleanPin}`).trim().slice(0, 800);
    const numLat = latitude !== null && latitude !== '' && Number.isFinite(Number(latitude)) ? Number(latitude) : null;
    const numLng = longitude !== null && longitude !== '' && Number.isFinite(Number(longitude)) ? Number(longitude) : null;

    try {
      if (isDefault) {
        await pool.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [userId]);
      }
      const existingCount = await pool.query('SELECT COUNT(*) FROM user_addresses WHERE user_id = $1', [userId]);
      const makeDefault = Boolean(isDefault) || parseInt(existingCount.rows[0].count, 10) === 0;

      const ins = await pool.query(
        `INSERT INTO user_addresses (
          user_id, label, full_name, phone, address_line1, address_line2,
          area, city, state, pincode, formatted_address, latitude, longitude, is_default
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING *`,
        [
          userId, cleanLabel, cleanName, cleanPhone, cleanL1, cleanL2,
          cleanArea, cleanCity.slice(0, 100), cleanState, cleanPin, cleanFormatted, numLat, numLng, makeDefault
        ]
      );
      return res.status(201).json({ success: true, data: formatAddressRow(ins.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      if (isDefault) {
        await supabase.from('user_addresses').update({ is_default: false }).eq('user_id', userId);
      }
      const { count } = await supabase
        .from('user_addresses')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId);
      const makeDefault = Boolean(isDefault) || (count || 0) === 0;

      let { data: sbRow, error: sbErr } = await supabase
        .from('user_addresses')
        .insert({
          user_id: userId,
          label: cleanLabel,
          full_name: cleanName,
          phone: cleanPhone,
          address_line1: cleanL1,
          address_line2: cleanL2,
          area: cleanArea,
          city: cleanCity.slice(0, 100),
          state: cleanState,
          pincode: cleanPin,
          formatted_address: cleanFormatted,
          latitude: numLat,
          longitude: numLng,
          is_default: makeDefault
        })
        .select('*')
        .single();

      // Compatibility retry with core columns if schema.sql extended columns haven't been run on Supabase REST cache yet
      if (sbErr) {
        const retry = await supabase
          .from('user_addresses')
          .insert({
            user_id: userId,
            label: cleanLabel,
            full_name: cleanName,
            phone: cleanPhone,
            address_line1: cleanL1,
            address_line2: cleanArea && !cleanL2 ? cleanArea : cleanL2,
            city: cleanCity.slice(0, 100),
            state: cleanState,
            pincode: cleanPin,
            is_default: makeDefault
          })
          .select('*')
          .single();
        sbRow = retry.data;
        sbErr = retry.error;
      }

      if (!sbErr && sbRow) {
        return res.status(201).json({
          success: true,
          data: formatAddressRow({
            ...sbRow,
            area: sbRow.area || cleanArea,
            formatted_address: sbRow.formatted_address || cleanFormatted,
            latitude: sbRow.latitude ?? numLat,
            longitude: sbRow.longitude ?? numLng
          })
        });
      }
    }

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
      area: cleanArea,
      city: cleanCity.slice(0, 100),
      state: cleanState,
      pincode: cleanPin,
      formattedAddress: cleanFormatted,
      latitude: numLat,
      longitude: numLng,
      isDefault: makeDefault,
      createdAt: new Date().toISOString()
    };
    fallbackAddresses[userId].unshift(row);
    return res.status(201).json({ success: true, data: formatAddressRow(row) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const setDefaultAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const addrId = parseInt(req.params.id, 10);
    if (!Number.isInteger(addrId) || addrId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid address ID.' });
    }

    try {
      const own = await pool.query('SELECT id FROM user_addresses WHERE id = $1 AND user_id = $2', [addrId, userId]);
      if (own.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      await pool.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [userId]);
      const upd = await pool.query('UPDATE user_addresses SET is_default = TRUE WHERE id = $1 AND user_id = $2 RETURNING *', [addrId, userId]);
      return res.json({ success: true, data: formatAddressRow(upd.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const list = fallbackAddresses[userId] || [];
    const target = list.find((a) => a.id === addrId);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    list.forEach((a) => { a.isDefault = a.id === addrId; });
    return res.json({ success: true, data: formatAddressRow(target) });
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
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const { error } = await supabase
        .from('user_addresses')
        .delete()
        .eq('id', addrId)
        .eq('user_id', userId);
      if (!error) {
        return res.json({ success: true, message: 'Address removed.' });
      }
    }

    const list = fallbackAddresses[userId] || [];
    const before = list.length;
    fallbackAddresses[userId] = list.filter((a) => a.id !== addrId);
    if (fallbackAddresses[userId].length === before) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    return res.json({ success: true, message: 'Address removed.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
