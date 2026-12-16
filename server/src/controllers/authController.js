import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { getSupabaseClient } from '../config/supabase.js';
import {
  getJwtSecret,
  SESSION_COOKIE_NAME,
  extractAuthToken,
  revokeTokenJti,
  isAdminRole,
  isSuperAdminRole,
  isStudioRole
} from '../middlewares/authMiddleware.js';
import {
  isDbConnectionError,
  fetchAuthoritativeProduct,
  parsePositiveInt
} from '../services/catalogService.js';
import {
  validateAndNormalizeEmail,
  validatePasswordStrength,
  checkAuthRateLimit,
  getSupabaseAuthProviders,
  supabaseSignUpWithEmail,
  supabaseSignInWithPassword,
  supabaseRequestPasswordReset,
  supabaseResendConfirmationEmail,
  supabaseVerifySessionCallback,
  supabaseCompletePasswordReset,
  supabaseChangePassword,
  supabaseDeleteAuthUser
} from '../services/supabaseAuthService.js';
import {
  parseAndValidateProfileImageData,
  uploadProfilePhotoToStorage,
  deleteProfilePhotoFromStorage
} from '../services/profileStorageService.js';

const DEFAULT_COMM_PREFS = {
  orderUpdates: true,
  promoEmails: true,
  priceAlerts: true
};

// In-memory fallback stores used ONLY when both PostgreSQL & Supabase REST are unreachable
let fallbackUsers = [];
let fallbackUserSeq = 1000;
let fallbackAddresses = {};
let fallbackAddrSeq = 5000;
let fallbackWishlists = {};

export const resetAuthFallbackForTests = () => {
  if (process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) return;
  fallbackUsers = [];
  fallbackUserSeq = 1000;
  fallbackAddresses = {};
  fallbackAddrSeq = 5000;
  fallbackWishlists = {};
};

export const getFallbackUsersStore = () => ({
  users: fallbackUsers,
  nextId: () => ++fallbackUserSeq
});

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

const normalizeCommPrefs = (raw) => {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COMM_PREFS };
  return {
    orderUpdates: raw.orderUpdates !== undefined ? Boolean(raw.orderUpdates) : true,
    promoEmails: raw.promoEmails !== undefined ? Boolean(raw.promoEmails) : true,
    priceAlerts: raw.priceAlerts !== undefined ? Boolean(raw.priceAlerts) : true
  };
};

const formatUserPayload = (u) => ({
  id: u.id,
  username: u.username,
  email: u.email || '',
  fullName: u.full_name ?? u.fullName ?? u.username,
  phone: u.phone || '',
  address: u.address || '',
  storeName: u.store_name ?? u.storeName ?? '',
  profileImage: u.profile_image ?? u.profileImage ?? u.avatar_url ?? '',
  preferences: normalizeCommPrefs(u.preferences),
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

const timingSafeMatch = (aStr, bStr) => {
  if (typeof aStr !== 'string' || typeof bStr !== 'string' || !bStr) return false;
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const isAdminEmail = (email) => {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envSuperEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean((envAdminEmail && clean === envAdminEmail) || (envSuperEmail && clean === envSuperEmail));
};

const checkEnvBlockMatch = async ({ cleanId, password, usernameEnv, emailEnv, passwordEnv, hashEnv, role }) => {
  const envUsername = usernameEnv?.trim().toLowerCase();
  const envEmail = emailEnv?.trim().toLowerCase();
  const envPasswordHash = hashEnv?.trim();
  const envPassword = passwordEnv;

  if ((!envUsername && !envEmail) || (!envPasswordHash && !envPassword)) {
    return null;
  }

  const identifierMatches =
    (envUsername && cleanId === envUsername) ||
    (envEmail && cleanId === envEmail);
  if (!identifierMatches) return null;

  let passwordMatches = false;
  if (envPasswordHash) {
    passwordMatches = await bcrypt.compare(password, envPasswordHash);
  } else if (envPassword) {
    passwordMatches = timingSafeMatch(password, envPassword);
  }

  if (!passwordMatches) return null;

  return {
    id: 0,
    username: envUsername || (role === 'super_admin' ? 'superadmin' : 'admin'),
    email: envEmail || `${envUsername || role}@vibebazzar.com`,
    fullName: role === 'super_admin' ? 'Vibe Bazzar Super Admin' : 'Vibe Bazzar Admin',
    phone: '',
    address: '',
    storeName: 'VibeBazzar HQ',
    role
  };
};

const verifyEnvAdminCredentials = async (loginId, password) => {
  const cleanId = loginId.trim().toLowerCase();

  // Check SUPER_ADMIN_* env config first
  const superAdmin = await checkEnvBlockMatch({
    cleanId,
    password,
    usernameEnv: process.env.SUPER_ADMIN_USERNAME,
    emailEnv: process.env.SUPER_ADMIN_EMAIL,
    passwordEnv: process.env.SUPER_ADMIN_PASSWORD,
    hashEnv: process.env.SUPER_ADMIN_PASSWORD_HASH,
    role: 'super_admin'
  });
  if (superAdmin) return superAdmin;

  const adminRoleOverride =
    (process.env.ADMIN_ROLE || 'admin').trim().toLowerCase() === 'super_admin'
      ? 'super_admin'
      : 'admin';

  return checkEnvBlockMatch({
    cleanId,
    password,
    usernameEnv: process.env.ADMIN_USERNAME,
    emailEnv: process.env.ADMIN_EMAIL,
    passwordEnv: process.env.ADMIN_PASSWORD,
    hashEnv: process.env.ADMIN_PASSWORD_HASH,
    role: adminRoleOverride
  });
};

/**
 * Helper: Look up user in PostgreSQL -> Supabase HTTPS REST (`public.users`) -> memory fallback.
 * Note: Supabase REST queries strictly select standard columns to avoid schema cache mismatches.
 */
const lookupUserByEmail = async (cleanEmail) => {
  try {
    const dbRes = await pool.query(
      'SELECT id, username, email, full_name, phone, address, profile_image, created_at FROM users WHERE LOWER(email) = $1 LIMIT 1',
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
      .select('id, username, email, full_name, phone, address, profile_image, created_at')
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
const syncVerifiedCustomerProfile = async ({ email, fullName, supabaseUser, emailVerified = true }) => {
  const cleanEmail = email.trim().toLowerCase();
  const resolvedName =
    (fullName && fullName.trim().length >= 2 ? fullName.trim() : '') ||
    (supabaseUser?.user_metadata?.full_name ? String(supabaseUser.user_metadata.full_name).trim() : '') ||
    cleanEmail.split('@')[0];

  const supabaseUid = supabaseUser?.id || null;
  const resolvedPrefs = normalizeCommPrefs(supabaseUser?.user_metadata?.preferences);
  const resolvedAvatar = String(supabaseUser?.user_metadata?.avatar_url || '');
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
      if (isAdminRole(existing.role)) {
        return { blockedAdmin: true };
      }
      const nextName =
        resolvedName && (!existing.full_name || existing.full_name === existing.username)
          ? resolvedName
          : existing.full_name;
      const updRes = await pool.query(
        'UPDATE users SET full_name = $1 WHERE id = $2 RETURNING id, username, email, full_name, phone, address, profile_image, created_at',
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
         RETURNING id, username, email, full_name, phone, address, profile_image, created_at`,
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
      .select('id, username, email, full_name, phone, address, profile_image, role, created_at')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (existingSb) {
      if (isAdminRole(existingSb.role)) {
        return { blockedAdmin: true };
      }
      const nextName =
        resolvedName && (!existingSb.full_name || existingSb.full_name === existingSb.username)
          ? resolvedName
          : existingSb.full_name;
      const { data: updSb } = await supabase
        .from('users')
        .update({ full_name: nextName })
        .eq('id', existingSb.id)
        .select('id, username, email, full_name, phone, address, profile_image, created_at')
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
        .select('id, username, email, full_name, phone, address, profile_image, created_at')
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
            avatar_url: resolvedAvatar || undefined,
            preferences: resolvedPrefs,
            email_verified: Boolean(emailVerified),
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
    avatar_url: resolvedAvatar || userRow.profile_image || '',
    preferences: userRow.preferences || resolvedPrefs,
    email_verified: Boolean(emailVerified),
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

// GET /api/auth/providers
export const getAuthProviders = async (req, res) => {
  try {
    const providers = await getSupabaseAuthProviders();
    return res.json({ success: true, providers });
  } catch {
    return res.json({ success: true, providers: { email: true, google: false } });
  }
};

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
      try {
        await syncVerifiedCustomerProfile({
          email: cleanEmail,
          fullName: cleanName.slice(0, 255),
          supabaseUser: signupRes.supabaseUser,
          emailVerified: false
        });
      } catch {
        // Non-blocking pre-verification sync
      }
      return res.status(201).json({
        success: true,
        requiresEmailConfirmation: true,
        message: `Account created for ${cleanEmail}! Please click the verification link sent to your inbox before logging in.`,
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
    console.warn('signUpCustomer error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to create account right now. Please try again.' });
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

    let authRes = await supabaseSignInWithPassword({ email: cleanEmail, password });

    // Migrate legacy DB-only password accounts into Supabase Auth cleanly when bcrypt matches & no Supabase Auth record exists yet
    if (!authRes.ok && authRes.code === 'INVALID_CREDENTIALS') {
      const supabaseAdmin = getSupabaseClient();
      if (supabaseAdmin && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
        try {
          let legacyRow = null;
          try {
            const pgRow = await pool.query(
              'SELECT id, username, email, password_hash, full_name, role FROM users WHERE LOWER(email) = $1 LIMIT 1',
              [cleanEmail]
            );
            legacyRow = pgRow.rows[0] || null;
          } catch (pgErr) {
            if (isDbConnectionError(pgErr)) {
              const { data: sbRow } = await supabaseAdmin
                .from('users')
                .select('id, username, email, password_hash, full_name, role')
                .ilike('email', cleanEmail)
                .limit(1)
                .maybeSingle();
              legacyRow = sbRow || null;
            }
          }

          if (
            legacyRow &&
            legacyRow.password_hash &&
            !isAdminRole(legacyRow.role) &&
            (await bcrypt.compare(password, legacyRow.password_hash))
          ) {
            const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
            const existsInSupabase = listed?.users?.some(
              (u) => String(u.email || '').toLowerCase() === cleanEmail
            );
            if (!existsInSupabase) {
              const { data: createdAuth } = await supabaseAdmin.auth.admin.createUser({
                email: cleanEmail,
                password,
                email_confirm: true,
                user_metadata: { full_name: legacyRow.full_name || legacyRow.username }
              });
              if (createdAuth?.user) {
                authRes = { ok: true, supabaseUser: createdAuth.user, supabaseSession: null };
              }
            }
          }
        } catch (migErr) {
          console.warn('Legacy migration check notice:', migErr.message);
        }
      }
    }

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
    console.warn('signInCustomer error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to sign in right now. Please try again.' });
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
    const { accessToken = '', code = '', tokenHash = '', type = 'signup' } = req.body || {};
    const cbRes = await supabaseVerifySessionCallback({ accessToken, code, tokenHash, type });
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
    const { loginId, username, email, password, rememberMe = true } = req.body || {};
    const identifier = (loginId || email || username || '').trim();

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`admin_login_ip:${ip}`, 25);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many authentication attempts. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    if (!identifier || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Username or email and password are required.'
      });
    }

    const cleanId = identifier.trim().toLowerCase();
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

    // Helper: Validate user password against bcrypt hash OR live Supabase Auth
    const verifyStudioPassword = async (row) => {
      if (row.password_hash && (await bcrypt.compare(password, row.password_hash))) {
        return true;
      }
      if (row.passwordHash && (await bcrypt.compare(password, row.passwordHash))) {
        return true;
      }
      if (row.email && !isTestEnv) {
        const sbAuth = await supabaseSignInWithPassword({ email: row.email, password });
        if (sbAuth?.ok) {
          return true;
        }
      }
      return false;
    };

    const respondAuthenticatedStudio = async (row, sourceRole) => {
      const normalizedRole = (sourceRole || row.role || 'customer').toLowerCase();
      if (!isStudioRole(normalizedRole)) {
        return res.status(403).json({
          success: false,
          code: 'INSUFFICIENT_PRIVILEGES',
          message: 'Insufficient privileges. Customer accounts cannot access Admin & Merchant Studio.'
        });
      }
      const safeUser = formatUserPayload({ ...row, role: normalizedRole });
      const token = signAuthToken(safeUser, Boolean(rememberMe));
      setSessionCookie(res, token, Boolean(rememberMe));
      return res.json({
        success: true,
        message: `${normalizedRole === 'merchant' ? 'Merchant' : normalizedRole === 'super_admin' ? 'Super Admin' : 'Admin'} authentication verified.`,
        token,
        user: safeUser
      });
    };

    let matchedDbRow = null;

    // 1. Check PostgreSQL users table (any role: super_admin, admin, merchant, or customer for proper 403/401 feedback)
    try {
      const dbRes = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $1 LIMIT 1',
        [cleanId]
      );
      if (dbRes.rows.length > 0) {
        matchedDbRow = dbRes.rows[0];
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    // 2. If PG unavailable or not found yet, check live Supabase REST `public.users`
    const supabase = getSupabaseClient();
    if (!matchedDbRow && supabase && !isTestEnv) {
      try {
        const { data: byEmail } = await supabase
          .from('users')
          .select('*')
          .ilike('email', cleanId)
          .limit(1)
          .maybeSingle();
        if (byEmail) {
          matchedDbRow = byEmail;
        } else {
          const { data: byUsername } = await supabase
            .from('users')
            .select('*')
            .ilike('username', cleanId)
            .limit(1)
            .maybeSingle();
          if (byUsername) matchedDbRow = byUsername;
        }
      } catch (sbErr) {
        console.warn('Supabase REST lookup notice on adminLogin:', sbErr.message);
      }
    }

    // 3. Also check in-memory fallback users (used in tests or offline fallback)
    if (!matchedDbRow) {
      const memMatch = fallbackUsers.find(
        (u) =>
          (u.email && u.email.toLowerCase() === cleanId) ||
          (u.username && u.username.toLowerCase() === cleanId)
      );
      if (memMatch) matchedDbRow = memMatch;
    }

    if (matchedDbRow) {
      const passwordOk = await verifyStudioPassword(matchedDbRow);
      if (passwordOk) {
        return respondAuthenticatedStudio(matchedDbRow, matchedDbRow.role);
      }
      // If DB row didn't match password, still allow env-configured root admin credentials if matching identifier
      const envFallback = await verifyEnvAdminCredentials(cleanId, password);
      if (envFallback) {
        const resolvedRole = isSuperAdminRole(matchedDbRow.role) ? 'super_admin' : envFallback.role;
        return respondAuthenticatedStudio(envFallback, resolvedRole);
      }
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect email/username or password.'
      });
    }

    // 4. Environment-configured Super Admin / Admin credentials (without DB row required)
    const envAdmin = await verifyEnvAdminCredentials(cleanId, password);
    if (envAdmin) {
      return respondAuthenticatedStudio(envAdmin, envAdmin.role);
    }

    return res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid studio credentials. Check your email/username and password.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Helper: Count existing Super Admin accounts across PG -> Supabase REST -> memory -> env
export const checkSuperAdminExists = async () => {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
  const hasEnvSuperAdmin = Boolean(
    process.env.SUPER_ADMIN_EMAIL &&
    (process.env.SUPER_ADMIN_PASSWORD || process.env.SUPER_ADMIN_PASSWORD_HASH)
  );
  const hasEnvAdmin = Boolean(
    (process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL) &&
    (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH)
  );

  let dbSuperAdminCount = 0;
  try {
    const resCount = await pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE LOWER(role) = 'super_admin'");
    dbSuperAdminCount = resCount.rows[0]?.cnt || 0;
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
    const supabase = getSupabaseClient();
    if (supabase && !isTestEnv) {
      try {
        const { data } = await supabase
          .from('users')
          .select('id')
          .ilike('role', 'super_admin')
          .limit(5);
        dbSuperAdminCount = Array.isArray(data) ? data.length : 0;
      } catch {
        dbSuperAdminCount = 0;
      }
    }
  }

  const memSuperAdminCount = fallbackUsers.filter(
    (u) => String(u.role || '').toLowerCase() === 'super_admin'
  ).length;

  return {
    hasSuperAdmin: dbSuperAdminCount > 0 || memSuperAdminCount > 0 || hasEnvSuperAdmin,
    hasEnvAdmin,
    hasEnvSuperAdmin,
    setupTokenConfigured: Boolean(process.env.ADMIN_SETUP_TOKEN && process.env.ADMIN_SETUP_TOKEN.trim().length >= 8)
  };
};

// GET /api/auth/admin/setup-status
export const getAdminSetupStatus = async (req, res) => {
  try {
    const status = await checkSuperAdminExists();
    return res.json({
      success: true,
      data: {
        hasSuperAdmin: status.hasSuperAdmin,
        hasEnvAdmin: status.hasEnvAdmin,
        setupTokenConfigured: status.setupTokenConfigured,
        canBootstrap: !status.hasSuperAdmin
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/admin/setup-super-admin (Secure one-time Super Admin creation gated by ADMIN_SETUP_TOKEN)
export const setupFirstSuperAdmin = async (req, res) => {
  try {
    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`setup_sa_ip:${ip}`, 10);
    if (!ipLimit.allowed) {
      return res.status(429).json({
        success: false,
        retryAfter: ipLimit.retryAfter,
        message: `Too many setup attempts. Please wait ${ipLimit.retryAfter} seconds.`
      });
    }

    const expectedToken = (process.env.ADMIN_SETUP_TOKEN || '').trim();
    if (!expectedToken || expectedToken.length < 8) {
      return res.status(503).json({
        success: false,
        message: 'Server ADMIN_SETUP_TOKEN is not configured. Configure ADMIN_SETUP_TOKEN in server environment variables or run the Super Admin CLI/SQL setup.'
      });
    }

    const { fullName, email: rawEmail, username: rawUsername, password = '', confirmPassword, setupToken = '' } = req.body || {};

    if (!timingSafeMatch(String(setupToken).trim(), expectedToken)) {
      return res.status(403).json({
        success: false,
        message: 'Invalid server setup token.'
      });
    }

    const status = await checkSuperAdminExists();
    if (status.hasSuperAdmin) {
      return res.status(409).json({
        success: false,
        message: 'A Super Admin account already exists. Initial bootstrap is permanently locked.'
      });
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Full name is required (min 2 characters).' });
    }
    const emailCheck = validateAndNormalizeEmail(rawEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.message });
    }
    const cleanEmail = emailCheck.email;

    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({ success: false, message: pwdCheck.message });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match.' });
    }

    const cleanUsername = (
      (rawUsername && typeof rawUsername === 'string' && rawUsername.trim()) ||
      cleanEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 32) ||
      'superadmin'
    ).toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const cleanFullName = fullName.trim().slice(0, 120);
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

    let createdUser = null;
    try {
      const existingRes = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1',
        [cleanEmail, cleanUsername]
      );
      if (existingRes.rows.length > 0) {
        const upd = await pool.query(
          `UPDATE users SET full_name = $1, password_hash = $2, role = 'super_admin', email_verified = TRUE WHERE id = $3 RETURNING *`,
          [cleanFullName, passwordHash, existingRes.rows[0].id]
        );
        createdUser = upd.rows[0];
      } else {
        const ins = await pool.query(
          `INSERT INTO users (username, email, password_hash, full_name, role, email_verified)
           VALUES ($1, $2, $3, $4, 'super_admin', TRUE)
           RETURNING *`,
          [cleanUsername, cleanEmail, passwordHash, cleanFullName]
        );
        createdUser = ins.rows[0];
      }
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
      const supabase = getSupabaseClient();
      if (supabase && !isTestEnv) {
        const { data: existingSb } = await supabase
          .from('users')
          .select('*')
          .ilike('email', cleanEmail)
          .limit(1)
          .maybeSingle();

        if (existingSb) {
          const { data: updSb, error: updErr } = await supabase
            .from('users')
            .update({ full_name: cleanFullName, password_hash: passwordHash, role: 'super_admin', email_verified: true })
            .eq('id', existingSb.id)
            .select('*')
            .single();
          if (updErr) throw new Error(updErr.message);
          createdUser = updSb;
        } else {
          const { data: insSb, error: insErr } = await supabase
            .from('users')
            .insert({
              username: cleanUsername,
              email: cleanEmail,
              password_hash: passwordHash,
              full_name: cleanFullName,
              role: 'super_admin',
              email_verified: true
            })
            .select('*')
            .single();
          if (insErr) throw new Error(insErr.message);
          createdUser = insSb;
        }
      } else {
        const memIdx = fallbackUsers.findIndex(
          (u) => (u.email && u.email.toLowerCase() === cleanEmail) || u.username === cleanUsername
        );
        if (memIdx !== -1) {
          fallbackUsers[memIdx] = {
            ...fallbackUsers[memIdx],
            full_name: cleanFullName,
            password_hash: passwordHash,
            role: 'super_admin'
          };
          createdUser = fallbackUsers[memIdx];
        } else {
          createdUser = {
            id: ++fallbackUserSeq,
            username: cleanUsername,
            email: cleanEmail,
            password_hash: passwordHash,
            full_name: cleanFullName,
            phone: '',
            address: '',
            role: 'super_admin',
            email_verified: true,
            created_at: new Date().toISOString()
          };
          fallbackUsers.push(createdUser);
        }
      }
    }

    const payload = formatUserPayload(createdUser);
    const token = signAuthToken(payload, true);
    setSessionCookie(res, token, true);

    return res.status(201).json({
      success: true,
      message: 'Super Admin account initialized successfully.',
      token,
      user: payload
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

    if (userId === 0 && isAdminRole(req.user.role)) {
      return res.json({
        success: true,
        user: {
          id: 0,
          username: req.user.username,
          email: req.user.email,
          fullName: isSuperAdminRole(req.user.role) ? 'Vibe Bazzar Super Admin' : 'Vibe Bazzar Admin',
          storeName: 'VibeBazzar HQ',
          role: req.user.role
        }
      });
    }

    const supabase = getSupabaseClient();
    const attachProfileExtras = async (baseRow) => {
      let avatar_url = '';
      let preferences = DEFAULT_COMM_PREFS;
      if (supabase && req.user.supabaseUid && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
        try {
          const { data: prof } = await supabase
            .from('profiles')
            .select('avatar_url, preferences')
            .eq('id', req.user.supabaseUid)
            .maybeSingle();
          if (prof) {
            avatar_url = prof.avatar_url || '';
            if (prof.preferences) preferences = normalizeCommPrefs(prof.preferences);
          } else {
            const { data: au } = await supabase.auth.admin.getUserById(req.user.supabaseUid);
            if (au?.user?.user_metadata) {
              avatar_url = au.user.user_metadata.avatar_url || '';
              preferences = normalizeCommPrefs(au.user.user_metadata.preferences);
            }
          }
        } catch {}
      }
      return formatUserPayload({
        ...baseRow,
        avatar_url: baseRow.profile_image || avatar_url || '',
        preferences,
        role: req.user.role,
        supabaseUid: req.user.supabaseUid
      });
    };

    try {
      const dbRes = await pool.query(
        'SELECT id, username, email, full_name, phone, address, profile_image, created_at FROM users WHERE id = $1',
        [userId]
      );
      if (dbRes.rows.length > 0) {
        return res.json({ success: true, user: await attachProfileExtras(dbRes.rows[0]) });
      }
      return res.status(404).json({ success: false, message: 'User not found.' });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const { data: byId } = await supabase
        .from('users')
        .select('id, username, email, full_name, phone, address, profile_image, created_at')
        .eq('id', userId)
        .maybeSingle();
      if (byId) {
        return res.json({ success: true, user: await attachProfileExtras(byId) });
      }
      if (req.user.email) {
        const { data: byEmail } = await supabase
          .from('users')
          .select('id, username, email, full_name, phone, address, profile_image, created_at')
          .ilike('email', req.user.email)
          .limit(1)
          .maybeSingle();
        if (byEmail) {
          return res.json({ success: true, user: await attachProfileExtras(byEmail) });
        }
      }
    }

    const memUser = fallbackUsers.find((u) => u.id === userId);
    return res.json({
      success: true,
      user: memUser ? formatUserPayload(memUser) : formatUserPayload(req.user)
    });
  } catch (err) {
    console.warn('getMe error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to load account details right now.' });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fullName, phone, address, profileImage, preferences } = req.body || {};
    const cleanPrefs = preferences !== undefined ? normalizeCommPrefs(preferences) : null;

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
        const nextAvatar =
          cleanProfileImage !== null ? cleanProfileImage : updatedUser.profileImage || '';
        const { data: existingAuth } = await supabase.auth.admin.getUserById(req.user.supabaseUid).catch(() => ({ data: null }));
        await supabase.auth.admin.updateUserById(req.user.supabaseUid, {
          user_metadata: {
            ...(existingAuth?.user?.user_metadata || {}),
            full_name: updatedUser.fullName,
            avatar_url: nextAvatar,
            preferences: cleanPrefs || updatedUser.preferences || DEFAULT_COMM_PREFS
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
              avatar_url: nextAvatar,
              preferences: cleanPrefs || updatedUser.preferences || DEFAULT_COMM_PREFS,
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
             address = COALESCE($3, address),
             profile_image = COALESCE($4, profile_image)
         WHERE id = $5
         RETURNING id, username, email, full_name, phone, address, profile_image, created_at`,
        [cleanFullName, cleanPhone, cleanAddress, cleanProfileImage, userId]
      );

      if (updateRes.rows.length > 0) {
        const row = updateRes.rows[0];
        const formatted = formatUserPayload({
          ...row,
          profileImage: cleanProfileImage !== null ? cleanProfileImage : (row.profile_image || ''),
          preferences: cleanPrefs || undefined,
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
      if (cleanProfileImage !== null) patch.profile_image = cleanProfileImage;
      if (Object.keys(patch).length > 0) {
        const { data, error } = await supabase
          .from('users')
          .update(patch)
          .eq('id', userId)
          .select('id, username, email, full_name, phone, address, profile_image, created_at')
          .maybeSingle();
        if (!error && data) {
          const formatted = formatUserPayload({
            ...data,
            profileImage: cleanProfileImage !== null ? cleanProfileImage : (data.profile_image || ''),
            preferences: cleanPrefs || undefined,
            role: req.user.role,
            supabaseUid: req.user.supabaseUid
          });
          await syncSupabaseMeta(formatted);
          return res.json({ success: true, message: 'Profile updated in Supabase!', user: formatted });
        }
      } else if (cleanPrefs !== null) {
        const { data } = await supabase
          .from('users')
          .select('id, username, email, full_name, phone, address, profile_image, created_at')
          .eq('id', userId)
          .maybeSingle();
        if (data) {
          const formatted = formatUserPayload({
            ...data,
            profileImage: data.profile_image || '',
            preferences: cleanPrefs || undefined,
            role: req.user.role,
            supabaseUid: req.user.supabaseUid
          });
          await syncSupabaseMeta(formatted);
          return res.json({ success: true, message: 'Settings updated in Supabase!', user: formatted });
        }
      }
    }

    const idx = fallbackUsers.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      if (cleanFullName !== null) fallbackUsers[idx].fullName = cleanFullName;
      if (cleanPhone !== null) fallbackUsers[idx].phone = cleanPhone;
      if (cleanAddress !== null) fallbackUsers[idx].address = cleanAddress;
      if (cleanProfileImage !== null) fallbackUsers[idx].profileImage = cleanProfileImage;
      if (cleanPrefs !== null) fallbackUsers[idx].preferences = cleanPrefs;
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

/**
 * Helper: Read existing avatar URL for a customer across PG -> Supabase REST -> memory.
 */
const readCurrentAvatarUrl = async (reqUser) => {
  const userId = reqUser.id;
  try {
    const dbRes = await pool.query('SELECT profile_image FROM users WHERE id = $1', [userId]);
    if (dbRes.rows.length > 0 && dbRes.rows[0].profile_image) {
      return dbRes.rows[0].profile_image;
    }
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    const { data: userRow } = await supabase
      .from('users')
      .select('profile_image')
      .eq('id', userId)
      .maybeSingle();
    if (userRow?.profile_image) return userRow.profile_image;
    if (reqUser.supabaseUid) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('avatar_url')
        .eq('id', reqUser.supabaseUid)
        .maybeSingle();
      if (prof?.avatar_url) return prof.avatar_url;
    }
  }

  const mem = fallbackUsers.find((u) => u.id === userId);
  return mem?.profileImage || '';
};

/**
 * Helper: Persist updated avatar URL in users table, Supabase profiles table, and Auth user_metadata.
 */
const persistUserAvatarUrl = async (reqUser, nextAvatarUrl) => {
  const userId = reqUser.id;
  const supabase = getSupabaseClient();
  let formatted = null;

  const syncAvatarMeta = async (resolvedUser) => {
    if (!supabase || !reqUser.supabaseUid || process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) {
      return;
    }
    try {
      const { data: existingAuth } = await supabase.auth.admin.getUserById(reqUser.supabaseUid).catch(() => ({ data: null }));
      await Promise.allSettled([
        supabase.auth.admin.updateUserById(reqUser.supabaseUid, {
          user_metadata: {
            ...(existingAuth?.user?.user_metadata || {}),
            full_name: resolvedUser.fullName,
            avatar_url: nextAvatarUrl
          }
        }),
        supabase
          .from('profiles')
          .upsert(
            {
              id: reqUser.supabaseUid,
              user_id: resolvedUser.id || userId,
              full_name: resolvedUser.fullName,
              email: resolvedUser.email,
              phone: resolvedUser.phone || '',
              avatar_url: nextAvatarUrl,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'id' }
          )
      ]);
    } catch {
      // Non-blocking sync
    }
  };

  try {
    const updateRes = await pool.query(
      `UPDATE users
       SET profile_image = $1
       WHERE id = $2
       RETURNING id, username, email, full_name, phone, address, profile_image, created_at`,
      [nextAvatarUrl, userId]
    );
    if (updateRes.rows.length > 0) {
      formatted = formatUserPayload({
        ...updateRes.rows[0],
        profileImage: nextAvatarUrl,
        role: reqUser.role,
        supabaseUid: reqUser.supabaseUid
      });
      await syncAvatarMeta(formatted);
      return formatted;
    }
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr)) throw dbErr;
  }

  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    let targetRow = null;
    const { data: byId, error: byIdErr } = await supabase
      .from('users')
      .update({ profile_image: nextAvatarUrl })
      .eq('id', userId)
      .select('id, username, email, full_name, phone, address, profile_image, created_at')
      .maybeSingle();
    if (!byIdErr && byId) {
      targetRow = byId;
    } else if (reqUser.email) {
      const { data: byEmail } = await supabase
        .from('users')
        .update({ profile_image: nextAvatarUrl })
        .ilike('email', reqUser.email)
        .select('id, username, email, full_name, phone, address, profile_image, created_at')
        .maybeSingle();
      if (byEmail) targetRow = byEmail;
    }

    if (targetRow) {
      formatted = formatUserPayload({
        ...targetRow,
        profileImage: nextAvatarUrl,
        role: reqUser.role,
        supabaseUid: reqUser.supabaseUid
      });
      await syncAvatarMeta(formatted);
      return formatted;
    }
  }

  const idx = fallbackUsers.findIndex((u) => u.id === userId);
  if (idx !== -1) {
    fallbackUsers[idx].profileImage = nextAvatarUrl;
    fallbackUsers[idx].updatedAt = new Date().toISOString();
    return formatUserPayload(fallbackUsers[idx]);
  }

  return null;
};

/**
 * POST /api/auth/profile-photo
 * Validates JPG/JPEG/PNG/WEBP image (max 5 MB), uploads to Supabase Storage bucket `profile-images`,
 * replaces any previously uploaded owned photo, and persists the public URL on the user's profile.
 */
export const uploadProfilePhoto = async (req, res) => {
  try {
    if (req.user.id === 0 && req.user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin profile photos cannot be uploaded from the customer portal.'
      });
    }

    const parsed = parseAndValidateProfileImageData(req.body?.imageData);
    if (!parsed.valid) {
      return res.status(400).json({ success: false, message: parsed.message });
    }

    const previousUrl = await readCurrentAvatarUrl(req.user);
    const uploadRes = await uploadProfilePhotoToStorage({
      reqUser: req.user,
      buffer: parsed.buffer,
      mimeType: parsed.mimeType,
      ext: parsed.ext,
      previousUrl
    });

    if (!uploadRes.ok) {
      return res.status(uploadRes.status || 500).json({
        success: false,
        message: uploadRes.message || 'Unable to upload profile photo right now.'
      });
    }

    const updatedUser = await persistUserAvatarUrl(req.user, uploadRes.url);
    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'Customer profile not found.' });
    }

    return res.json({
      success: true,
      message: 'Profile photo uploaded and saved successfully!',
      profileImage: uploadRes.url,
      user: updatedUser
    });
  } catch (err) {
    console.warn('uploadProfilePhoto error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to upload profile photo right now. Please try again.'
    });
  }
};

/**
 * DELETE /api/auth/profile-photo
 * Deletes the user's owned image from Supabase Storage bucket `profile-images`
 * and resets their profile avatar back to the default VibeBazzar avatar.
 */
export const removeProfilePhoto = async (req, res) => {
  try {
    if (req.user.id === 0 && req.user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin profile photos cannot be modified from the customer portal.'
      });
    }

    const currentUrl = await readCurrentAvatarUrl(req.user);
    const [, updatedUser] = await Promise.all([
      deleteProfilePhotoFromStorage({ reqUser: req.user, currentUrl }),
      persistUserAvatarUrl(req.user, '')
    ]);
    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'Customer profile not found.' });
    }

    return res.json({
      success: true,
      message: 'Profile photo removed.',
      profileImage: '',
      user: updatedUser
    });
  } catch (err) {
    console.warn('removeProfilePhoto error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to remove profile photo right now.'
    });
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

export const updateAddress = async (req, res) => {
  try {
    const userId = req.user.id;
    const addrId = parseInt(req.params.id, 10);
    if (!Number.isInteger(addrId) || addrId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid address ID.' });
    }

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
      isDefault
    } = req.body || {};

    const resolvedName = String(fullName || req.user.fullName || 'VibeBazzar Customer').trim();
    const resolvedLine1 = String(addressLine1 || formattedAddress || '').trim();
    const cleanCity = String(city || '').trim();
    const cleanPin = String(pincode || '').trim();

    if (!resolvedName || !resolvedLine1 || !cleanCity || !/^[1-9][0-9]{5}$/.test(cleanPin)) {
      return res.status(400).json({
        success: false,
        message: 'Complete address, city, and valid 6-digit PIN code are required.'
      });
    }

    const cleanLabel = normalizeAddressLabel(label);
    const cleanName = resolvedName.slice(0, 255);
    const cleanPhone = String(phone).trim().slice(0, 20);
    const cleanL1 = resolvedLine1.slice(0, 500);
    const cleanL2 = String(addressLine2).trim().slice(0, 500);
    const cleanArea = String(area).trim().slice(0, 255);
    const cleanState = String(state || 'Maharashtra').trim().slice(0, 100);
    const cleanFormatted = String(formattedAddress || `${cleanL1}, ${cleanCity}, ${cleanState} - ${cleanPin}`).trim().slice(0, 800);
    const numLat = latitude !== null && latitude !== '' && Number.isFinite(Number(latitude)) ? Number(latitude) : null;
    const numLng = longitude !== null && longitude !== '' && Number.isFinite(Number(longitude)) ? Number(longitude) : null;

    try {
      const own = await pool.query('SELECT id FROM user_addresses WHERE id = $1 AND user_id = $2', [addrId, userId]);
      if (own.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      if (isDefault === true) {
        await pool.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [userId]);
      }
      const upd = await pool.query(
        `UPDATE user_addresses
         SET label = $1, full_name = $2, phone = $3, address_line1 = $4, address_line2 = $5,
             area = $6, city = $7, state = $8, pincode = $9, formatted_address = $10,
             latitude = $11, longitude = $12, is_default = COALESCE($13, is_default)
         WHERE id = $14 AND user_id = $15
         RETURNING *`,
        [
          cleanLabel, cleanName, cleanPhone, cleanL1, cleanL2,
          cleanArea, cleanCity.slice(0, 100), cleanState, cleanPin, cleanFormatted,
          numLat, numLng, typeof isDefault === 'boolean' ? isDefault : null, addrId, userId
        ]
      );
      return res.json({ success: true, data: formatAddressRow(upd.rows[0]) });
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      if (isDefault === true) {
        await supabase.from('user_addresses').update({ is_default: false }).eq('user_id', userId);
      }
      const patch = {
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
        ...(typeof isDefault === 'boolean' ? { is_default: isDefault } : {})
      };
      const { data: sbRow, error: sbErr } = await supabase
        .from('user_addresses')
        .update(patch)
        .eq('id', addrId)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      if (!sbErr && sbRow) {
        return res.json({ success: true, data: formatAddressRow(sbRow) });
      }
    }

    const list = fallbackAddresses[userId] || [];
    const target = list.find((a) => a.id === addrId);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    if (isDefault === true) {
      list.forEach((a) => { a.isDefault = false; });
    }
    Object.assign(target, {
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
      ...(typeof isDefault === 'boolean' ? { isDefault } : {})
    });
    return res.json({ success: true, data: formatAddressRow(target) });
  } catch (err) {
    console.warn('updateAddress error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to update address right now.' });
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

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      const { data: ownRow } = await supabase
        .from('user_addresses')
        .select('id')
        .eq('id', addrId)
        .eq('user_id', userId)
        .maybeSingle();
      if (!ownRow) {
        return res.status(404).json({ success: false, message: 'Address not found.' });
      }
      await supabase.from('user_addresses').update({ is_default: false }).eq('user_id', userId);
      const { data: updRow, error: updErr } = await supabase
        .from('user_addresses')
        .update({ is_default: true })
        .eq('id', addrId)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (!updErr && updRow) {
        return res.json({ success: true, data: formatAddressRow(updRow) });
      }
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
    console.warn('deleteAddress error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to remove address right now.' });
  }
};

// =========================================================================
// SECURITY (CHANGE PASSWORD, DELETE ACCOUNT) & WISHLIST PERSISTENCE
// =========================================================================

export const changePassword = async (req, res) => {
  try {
    if (req.user.role === 'admin' && req.user.id === 0) {
      return res.status(403).json({ success: false, message: 'Admin credentials are managed on the server.' });
    }
    const { currentPassword = '', newPassword = '', confirmPassword } = req.body || {};
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ success: false, message: 'Current password is required.' });
    }
    const pwdCheck = validatePasswordStrength(newPassword);
    if (!pwdCheck.valid) {
      return res.status(400).json({ success: false, message: pwdCheck.message });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and Confirm Password do not match.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ success: false, message: 'New password must be different from your current password.' });
    }

    const result = await supabaseChangePassword({
      email: req.user.email,
      currentPassword,
      newPassword
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({
        success: false,
        code: result.code,
        message: result.message
      });
    }

    if (req.user.email) {
      try {
        const nextHash = await bcrypt.hash(newPassword, 10);
        await pool.query('UPDATE users SET password_hash = $1 WHERE LOWER(email) = LOWER($2)', [nextHash, req.user.email]);
      } catch {
        // Non-blocking PG hash sync
      }
    }

    return res.json({
      success: true,
      message: 'Your password has been updated securely.'
    });
  } catch (err) {
    console.warn('changePassword error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to change password right now.' });
  }
};

export const deleteAccount = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      return res.status(403).json({ success: false, message: 'Admin accounts cannot be deleted from the storefront.' });
    }
    const confirmText = String(req.body?.confirmText || '').trim().toUpperCase();
    if (confirmText !== 'DELETE') {
      return res.status(400).json({
        success: false,
        message: 'Please type DELETE in uppercase to confirm permanent account removal.'
      });
    }

    const userId = req.user.id;
    const supabaseUid = req.user.supabaseUid;
    const email = req.user.email;

    try {
      await pool.query('DELETE FROM user_cart WHERE user_id = $1', [userId]);
      await pool.query('DELETE FROM user_addresses WHERE user_id = $1', [userId]);
      await pool.query('DELETE FROM user_wishlist WHERE user_id = $1', [userId]).catch(() => {});
      await pool.query('DELETE FROM profiles WHERE id = $1', [supabaseUid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    } catch (dbErr) {
      if (!isDbConnectionError(dbErr)) throw dbErr;
    }

    const supabase = getSupabaseClient();
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
      try {
        await supabase.from('user_cart').delete().eq('user_id', userId);
        await supabase.from('user_addresses').delete().eq('user_id', userId);
        if (supabaseUid) await supabase.from('profiles').delete().eq('id', supabaseUid);
        await supabase.from('users').delete().eq('id', userId);
      } catch {}
    }

    await supabaseDeleteAuthUser({ supabaseUid, email });

    fallbackUsers = fallbackUsers.filter((u) => u.id !== userId);
    delete fallbackAddresses[userId];
    delete fallbackWishlists[userId];

    if (req.user.jti) {
      await revokeTokenJti(req.user.jti, req.user.exp);
    }
    clearSessionCookie(res);

    return res.json({
      success: true,
      message: 'Your VibeBazzar account and personal data have been permanently deleted.'
    });
  } catch (err) {
    console.warn('deleteAccount error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to delete account right now.' });
  }
};

const readUserWishlistIds = async (reqUser) => {
  const userId = reqUser.id;
  try {
    const dbRes = await pool.query(
      'SELECT product_id FROM user_wishlist WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return dbRes.rows.map((r) => Number(r.product_id)).filter(Boolean);
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr) && dbErr.code !== '42P01') throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    try {
      const { data: sbRows, error: tblErr } = await supabase
        .from('user_wishlist')
        .select('product_id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (!tblErr && Array.isArray(sbRows)) {
        return sbRows.map((r) => Number(r.product_id)).filter(Boolean);
      }
      if (reqUser.supabaseUid) {
        const { data: au } = await supabase.auth.admin.getUserById(reqUser.supabaseUid);
        const ids = au?.user?.user_metadata?.wishlist;
        if (Array.isArray(ids)) {
          return ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
        }
      }
    } catch {}
  }

  return Array.isArray(fallbackWishlists[userId]) ? fallbackWishlists[userId] : [];
};

const writeUserWishlistIds = async (reqUser, nextIds) => {
  const userId = reqUser.id;
  const cleanIds = [...new Set(nextIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  fallbackWishlists[userId] = cleanIds;

  try {
    await pool.query('DELETE FROM user_wishlist WHERE user_id = $1', [userId]);
    for (const pid of cleanIds) {
      await pool.query(
        'INSERT INTO user_wishlist (user_id, product_id) VALUES ($1, $2) ON CONFLICT (user_id, product_id) DO NOTHING',
        [userId, pid]
      );
    }
    return;
  } catch (dbErr) {
    if (!isDbConnectionError(dbErr) && dbErr.code !== '42P01') throw dbErr;
  }

  const supabase = getSupabaseClient();
  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    try {
      const { error: delErr } = await supabase.from('user_wishlist').delete().eq('user_id', userId);
      if (!delErr) {
        if (cleanIds.length > 0) {
          await supabase.from('user_wishlist').upsert(
            cleanIds.map((pid) => ({ user_id: userId, product_id: pid })),
            { onConflict: 'user_id,product_id' }
          );
        }
        return;
      }
      if (reqUser.supabaseUid) {
        const { data: curAuth } = await supabase.auth.admin.getUserById(reqUser.supabaseUid);
        await supabase.auth.admin.updateUserById(reqUser.supabaseUid, {
          user_metadata: {
            ...(curAuth?.user?.user_metadata || {}),
            wishlist: cleanIds
          }
        });
      }
    } catch {}
  }
};

export const getWishlist = async (req, res) => {
  try {
    const ids = await readUserWishlistIds(req.user);
    const hydrated = (await Promise.all(ids.map((pid) => fetchAuthoritativeProduct(pid)))).filter(Boolean);
    return res.json({ success: true, count: hydrated.length, data: hydrated });
  } catch (err) {
    console.warn('getWishlist error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to load wishlist right now.' });
  }
};

export const syncWishlist = async (req, res) => {
  try {
    const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
    const incomingIds = incoming
      .map((item) => parsePositiveInt(typeof item === 'object' ? item?.id ?? item?.productId : item))
      .filter(Boolean);
    const existingIds = await readUserWishlistIds(req.user);
    const mergedIds = [...new Set([...incomingIds, ...existingIds])];
    await writeUserWishlistIds(req.user, mergedIds);
    const hydrated = (await Promise.all(mergedIds.map((pid) => fetchAuthoritativeProduct(pid)))).filter(Boolean);
    return res.json({ success: true, count: hydrated.length, data: hydrated });
  } catch (err) {
    console.warn('syncWishlist error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to sync wishlist right now.' });
  }
};

export const addWishlistItem = async (req, res) => {
  try {
    const pid = parsePositiveInt(req.params.productId);
    if (!pid) return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    const existingIds = await readUserWishlistIds(req.user);
    const nextIds = [pid, ...existingIds.filter((id) => id !== pid)];
    await writeUserWishlistIds(req.user, nextIds);
    return res.json({ success: true, count: nextIds.length });
  } catch (err) {
    console.warn('addWishlistItem error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to save to wishlist right now.' });
  }
};

export const removeWishlistItem = async (req, res) => {
  try {
    const pid = parsePositiveInt(req.params.productId);
    if (!pid) return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    const existingIds = await readUserWishlistIds(req.user);
    const nextIds = existingIds.filter((id) => id !== pid);
    await writeUserWishlistIds(req.user, nextIds);
    return res.json({ success: true, count: nextIds.length });
  } catch (err) {
    console.warn('removeWishlistItem error:', err.message);
    return res.status(500).json({ success: false, message: 'Unable to remove wishlist item.' });
  }
};
